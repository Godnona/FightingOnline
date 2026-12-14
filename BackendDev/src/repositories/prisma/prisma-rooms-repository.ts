import type { Prisma, PrismaClient } from '@/generated/prisma/client'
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

import { withUniqueConstraintTranslation } from './prisma-errors'

type Tx = Prisma.TransactionClient

const withMembers = {
  members: {
    orderBy: [{ joinedAt: 'asc' }, { id: 'asc' }],
    include: { user: { select: { id: true, displayName: true, avatar: true } } },
  },
} as const satisfies Prisma.RoomInclude

type RoomRow = Prisma.RoomGetPayload<{ include: typeof withMembers }>

function toRoom({ members, ...room }: RoomRow): RoomWithMembers {
  return {
    ...room,
    members: members.map((member) => ({
      player: member.user,
      characterId: member.characterId,
      serumIds: member.serumIds,
      ready: member.ready,
      joinedAt: member.joinedAt,
    })),
  }
}

const clearedPick = { characterId: null, serumIds: [], ready: false }
const noDeadlines = { selectionDeadline: null, acceptDeadline: null }

/** takes the room row lock, so seats, phases and picks change one at a time */
async function lockRoom(tx: Tx, roomId: string) {
  await tx.$queryRaw`SELECT id FROM rooms WHERE id = ${roomId}::uuid FOR UPDATE`
}

async function findOpen(db: Tx | PrismaClient, where: Prisma.RoomWhereInput) {
  const room = await db.room.findFirst({
    where: { ...where, status: 'OPEN' },
    include: withMembers,
  })
  return room ? toRoom(room) : null
}

/** locks the room and reads it; null when it's not open */
async function lockOpen(tx: Tx, roomId: string) {
  await lockRoom(tx, roomId)
  return findOpen(tx, { id: roomId })
}

async function reload(tx: Tx, roomId: string) {
  return toRoom(await tx.room.findUniqueOrThrow({ where: { id: roomId }, include: withMembers }))
}

export class PrismaRoomsRepository implements RoomsRepository {
  constructor(private readonly db: PrismaClient) {}

  create({ members, ...room }: CreateRoomData) {
    return withUniqueConstraintTranslation(async () =>
      toRoom(
        await this.db.room.create({
          data: { ...room, members: { create: members } },
          include: withMembers,
        }),
      ),
    )
  }

  findOpenById(id: string) {
    return findOpen(this.db, { id })
  }

  findOpenByCode(code: string) {
    return findOpen(this.db, { code })
  }

  findOpenOf(userId: string) {
    return findOpen(this.db, { members: { some: { userId } } })
  }

  join(code: string, userId: string): Promise<JoinRoomResult> {
    return this.db.$transaction(async (tx) => {
      const found = await tx.room.findFirst({
        where: { code, status: 'OPEN' },
        select: { id: true },
      })
      if (!found) return { status: 'not_found' }

      const room = await lockOpen(tx, found.id)
      if (!room) return { status: 'not_found' }
      if (room.phase !== 'WAITING' || room.source === 'MATCHMAKING') {
        return { status: 'not_joinable' }
      }
      if (room.members.length >= room.maxPlayers) return { status: 'full' }
      if (await tx.roomMember.findUnique({ where: { userId }, select: { id: true } })) {
        return { status: 'busy' }
      }

      await tx.roomMember.create({ data: { roomId: room.id, userId } })
      return { status: 'joined', room: await reload(tx, room.id) }
    })
  }

  addMember(roomId: string, userId: string): Promise<AddMemberResult> {
    return this.db.$transaction(async (tx) => {
      const room = await lockOpen(tx, roomId)
      if (!room) return { status: 'not_found' }
      if (room.phase !== 'WAITING') return { status: 'not_joinable' }
      if (room.members.length >= room.maxPlayers) return { status: 'full' }
      if (await tx.roomMember.findUnique({ where: { userId }, select: { id: true } })) {
        return { status: 'busy' }
      }

      await tx.roomMember.create({ data: { roomId, userId } })
      return { status: 'joined', room: await reload(tx, roomId) }
    })
  }

  startConfirmation(roomId: string, deadline: Date): Promise<StartConfirmationResult> {
    return this.db.$transaction(async (tx) => {
      const room = await lockOpen(tx, roomId)
      if (!room) return { status: 'not_found' }
      if (room.phase !== 'WAITING') return { status: 'not_waiting' }
      if (room.members.length < room.maxPlayers) return { status: 'not_full' }

      await tx.roomMember.updateMany({ where: { roomId }, data: clearedPick })
      await tx.room.update({
        where: { id: roomId },
        data: { phase: 'CONFIRMING', acceptDeadline: deadline, selectionDeadline: null },
      })
      return { status: 'started', room: await reload(tx, roomId) }
    })
  }

  acceptMatch(roomId: string, userId: string, selectionDeadline: Date): Promise<AcceptMatchResult> {
    return this.db.$transaction(async (tx) => {
      const room = await lockOpen(tx, roomId)
      const me = room?.members.find((member) => member.player.id === userId)
      if (room?.phase !== 'CONFIRMING' || !me) return { status: 'not_confirming' }
      if (me.ready) return { status: 'already_accepted' }

      const others = room.members.filter((member) => member.player.id !== userId)
      const started = others.every((member) => member.ready)
      if (started) {
        // everyone accepted: ready goes back to meaning "pick locked" for the selection
        await tx.roomMember.updateMany({ where: { roomId }, data: clearedPick })
        await tx.room.update({
          where: { id: roomId },
          data: { phase: 'SELECTING', selectionDeadline, acceptDeadline: null },
        })
      } else {
        await tx.roomMember.update({ where: { userId }, data: { ready: true } })
      }
      return { status: 'accepted', room: await reload(tx, roomId), started }
    })
  }

  reopen(roomId: string, userIds: string[]): Promise<ReopenResult> {
    return this.db.$transaction(async (tx) => {
      const room = await lockOpen(tx, roomId)
      if (!room) return { status: 'not_found' }

      await tx.roomMember.deleteMany({ where: { roomId, userId: { in: userIds } } })
      const rest = room.members.filter((member) => !userIds.includes(member.player.id))
      if (rest.length === 0) {
        await tx.room.update({
          where: { id: roomId },
          data: { status: 'CLOSED', closedAt: new Date(), ...noDeadlines },
        })
        return { status: 'closed', room: await reload(tx, roomId) }
      }

      await tx.roomMember.updateMany({ where: { roomId }, data: clearedPick })
      const hostStays = rest.some((member) => member.player.id === room.hostId)
      await tx.room.update({
        where: { id: roomId },
        data: {
          phase: 'WAITING',
          ...noDeadlines,
          ...(!hostStays && rest[0] && { hostId: rest[0].player.id }),
        },
      })
      return { status: 'reopened', room: await reload(tx, roomId) }
    })
  }

  leave(roomId: string, userId: string): Promise<LeaveRoomResult> {
    return this.db.$transaction(async (tx) => {
      const room = await lockOpen(tx, roomId)
      if (!room?.members.some((member) => member.player.id === userId)) {
        return { status: 'not_member' }
      }

      await tx.roomMember.delete({ where: { userId } })
      const rest = room.members.filter((member) => member.player.id !== userId)

      if (rest.length === 0) {
        await tx.room.update({
          where: { id: roomId },
          data: { status: 'CLOSED', closedAt: new Date(), ...noDeadlines },
        })
        return { status: 'closed', room: await reload(tx, roomId) }
      }

      const newHostId = room.hostId === userId ? (rest[0]?.player.id ?? null) : null
      const selectionCancelled = room.phase !== 'WAITING'
      if (selectionCancelled) {
        await tx.roomMember.updateMany({ where: { roomId }, data: clearedPick })
      }
      await tx.room.update({
        where: { id: roomId },
        data: {
          ...(newHostId && { hostId: newHostId }),
          ...(selectionCancelled && { phase: 'WAITING', ...noDeadlines }),
        },
      })
      return { status: 'left', room: await reload(tx, roomId), newHostId, selectionCancelled }
    })
  }

  updateSettings(roomId: string, settings: RoomSettings): Promise<UpdateSettingsResult> {
    return this.db.$transaction(async (tx) => {
      const room = await lockOpen(tx, roomId)
      if (!room) return { status: 'not_found' }
      if (room.phase !== 'WAITING') return { status: 'not_waiting' }
      await tx.room.update({ where: { id: roomId }, data: settings })
      return { status: 'updated', room: await reload(tx, roomId) }
    })
  }

  startSelection(roomId: string, deadline: Date): Promise<StartSelectionResult> {
    return this.db.$transaction(async (tx) => {
      const room = await lockOpen(tx, roomId)
      if (!room) return { status: 'not_found' }
      if (room.phase !== 'WAITING') return { status: 'not_waiting' }
      if (room.members.length < room.maxPlayers) return { status: 'not_full' }

      await tx.roomMember.updateMany({ where: { roomId }, data: clearedPick })
      await tx.room.update({
        where: { id: roomId },
        data: { phase: 'SELECTING', selectionDeadline: deadline },
      })
      return { status: 'started', room: await reload(tx, roomId) }
    })
  }

  updatePick(roomId: string, userId: string, pick: Pick): Promise<UpdatePickResult> {
    return this.db.$transaction(async (tx) => {
      const room = await lockOpen(tx, roomId)
      const me = room?.members.find((member) => member.player.id === userId)
      if (room?.phase !== 'SELECTING' || !me) return { status: 'not_selecting' }
      if (me.ready) return { status: 'already_ready' }

      await tx.roomMember.update({ where: { userId }, data: pick })
      return { status: 'updated', room: await reload(tx, roomId) }
    })
  }

  markReady(roomId: string, userId: string): Promise<MarkReadyResult> {
    return this.db.$transaction(async (tx) => {
      const room = await lockOpen(tx, roomId)
      const me = room?.members.find((member) => member.player.id === userId)
      if (room?.phase !== 'SELECTING' || !me) return { status: 'not_selecting' }
      if (me.ready) return { status: 'already_ready' }
      if (!me.characterId) return { status: 'incomplete' }

      await tx.roomMember.update({ where: { userId }, data: { ready: true } })
      const others = room.members.filter((member) => member.player.id !== userId)
      const locked = others.every((member) => member.ready)
      if (locked) {
        await tx.room.update({
          where: { id: roomId },
          data: { phase: 'LOCKED', selectionDeadline: null },
        })
      }
      return { status: 'ready', room: await reload(tx, roomId), locked }
    })
  }

  lockSelection(roomId: string, picks: Record<string, Pick>) {
    return this.db.$transaction(async (tx) => {
      const room = await lockOpen(tx, roomId)
      if (room?.phase !== 'SELECTING') return null

      for (const member of room.members) {
        const pick = picks[member.player.id]
        if (member.ready || !pick) continue
        await tx.roomMember.update({
          where: { userId: member.player.id },
          data: { ...pick, ready: true },
        })
      }
      await tx.room.update({
        where: { id: roomId },
        data: { phase: 'LOCKED', selectionDeadline: null },
      })
      return reload(tx, roomId)
    })
  }

  async listJoinable(limit: number) {
    // the seat check is done here: a few rooms, a short list
    const rooms = await this.db.room.findMany({
      where: { status: 'OPEN', phase: 'WAITING', visibility: 'PUBLIC' },
      include: withMembers,
      orderBy: { createdAt: 'desc' },
      take: limit * 2,
    })
    return rooms
      .map(toRoom)
      .filter((room) => room.members.length < room.maxPlayers)
      .slice(0, limit)
  }
}
