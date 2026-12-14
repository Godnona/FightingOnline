import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { InMemoryMatchmakingQueue } from '@/repositories/memory/in-memory-matchmaking-queue'
import type { Deadlines } from '@/services/realtime/deadlines'
import { PlayerBusyError } from '@/use-cases/_errors/invite-errors'
import {
  AlreadyInQueueError,
  BuildVersionRequiredError,
  MatchAlreadyAcceptedError,
  NoMatchToConfirmError,
} from '@/use-cases/_errors/matchmaking-errors'
import { NotRoomHostError, UnknownModeError } from '@/use-cases/_errors/room-errors'
import { AcceptMatchUseCase } from '@/use-cases/matchmaking/accept-match'
import { DeclineMatchUseCase } from '@/use-cases/matchmaking/decline-match'
import { ExpireMatchConfirmationUseCase } from '@/use-cases/matchmaking/expire-match-confirmation'
import { JoinQueueUseCase } from '@/use-cases/matchmaking/join-queue'
import { LeaveQueueUseCase } from '@/use-cases/matchmaking/leave-queue'
import { MATCH_ACCEPT_TIMEOUT_MS, MatchPlayersUseCase } from '@/use-cases/matchmaking/match-players'
import { Matchmaker } from '@/use-cases/matchmaking/matchmaker'
import { MatchmakingEvents } from '@/use-cases/matchmaking/matchmaking-events'
import { ReopenMatchRoomUseCase } from '@/use-cases/matchmaking/reopen-match-room'
import { LeaveRoomUseCase } from '@/use-cases/rooms/leave-room'
import { RoomEvents } from '@/use-cases/rooms/room-events'
import { ROOM_SELECTION_TIMEOUT_MS } from '@/use-cases/rooms/room-rules'
import { StartRoomSelectionUseCase } from '@/use-cases/rooms/start-room-selection'
import { makeCreateUserData } from '@/test/helpers/factories/make-repository-data'
import { FakeNotifier } from '@/test/helpers/fakes/fake-realtime'
import { InMemoryDatabase } from '@/test/helpers/in-memory/in-memory-database'
import { InMemoryRoomsRepository } from '@/test/helpers/in-memory/in-memory-rooms-repository'
import { InMemoryUsersRepository } from '@/test/helpers/in-memory/in-memory-users-repository'

const BUILD = { simulationVersion: '1', configurationHash: 'a'.repeat(64) }
const OTHER_BUILD = { simulationVersion: '2', configurationHash: 'a'.repeat(64) }

class FakeDeadlines implements Deadlines {
  readonly due = new Map<string, Date>()
  set(id: string, at: Date) {
    this.due.set(id, at)
  }
  clear(id: string) {
    this.due.delete(id)
  }
}

describe('matchmaking use cases', () => {
  let users: InMemoryUsersRepository
  let rooms: InMemoryRoomsRepository
  let queue: InMemoryMatchmakingQueue
  let notifier: FakeNotifier
  let deadlines: FakeDeadlines
  let join: JoinQueueUseCase
  let leaveQueue: LeaveQueueUseCase
  let accept: AcceptMatchUseCase
  let decline: DeclineMatchUseCase
  let expire: ExpireMatchConfirmationUseCase
  let leaveRoom: LeaveRoomUseCase
  let start: StartRoomSelectionUseCase
  let ana: string
  let bia: string
  let caio: string

  const player = async (displayName: string) =>
    (await users.create(makeCreateUserData({ displayName }))).id
  const last = (userId: string, type: string) =>
    notifier
      .to(userId)
      .filter((message) => message.type === type)
      .at(-1)?.payload as Record<string, unknown> | undefined
  /** ana and bia matched, room confirming */
  const matched = async () => {
    await join.execute({ userId: ana, build: BUILD })
    const result = await join.execute({ userId: bia, build: BUILD })
    if (result.status !== 'matched') throw new Error('setup failed')
    return result.room
  }

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const db = new InMemoryDatabase()
    users = new InMemoryUsersRepository(db)
    rooms = new InMemoryRoomsRepository(db)
    queue = new InMemoryMatchmakingQueue()
    notifier = new FakeNotifier()
    deadlines = new FakeDeadlines()
    const roomEvents = new RoomEvents(notifier)
    const events = new MatchmakingEvents(notifier)
    const matchmaker = new Matchmaker(
      queue,
      rooms,
      new MatchPlayersUseCase(rooms, deadlines, events, roomEvents),
    )
    const reopen = new ReopenMatchRoomUseCase(rooms, deadlines, matchmaker, events, roomEvents)
    join = new JoinQueueUseCase(rooms, matchmaker)
    leaveQueue = new LeaveQueueUseCase(queue, reopen)
    accept = new AcceptMatchUseCase(rooms, deadlines, roomEvents)
    decline = new DeclineMatchUseCase(rooms, reopen)
    expire = new ExpireMatchConfirmationUseCase(rooms, reopen)
    leaveRoom = new LeaveRoomUseCase(
      rooms,
      deadlines,
      roomEvents,
      async (roomId, userId, reason) => {
        await queue.leave(userId)
        await reopen.execute({ roomId, removeUserIds: [userId], reason })
      },
    )
    start = new StartRoomSelectionUseCase(rooms, deadlines, roomEvents)
    ana = await player('Ana_Player')
    bia = await player('Bia_Player')
    caio = await player('Caio_Player')
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('pairs two players of the same build and asks both to accept', async () => {
    expect(await join.execute({ userId: ana, build: BUILD })).toMatchObject({
      status: 'queued',
      mode: '1v1',
    })

    const result = await join.execute({ userId: bia, build: BUILD })

    const acceptDeadline = new Date(Date.now() + MATCH_ACCEPT_TIMEOUT_MS)
    expect(result).toMatchObject({
      status: 'matched',
      room: {
        name: 'Quick match',
        source: 'matchmaking',
        phase: 'confirming',
        acceptDeadline: acceptDeadline.toISOString(),
        hostId: ana,
        players: [{ id: ana }, { id: bia }],
      },
    })
    const roomId = result.status === 'matched' ? result.room.id : ''
    expect(deadlines.due.get(roomId)).toEqual(acceptDeadline)
    for (const userId of [ana, bia]) {
      expect(last(userId, 'matchmaking.matched')).toEqual({
        roomId,
        acceptDeadline: acceptDeadline.toISOString(),
      })
    }
    expect(await queue.find(ana)).toBeNull()
  })

  it('starts the 60-second selection once both accept', async () => {
    const room = await matched()

    expect(await accept.execute({ userId: ana })).toEqual({ started: false })
    await expect(accept.execute({ userId: ana })).rejects.toBeInstanceOf(MatchAlreadyAcceptedError)
    expect(last(bia, 'room.state')).toMatchObject({
      room: { phase: 'confirming', players: [{ ready: true }, { ready: false }] },
    })

    expect(await accept.execute({ userId: bia })).toEqual({ started: true })

    const selectionDeadline = new Date(Date.now() + ROOM_SELECTION_TIMEOUT_MS)
    expect(deadlines.due.get(room.id)).toEqual(selectionDeadline)
    for (const userId of [ana, bia]) {
      expect(last(userId, 'room.selection.started')).toEqual({
        roomId: room.id,
        selectionDeadline: selectionDeadline.toISOString(),
      })
      expect(last(userId, 'room.state')).toMatchObject({
        room: { phase: 'selecting', players: [{ ready: false }, { ready: false }] },
      })
    }
    await expect(accept.execute({ userId: ana })).rejects.toBeInstanceOf(NoMatchToConfirmError)
  })

  it('on decline, the other one keeps the room and the next compatible player joins it', async () => {
    const room = await matched()
    await accept.execute({ userId: ana })

    await decline.execute({ userId: bia })

    expect(last(bia, 'matchmaking.cancelled')).toEqual({
      roomId: room.id,
      reason: 'declined',
      searching: false,
    })
    expect(last(ana, 'matchmaking.cancelled')).toEqual({
      roomId: room.id,
      reason: 'declined',
      searching: true,
    })
    expect(last(ana, 'room.state')).toMatchObject({
      room: { id: room.id, phase: 'waiting', players: [{ id: ana, ready: false }] },
    })
    expect(await rooms.findOpenOf(bia)).toBeNull()
    expect(await queue.find(ana)).toMatchObject({ roomId: room.id })

    // caio comes along: he lands in ana's room, and both accept again
    const next = await join.execute({ userId: caio, build: BUILD })
    expect(next).toMatchObject({
      status: 'matched',
      room: { id: room.id, phase: 'confirming', players: [{ id: ana }, { id: caio }] },
    })
  })

  it('a requeued room keeps its place ahead of newcomers', async () => {
    const room = await matched()
    await decline.execute({ userId: bia })
    // ana waits again with her room; caio, on another build, waits too
    await join.execute({ userId: caio, build: OTHER_BUILD })
    const duda = await player('Duda_Player')

    expect(await join.execute({ userId: duda, build: BUILD })).toMatchObject({
      status: 'matched',
      room: { id: room.id, players: [{ id: ana }, { id: duda }] },
    })
  })

  it('removes who did not accept in time, only once it is due', async () => {
    const room = await matched()
    await accept.execute({ userId: bia })

    await expire.execute({ roomId: room.id })
    expect(last(ana, 'matchmaking.cancelled')).toBeUndefined()

    vi.advanceTimersByTime(MATCH_ACCEPT_TIMEOUT_MS)
    await expire.execute({ roomId: room.id })

    expect(last(ana, 'matchmaking.cancelled')).toMatchObject({
      reason: 'timeout',
      searching: false,
    })
    expect(last(bia, 'matchmaking.cancelled')).toMatchObject({ reason: 'timeout', searching: true })
    // bia keeps the room and is the host now
    expect(last(bia, 'room.state')).toMatchObject({
      room: { hostId: bia, phase: 'waiting', players: [{ id: bia }] },
    })
  })

  it('closes the room when nobody accepted in time', async () => {
    const room = await matched()

    vi.advanceTimersByTime(MATCH_ACCEPT_TIMEOUT_MS)
    await expire.execute({ roomId: room.id })

    expect(await rooms.findOpenById(room.id)).toBeNull()
    expect(await queue.find(ana)).toBeNull()
    expect(await queue.find(bia)).toBeNull()
  })

  it('leaving a match room, even mid selection, puts the other one back to searching', async () => {
    const room = await matched()
    await accept.execute({ userId: ana })
    await accept.execute({ userId: bia })

    await leaveRoom.execute({ userId: bia })

    expect(last(ana, 'matchmaking.cancelled')).toMatchObject({
      reason: 'player_left',
      searching: true,
    })
    expect(await queue.find(ana)).toMatchObject({ roomId: room.id })
    expect(deadlines.due.has(room.id)).toBe(false)

    // the one searching gives up: out of the queue, and the empty room closes
    expect(await leaveQueue.execute({ userId: ana })).toEqual({ left: true })
    expect(await rooms.findOpenById(room.id)).toBeNull()
  })

  it('never pairs different builds', async () => {
    await join.execute({ userId: ana, build: BUILD })

    expect(await join.execute({ userId: bia, build: OTHER_BUILD })).toMatchObject({
      status: 'queued',
    })
    expect(await join.execute({ userId: caio, build: OTHER_BUILD })).toMatchObject({
      status: 'matched',
      room: { players: [{ id: bia }, { id: caio }] },
    })
    expect(await queue.find(ana)).toMatchObject({ userId: ana })
  })

  it('refuses players without a build, in a room, already queued or with an unknown mode', async () => {
    await expect(join.execute({ userId: ana, build: null })).rejects.toBeInstanceOf(
      BuildVersionRequiredError,
    )
    await expect(join.execute({ userId: ana, build: BUILD, mode: '5v5' })).rejects.toBeInstanceOf(
      UnknownModeError,
    )
    await join.execute({ userId: ana, build: BUILD })
    await expect(join.execute({ userId: ana, build: BUILD })).rejects.toBeInstanceOf(
      AlreadyInQueueError,
    )
    await expect(accept.execute({ userId: caio })).rejects.toBeInstanceOf(NoMatchToConfirmError)
    await expect(decline.execute({ userId: caio })).rejects.toBeInstanceOf(NoMatchToConfirmError)

    await rooms.create({
      code: 'ROOM22',
      name: 'Room',
      hostId: caio,
      mode: '1v1',
      mapId: 'map_arena',
      maxPlayers: 2,
      visibility: 'PRIVATE',
      inviteId: null,
      members: [{ userId: caio }],
    })
    await expect(join.execute({ userId: caio, build: BUILD })).rejects.toBeInstanceOf(
      PlayerBusyError,
    )
  })

  it('gives no host controls in a match room', async () => {
    await matched()

    await expect(start.execute({ userId: ana })).rejects.toBeInstanceOf(NotRoomHostError)
  })
})
