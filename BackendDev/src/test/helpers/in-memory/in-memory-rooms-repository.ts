import { randomUUID } from 'node:crypto'

import type { Room, RoomMember } from '@/generated/prisma/client'
import { UniqueConstraintError } from '@/repositories/_errors/unique-constraint-error'
import type {
  AcceptMatchResult,
  AddMemberResult,
  CreateRoomData,
  JoinRoomResult,
  LeaveRoomResult,
  MarkReadyResult,
  Pick,
  ReopenResult,
  RoomSettings,
  RoomsRepository,
  RoomWithMembers,
  StartConfirmationResult,
  StartSelectionResult,
  UpdatePickResult,
  UpdateSettingsResult,
} from '@/repositories/rooms-repository'

import type { InMemoryDatabase } from './in-memory-database'

const noDeadlines = { selectionDeadline: null, acceptDeadline: null }

const clearPick = (member: RoomMember) =>
  Object.assign(member, { characterId: null, serumIds: [], ready: false })

// single-threaded, so every method is atomic on its own like the prisma transactions
export class InMemoryRoomsRepository implements RoomsRepository {
  constructor(private readonly db: InMemoryDatabase) {}

  private view(room: Room): RoomWithMembers {
    const members = this.membersOf(room.id).map((member) => {
      const user = this.db.users.find((item) => item.id === member.userId)
      if (!user) throw new Error(`user ${member.userId} not found`)
      return {
        player: { id: user.id, displayName: user.displayName, avatar: user.avatar },
        characterId: member.characterId,
        serumIds: [...member.serumIds],
        ready: member.ready,
        joinedAt: member.joinedAt,
      }
    })
    return { ...room, members }
  }

  /** stable sort: same millisecond keeps the join order */
  private membersOf(roomId: string) {
    return this.db.roomMembers
      .filter((member) => member.roomId === roomId)
      .sort((a, b) => a.joinedAt.getTime() - b.joinedAt.getTime())
  }

  private openRoom(roomId: string) {
    return this.db.rooms.find((item) => item.id === roomId && item.status === 'OPEN')
  }

  private open(predicate: (room: Room) => boolean) {
    const room = this.db.rooms.find((item) => item.status === 'OPEN' && predicate(item))
    return room ? this.view(room) : null
  }

  private seat(roomId: string, userId: string) {
    this.db.roomMembers.push({
      id: randomUUID(),
      roomId,
      userId,
      characterId: null,
      serumIds: [],
      ready: false,
      joinedAt: new Date(),
    })
  }

  create({ members, ...data }: CreateRoomData) {
    if (this.db.rooms.some((room) => room.code === data.code)) {
      return Promise.reject(new UniqueConstraintError(['code']))
    }
    if (members.some((member) => this.db.roomMembers.some((row) => row.userId === member.userId))) {
      return Promise.reject(new UniqueConstraintError(['userId']))
    }
    const { source, simulationVersion, configurationHash, ...rest } = data
    const room: Room = {
      id: randomUUID(),
      ...rest,
      source: source ?? 'CUSTOM',
      simulationVersion: simulationVersion ?? null,
      configurationHash: configurationHash ?? null,
      status: 'OPEN',
      phase: 'WAITING',
      acceptDeadline: null,
      selectionDeadline: null,
      createdAt: new Date(),
      closedAt: null,
    }
    this.db.rooms.push(room)
    for (const member of members) this.seat(room.id, member.userId)
    return Promise.resolve(this.view(room))
  }

  findOpenById(id: string) {
    return Promise.resolve(this.open((room) => room.id === id))
  }

  findOpenByCode(code: string) {
    return Promise.resolve(this.open((room) => room.code === code))
  }

  findOpenOf(userId: string) {
    const member = this.db.roomMembers.find((row) => row.userId === userId)
    return Promise.resolve(member ? this.open((room) => room.id === member.roomId) : null)
  }

  join(code: string, userId: string) {
    const room = this.db.rooms.find((item) => item.status === 'OPEN' && item.code === code)
    let result: JoinRoomResult
    if (!room) result = { status: 'not_found' }
    else if (room.phase !== 'WAITING' || room.source === 'MATCHMAKING') {
      result = { status: 'not_joinable' }
    } else if (this.membersOf(room.id).length >= room.maxPlayers) result = { status: 'full' }
    else if (this.db.roomMembers.some((row) => row.userId === userId)) result = { status: 'busy' }
    else {
      this.seat(room.id, userId)
      result = { status: 'joined', room: this.view(room) }
    }
    return Promise.resolve(result)
  }

  addMember(roomId: string, userId: string) {
    const room = this.openRoom(roomId)
    let result: AddMemberResult
    if (!room) result = { status: 'not_found' }
    else if (room.phase !== 'WAITING') result = { status: 'not_joinable' }
    else if (this.membersOf(roomId).length >= room.maxPlayers) result = { status: 'full' }
    else if (this.db.roomMembers.some((row) => row.userId === userId)) result = { status: 'busy' }
    else {
      this.seat(roomId, userId)
      result = { status: 'joined', room: this.view(room) }
    }
    return Promise.resolve(result)
  }

  startConfirmation(roomId: string, deadline: Date) {
    const room = this.openRoom(roomId)
    let result: StartConfirmationResult
    if (!room) result = { status: 'not_found' }
    else if (room.phase !== 'WAITING') result = { status: 'not_waiting' }
    else if (this.membersOf(roomId).length < room.maxPlayers) result = { status: 'not_full' }
    else {
      Object.assign(room, {
        phase: 'CONFIRMING',
        acceptDeadline: deadline,
        selectionDeadline: null,
      })
      this.membersOf(roomId).forEach(clearPick)
      result = { status: 'started', room: this.view(room) }
    }
    return Promise.resolve(result)
  }

  acceptMatch(roomId: string, userId: string, selectionDeadline: Date) {
    const room = this.openRoom(roomId)
    const members = this.membersOf(roomId)
    const me = members.find((member) => member.userId === userId)
    let result: AcceptMatchResult
    if (room?.phase !== 'CONFIRMING' || !me) result = { status: 'not_confirming' }
    else if (me.ready) result = { status: 'already_accepted' }
    else {
      const started = members.every((member) => member === me || member.ready)
      if (started) {
        // everyone accepted: ready goes back to meaning "pick locked" for the selection
        members.forEach(clearPick)
        Object.assign(room, { phase: 'SELECTING', selectionDeadline, acceptDeadline: null })
      } else {
        me.ready = true
      }
      result = { status: 'accepted', room: this.view(room), started }
    }
    return Promise.resolve(result)
  }

  reopen(roomId: string, userIds: string[]) {
    const room = this.openRoom(roomId)
    let result: ReopenResult
    if (!room) {
      result = { status: 'not_found' }
    } else {
      this.db.roomMembers = this.db.roomMembers.filter(
        (row) => !(row.roomId === roomId && userIds.includes(row.userId)),
      )
      const rest = this.membersOf(roomId)
      if (rest.length === 0) {
        Object.assign(room, { status: 'CLOSED', closedAt: new Date(), ...noDeadlines })
        result = { status: 'closed', room: this.view(room) }
      } else {
        rest.forEach(clearPick)
        const hostStays = rest.some((member) => member.userId === room.hostId)
        Object.assign(room, {
          phase: 'WAITING',
          ...noDeadlines,
          ...(!hostStays && rest[0] && { hostId: rest[0].userId }),
        })
        result = { status: 'reopened', room: this.view(room) }
      }
    }
    return Promise.resolve(result)
  }

  leave(roomId: string, userId: string) {
    const room = this.openRoom(roomId)
    const member = this.db.roomMembers.find((row) => row.roomId === roomId && row.userId === userId)
    let result: LeaveRoomResult
    if (!room || !member) {
      result = { status: 'not_member' }
    } else {
      this.db.roomMembers = this.db.roomMembers.filter((row) => row !== member)
      const rest = this.membersOf(roomId)
      if (rest.length === 0) {
        Object.assign(room, { status: 'CLOSED', closedAt: new Date(), ...noDeadlines })
        result = { status: 'closed', room: this.view(room) }
      } else {
        const newHostId = room.hostId === userId ? (rest[0]?.userId ?? null) : null
        if (newHostId) room.hostId = newHostId
        const selectionCancelled = room.phase !== 'WAITING'
        if (selectionCancelled) {
          Object.assign(room, { phase: 'WAITING', ...noDeadlines })
          rest.forEach(clearPick)
        }
        result = { status: 'left', room: this.view(room), newHostId, selectionCancelled }
      }
    }
    return Promise.resolve(result)
  }

  updateSettings(roomId: string, settings: RoomSettings) {
    const room = this.openRoom(roomId)
    let result: UpdateSettingsResult
    if (!room) result = { status: 'not_found' }
    else if (room.phase !== 'WAITING') result = { status: 'not_waiting' }
    else {
      Object.assign(room, settings)
      result = { status: 'updated', room: this.view(room) }
    }
    return Promise.resolve(result)
  }

  startSelection(roomId: string, deadline: Date) {
    const room = this.openRoom(roomId)
    let result: StartSelectionResult
    if (!room) result = { status: 'not_found' }
    else if (room.phase !== 'WAITING') result = { status: 'not_waiting' }
    else if (this.membersOf(roomId).length < room.maxPlayers) result = { status: 'not_full' }
    else {
      Object.assign(room, { phase: 'SELECTING', selectionDeadline: deadline })
      this.membersOf(roomId).forEach(clearPick)
      result = { status: 'started', room: this.view(room) }
    }
    return Promise.resolve(result)
  }

  updatePick(roomId: string, userId: string, pick: Pick) {
    const room = this.openRoom(roomId)
    const me = this.membersOf(roomId).find((member) => member.userId === userId)
    let result: UpdatePickResult
    if (room?.phase !== 'SELECTING' || !me) result = { status: 'not_selecting' }
    else if (me.ready) result = { status: 'already_ready' }
    else {
      Object.assign(me, { characterId: pick.characterId, serumIds: [...pick.serumIds] })
      result = { status: 'updated', room: this.view(room) }
    }
    return Promise.resolve(result)
  }

  markReady(roomId: string, userId: string) {
    const room = this.openRoom(roomId)
    const members = this.membersOf(roomId)
    const me = members.find((member) => member.userId === userId)
    let result: MarkReadyResult
    if (room?.phase !== 'SELECTING' || !me) result = { status: 'not_selecting' }
    else if (me.ready) result = { status: 'already_ready' }
    else if (!me.characterId) {
      result = { status: 'incomplete' }
    } else {
      me.ready = true
      const locked = members.every((member) => member.ready)
      if (locked) Object.assign(room, { phase: 'LOCKED', selectionDeadline: null })
      result = { status: 'ready', room: this.view(room), locked }
    }
    return Promise.resolve(result)
  }

  lockSelection(roomId: string, picks: Record<string, Pick>) {
    const room = this.openRoom(roomId)
    if (room?.phase !== 'SELECTING') return Promise.resolve(null)
    for (const member of this.membersOf(roomId)) {
      const pick = picks[member.userId]
      if (member.ready || !pick) continue
      Object.assign(member, {
        characterId: pick.characterId,
        serumIds: [...pick.serumIds],
        ready: true,
      })
    }
    Object.assign(room, { phase: 'LOCKED', selectionDeadline: null })
    return Promise.resolve(this.view(room))
  }

  listJoinable(limit: number) {
    const rooms = this.db.rooms
      .filter(
        (room) =>
          room.status === 'OPEN' && room.phase === 'WAITING' && room.visibility === 'PUBLIC',
      )
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map((room) => this.view(room))
      .filter((room) => room.members.length < room.maxPlayers)
      .slice(0, limit)
    return Promise.resolve(rooms)
  }
}
