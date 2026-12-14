import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Deadlines } from '@/services/realtime/deadlines'
import { SerumNotOwnedError } from '@/use-cases/_errors/inventory-errors'
import {
  AlreadyInRoomError,
  CannotKickYourselfError,
  NotInRoomError,
  NotRoomHostError,
  PlayerNotInRoomError,
  RoomFullError,
  RoomNotFoundError,
  RoomNotFullError,
  RoomNotJoinableError,
  RoomNotWaitingError,
  UnknownMapError,
  UnknownModeError,
} from '@/use-cases/_errors/room-errors'
import {
  SelectionConfirmedError,
  SelectionIncompleteError,
  SelectionNotOpenError,
  UnknownCharacterError,
  UnknownSerumError,
} from '@/use-cases/_errors/selection-errors'
import { ConfirmRoomSelectionUseCase } from '@/use-cases/rooms/confirm-room-selection'
import { CreateRoomUseCase } from '@/use-cases/rooms/create-room'
import { FinalizeRoomSelectionUseCase } from '@/use-cases/rooms/finalize-room-selection'
import { JoinRoomUseCase } from '@/use-cases/rooms/join-room'
import { KickRoomPlayerUseCase } from '@/use-cases/rooms/kick-room-player'
import { LeaveRoomUseCase } from '@/use-cases/rooms/leave-room'
import { RoomEvents } from '@/use-cases/rooms/room-events'
import { generateRoomCode, ROOM_SELECTION_TIMEOUT_MS } from '@/use-cases/rooms/room-rules'
import { SelectRoomLoadoutUseCase } from '@/use-cases/rooms/select-room-loadout'
import { StartRoomSelectionUseCase } from '@/use-cases/rooms/start-room-selection'
import { UpdateRoomSettingsUseCase } from '@/use-cases/rooms/update-room-settings'
import { makeCreateUserData } from '@/test/helpers/factories/make-repository-data'
import { FakeNotifier } from '@/test/helpers/fakes/fake-realtime'
import { InMemoryCatalogRepository } from '@/test/helpers/in-memory/in-memory-catalog-repository'
import { InMemoryDatabase } from '@/test/helpers/in-memory/in-memory-database'
import { InMemoryInventoryRepository } from '@/test/helpers/in-memory/in-memory-inventory-repository'
import { InMemoryRoomsRepository } from '@/test/helpers/in-memory/in-memory-rooms-repository'
import { InMemoryUsersRepository } from '@/test/helpers/in-memory/in-memory-users-repository'

const LOADOUT = { characterId: 'char_xandros', serumIds: ['serum_blue', 'serum_blue', 'serum_red'] }

class FakeDeadlines implements Deadlines {
  readonly due = new Map<string, Date>()
  set(id: string, at: Date) {
    this.due.set(id, at)
  }
  clear(id: string) {
    this.due.delete(id)
  }
}

describe('room use cases', () => {
  let db: InMemoryDatabase
  let rooms: InMemoryRoomsRepository
  let drawnFrom: number[]
  let notifier: FakeNotifier
  let deadlines: FakeDeadlines
  let create: CreateRoomUseCase
  let join: JoinRoomUseCase
  let leave: LeaveRoomUseCase
  let settings: UpdateRoomSettingsUseCase
  let start: StartRoomSelectionUseCase
  let select: SelectRoomLoadoutUseCase
  let ready: ConfirmRoomSelectionUseCase
  let finalize: FinalizeRoomSelectionUseCase
  let kick: KickRoomPlayerUseCase
  let ana: string
  let bia: string
  let caio: string

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    db = new InMemoryDatabase()
    // a serum that is not a starter item, so ownership can be tested
    db.serums.push({ ...db.serums[0]!, id: 'serum_gold', name: 'Gold Serum' })
    const users = new InMemoryUsersRepository(db)
    const catalog = new InMemoryCatalogRepository(db)
    const inventory = new InMemoryInventoryRepository(db)
    rooms = new InMemoryRoomsRepository(db)
    drawnFrom = []
    notifier = new FakeNotifier()
    deadlines = new FakeDeadlines()
    const events = new RoomEvents(notifier)
    create = new CreateRoomUseCase(rooms, users, events)
    join = new JoinRoomUseCase(rooms, events)
    leave = new LeaveRoomUseCase(rooms, deadlines, events)
    settings = new UpdateRoomSettingsUseCase(rooms, events)
    start = new StartRoomSelectionUseCase(rooms, deadlines, events)
    select = new SelectRoomLoadoutUseCase(catalog, inventory, rooms, events)
    ready = new ConfirmRoomSelectionUseCase(rooms, deadlines, events)
    finalize = new FinalizeRoomSelectionUseCase(rooms, catalog, events, (max) => {
      drawnFrom.push(max)
      return max - 1
    })
    kick = new KickRoomPlayerUseCase(rooms, deadlines, events)
    ana = (await users.create(makeCreateUserData({ displayName: 'Ana_Player' }))).id
    bia = (await users.create(makeCreateUserData({ displayName: 'Bia_Player' }))).id
    caio = (await users.create(makeCreateUserData({ displayName: 'Caio_Player' }))).id
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const lastOf = (userId: string, type: string) =>
    notifier
      .to(userId)
      .filter((message) => message.type === type)
      .at(-1)?.payload as Record<string, unknown> & { room?: Record<string, unknown> }

  /** ana's room with bia in it */
  const fullRoom = async () => {
    const room = await create.execute({ userId: ana })
    await join.execute({ userId: bia, code: room.code })
    return room
  }

  it('makes codes that are easy to read', () => {
    for (let i = 0; i < 50; i++) expect(generateRoomCode()).toMatch(/^[A-HJKMNP-Z2-9]{6}$/)
  })

  it('creates a private 1v1 waiting room named after the host, joined by code', async () => {
    const room = await create.execute({ userId: ana })
    expect(room).toMatchObject({
      name: "Ana_Player's room",
      hostId: ana,
      mode: '1v1',
      mapId: 'map_arena',
      maxPlayers: 2,
      visibility: 'private',
      phase: 'waiting',
      selectionDeadline: null,
      players: [{ id: ana, isHost: true, ready: false, characterId: null }],
    })
    expect((await create.execute({ userId: caio, name: 'Fight club' })).name).toBe('Fight club')

    const joined = await join.execute({ userId: bia, code: ` ${room.code.toLowerCase()} ` })
    expect(joined.players.map((player) => player.id)).toEqual([ana, bia])
    expect(lastOf(ana, 'room.state').room).toMatchObject({ players: [{ id: ana }, { id: bia }] })

    // the room is full (caio, in his own room, would also be refused for that)
    await expect(join.execute({ userId: caio, code: room.code })).rejects.toBeInstanceOf(
      RoomFullError,
    )
    const duda = (await new InMemoryUsersRepository(db).create(makeCreateUserData())).id
    await expect(join.execute({ userId: duda, code: room.code })).rejects.toBeInstanceOf(
      RoomFullError,
    )
    await expect(join.execute({ userId: duda, code: 'ZZZZZZ' })).rejects.toBeInstanceOf(
      RoomNotFoundError,
    )
    await expect(create.execute({ userId: bia })).rejects.toBeInstanceOf(AlreadyInRoomError)
  })

  it('refuses unknown settings', async () => {
    await expect(create.execute({ userId: ana, mode: '5v5' })).rejects.toBeInstanceOf(
      UnknownModeError,
    )
    await expect(create.execute({ userId: ana, mapId: 'map_moon' })).rejects.toBeInstanceOf(
      UnknownMapError,
    )
  })

  it('lets only the host start, with every seat taken, and then locks the roster', async () => {
    const room = await create.execute({ userId: ana })
    await expect(start.execute({ userId: ana })).rejects.toBeInstanceOf(RoomNotFullError)
    await join.execute({ userId: bia, code: room.code })
    await expect(start.execute({ userId: bia })).rejects.toBeInstanceOf(NotRoomHostError)

    await start.execute({ userId: ana })

    const deadline = new Date(Date.now() + ROOM_SELECTION_TIMEOUT_MS)
    expect(deadlines.due.get(room.id)).toEqual(deadline)
    for (const userId of [ana, bia]) {
      expect(lastOf(userId, 'room.selection.started')).toEqual({
        roomId: room.id,
        selectionDeadline: deadline.toISOString(),
      })
      expect(lastOf(userId, 'room.state').room).toMatchObject({ phase: 'selecting' })
    }
    await expect(start.execute({ userId: ana })).rejects.toBeInstanceOf(RoomNotWaitingError)
    await expect(settings.execute({ userId: ana, name: 'x' })).rejects.toBeInstanceOf(
      RoomNotWaitingError,
    )
    // nobody joins once it started (bia leaves, caio can't take her seat... the room waits again)
    await leave.execute({ userId: bia })
    await expect(join.execute({ userId: caio, code: room.code })).resolves.toBeTruthy()
  })

  it('refuses joining a room that is selecting', async () => {
    const room = await fullRoom()
    await start.execute({ userId: ana })
    // a third seat does not exist in 1v1, so make one to test the lock
    db.rooms.find((item) => item.id === room.id)!.maxPlayers = 3

    await expect(join.execute({ userId: caio, code: room.code })).rejects.toBeInstanceOf(
      RoomNotJoinableError,
    )
  })

  it('takes picks only during the selection, checks them, and allows repeated serums', async () => {
    await fullRoom()
    await expect(select.execute({ userId: ana, ...LOADOUT })).rejects.toBeInstanceOf(
      SelectionNotOpenError,
    )
    await start.execute({ userId: ana })

    await expect(
      select.execute({ userId: ana, characterId: 'char_nobody', serumIds: [] }),
    ).rejects.toBeInstanceOf(UnknownCharacterError)
    await expect(
      select.execute({ userId: ana, characterId: null, serumIds: ['serum_x'] }),
    ).rejects.toBeInstanceOf(UnknownSerumError)
    await expect(
      select.execute({ userId: ana, characterId: null, serumIds: ['serum_gold'] }),
    ).rejects.toBeInstanceOf(SerumNotOwnedError)

    await select.execute({ userId: ana, characterId: null, serumIds: ['serum_blue'] })
    await select.execute({ userId: ana, ...LOADOUT })
    expect(lastOf(bia, 'room.state').room).toMatchObject({
      players: [{ id: ana, ...LOADOUT, ready: false }, { id: bia }],
    })
  })

  it('Ready locks a pick; when both are ready the picks lock for the loading scene', async () => {
    const room = await fullRoom()
    await start.execute({ userId: ana })
    // a character is needed; serums are optional
    await select.execute({ userId: ana, characterId: null, serumIds: ['serum_red'] })
    await expect(ready.execute({ userId: ana })).rejects.toBeInstanceOf(SelectionIncompleteError)

    await select.execute({ userId: ana, ...LOADOUT })
    expect(await ready.execute({ userId: ana })).toEqual({ locked: false })
    await expect(ready.execute({ userId: ana })).rejects.toBeInstanceOf(SelectionConfirmedError)
    await expect(select.execute({ userId: ana, ...LOADOUT })).rejects.toBeInstanceOf(
      SelectionConfirmedError,
    )
    expect(deadlines.due.has(room.id)).toBe(true)

    await select.execute({ userId: bia, characterId: 'char_rx9', serumIds: [] })
    expect(await ready.execute({ userId: bia })).toEqual({ locked: true })

    expect(deadlines.due.has(room.id)).toBe(false)
    for (const userId of [ana, bia]) {
      expect(lastOf(userId, 'room.selection.locked')).toEqual({
        roomId: room.id,
        players: [
          { id: ana, ...LOADOUT, autoFilled: false },
          { id: bia, characterId: 'char_rx9', serumIds: [], autoFilled: false },
        ],
      })
      expect(lastOf(userId, 'room.state').room).toMatchObject({ phase: 'locked' })
    }
  })

  it('locks on timeout as picked: a random character if none, serums never filled', async () => {
    const room = await fullRoom()
    await start.execute({ userId: ana })
    // ana picked one serum and no character; bia picked a character and no serums
    await select.execute({ userId: ana, characterId: null, serumIds: ['serum_red'] })
    await select.execute({ userId: bia, characterId: 'char_rx9', serumIds: [] })

    // not due yet: nothing happens
    await finalize.execute({ roomId: room.id })
    expect(lastOf(ana, 'room.selection.locked')).toBeUndefined()

    vi.advanceTimersByTime(ROOM_SELECTION_TIMEOUT_MS)
    await finalize.execute({ roomId: room.id })

    expect(drawnFrom).toEqual([2])
    expect(lastOf(ana, 'room.selection.locked')).toEqual({
      roomId: room.id,
      players: [
        // the draw picked the second active character
        { id: ana, characterId: 'char_xandros', serumIds: ['serum_red'], autoFilled: true },
        { id: bia, characterId: 'char_rx9', serumIds: [], autoFilled: false },
      ],
    })
    // running again (a late timer) changes nothing
    const count = notifier.sent.length
    await finalize.execute({ roomId: room.id })
    expect(notifier.sent).toHaveLength(count)
  })

  it('cancels the selection when a player leaves or is kicked: back to waiting', async () => {
    const room = await fullRoom()
    await start.execute({ userId: ana })

    await leave.execute({ userId: bia })
    expect(deadlines.due.has(room.id)).toBe(false)
    expect(lastOf(ana, 'room.selection.cancelled')).toEqual({
      roomId: room.id,
      reason: 'player_left',
    })
    expect(lastOf(ana, 'room.state').room).toMatchObject({
      phase: 'waiting',
      players: [{ id: ana }],
    })

    await join.execute({ userId: bia, code: room.code })
    await start.execute({ userId: ana })
    await kick.execute({ userId: ana, playerId: bia })
    expect(lastOf(bia, 'room.kicked')).toEqual({ roomId: room.id })
    expect(lastOf(ana, 'room.selection.cancelled')).toMatchObject({ reason: 'player_kicked' })
  })

  it('lets only the host change settings and kick', async () => {
    const room = await fullRoom()

    await expect(settings.execute({ userId: bia, visibility: 'public' })).rejects.toBeInstanceOf(
      NotRoomHostError,
    )
    await settings.execute({ userId: ana, name: 'Fight club', visibility: 'public' })
    expect(lastOf(bia, 'room.state').room).toMatchObject({
      name: 'Fight club',
      visibility: 'public',
    })
    await expect(kick.execute({ userId: bia, playerId: ana })).rejects.toBeInstanceOf(
      NotRoomHostError,
    )
    await expect(kick.execute({ userId: ana, playerId: ana })).rejects.toBeInstanceOf(
      CannotKickYourselfError,
    )
    await expect(kick.execute({ userId: ana, playerId: caio })).rejects.toBeInstanceOf(
      PlayerNotInRoomError,
    )

    await kick.execute({ userId: ana, playerId: bia })
    expect(lastOf(ana, 'room.state').room).toMatchObject({ players: [{ id: ana }] })
    expect(await rooms.findOpenOf(bia)).toBeNull()
    expect(room.id).toBeTruthy()
  })

  it('passes the host on when the host leaves, and closes the empty room', async () => {
    const room = await fullRoom()

    expect(await leave.execute({ userId: ana })).toEqual({ left: true })
    expect(lastOf(bia, 'room.state').room).toMatchObject({
      hostId: bia,
      players: [{ id: bia, isHost: true }],
    })
    expect(await leave.execute({ userId: ana })).toEqual({ left: false })

    await leave.execute({ userId: bia })
    expect(await rooms.findOpenByCode(room.code)).toBeNull()
    await expect(settings.execute({ userId: bia })).rejects.toBeInstanceOf(NotInRoomError)
  })
})
