import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { InMemoryInvitesRepository } from '@/repositories/memory/in-memory-invites-repository'
import type { Deadlines } from '@/services/realtime/deadlines'
import {
  CannotInviteYourselfError,
  InviteNotFoundError,
  InvitePendingError,
  PlayerBusyError,
  PlayerOfflineError,
} from '@/use-cases/_errors/invite-errors'
import { NotFriendsError } from '@/use-cases/_errors/social-errors'
import { AcceptInviteUseCase } from '@/use-cases/invites/accept-invite'
import { CancelInviteUseCase } from '@/use-cases/invites/cancel-invite'
import { DeclineInviteUseCase } from '@/use-cases/invites/decline-invite'
import { EndPlayerInvitesUseCase } from '@/use-cases/invites/end-player-invites'
import { ExpireInviteUseCase } from '@/use-cases/invites/expire-invite'
import { InviteEvents } from '@/use-cases/invites/invite-events'
import { INVITE_TIMEOUT_MS } from '@/use-cases/invites/invite-rules'
import { SendInviteUseCase } from '@/use-cases/invites/send-invite'
import { CreateInviteRoomUseCase } from '@/use-cases/rooms/create-invite-room'
import { RoomEvents } from '@/use-cases/rooms/room-events'
import { makeCreateUserData } from '@/test/helpers/factories/make-repository-data'
import { FakeNotifier, FakePresence } from '@/test/helpers/fakes/fake-realtime'
import { InMemoryDatabase } from '@/test/helpers/in-memory/in-memory-database'
import { InMemoryFriendsRepository } from '@/test/helpers/in-memory/in-memory-friends-repository'
import { InMemoryRoomsRepository } from '@/test/helpers/in-memory/in-memory-rooms-repository'
import { InMemoryUsersRepository } from '@/test/helpers/in-memory/in-memory-users-repository'

class FakeDeadlines implements Deadlines {
  readonly due = new Map<string, Date>()
  set(id: string, at: Date) {
    this.due.set(id, at)
  }
  clear(id: string) {
    this.due.delete(id)
  }
}

describe('invite use cases', () => {
  let users: InMemoryUsersRepository
  let friends: InMemoryFriendsRepository
  let rooms: InMemoryRoomsRepository
  let presence: FakePresence
  let notifier: FakeNotifier
  let invites: InMemoryInvitesRepository
  let deadlines: FakeDeadlines
  let accept: AcceptInviteUseCase
  let send: SendInviteUseCase
  let decline: DeclineInviteUseCase
  let cancel: CancelInviteUseCase
  let expire: ExpireInviteUseCase
  let endAll: EndPlayerInvitesUseCase
  let ana: string
  let bia: string
  let caio: string

  const player = async (displayName: string) => {
    const id = (await users.create(makeCreateUserData({ displayName }))).id
    presence.statuses.set(id, 'online')
    return id
  }
  const befriend = async (a: string, b: string) => {
    await friends.sendRequest(a, b, 200)
    await friends.acceptRequest(b, a, 200)
  }
  const types = (userId: string) => notifier.to(userId).map((message) => message.type)

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const db = new InMemoryDatabase()
    users = new InMemoryUsersRepository(db)
    friends = new InMemoryFriendsRepository(db)
    rooms = new InMemoryRoomsRepository(db)
    presence = new FakePresence()
    notifier = new FakeNotifier()
    invites = new InMemoryInvitesRepository()
    deadlines = new FakeDeadlines()
    const events = new InviteEvents(users, notifier)
    const createRoom = new CreateInviteRoomUseCase(rooms, users, new RoomEvents(notifier))
    accept = new AcceptInviteUseCase(invites, rooms, deadlines, events, createRoom)
    send = new SendInviteUseCase(
      users,
      friends,
      presence,
      invites,
      rooms,
      deadlines,
      events,
      accept,
    )
    decline = new DeclineInviteUseCase(invites, deadlines, events)
    cancel = new CancelInviteUseCase(invites, deadlines, events)
    expire = new ExpireInviteUseCase(invites, events)
    endAll = new EndPlayerInvitesUseCase(invites, deadlines, events)
    ana = await player('Ana_Player')
    bia = await player('Bia_Player')
    caio = await player('Caio_Player')
    await befriend(ana, bia)
    await befriend(ana, caio)
    await befriend(bia, caio)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('invites a friend, who accepts: a waiting room with both is created', async () => {
    const sent = await send.execute({ userId: ana, playerId: bia })

    expect(sent).toMatchObject({
      status: 'sent',
      room: null,
      invite: { from: { id: ana, displayName: 'Ana_Player' }, to: { id: bia }, status: 'pending' },
    })
    expect(deadlines.due.get(sent.invite.id)).toEqual(new Date(Date.now() + INVITE_TIMEOUT_MS))
    expect(notifier.to(bia)).toMatchObject([
      { type: 'invite.received', payload: { invite: { id: sent.invite.id } } },
    ])

    const accepted = await accept.execute({ userId: bia, inviteId: sent.invite.id })

    expect(accepted.invite.status).toBe('accepted')
    expect(accepted.room).toMatchObject({
      name: "Ana_Player's room",
      hostId: ana,
      phase: 'waiting',
      code: expect.stringMatching(/^[A-Z0-9]{6}$/) as string,
      players: [
        { id: ana, isHost: true, ready: false },
        { id: bia, isHost: false, ready: false },
      ],
    })
    expect(deadlines.due.size).toBe(0)
    for (const userId of [ana, bia]) {
      expect(types(userId).slice(-2)).toEqual(['room.state', 'invite.updated'])
      expect(notifier.to(userId).at(-1)).toEqual({
        type: 'invite.updated',
        payload: {
          inviteId: sent.invite.id,
          status: 'accepted',
          reason: 'accepted',
          roomId: accepted.room.id,
        },
      })
    }
  })

  it('refuses invites that make no sense', async () => {
    await expect(send.execute({ userId: ana, playerId: ana })).rejects.toBeInstanceOf(
      CannotInviteYourselfError,
    )

    const stranger = await player('Stranger')
    await expect(send.execute({ userId: ana, playerId: stranger })).rejects.toBeInstanceOf(
      NotFriendsError,
    )

    presence.statuses.set(bia, 'offline')
    await expect(send.execute({ userId: ana, playerId: bia })).rejects.toBeInstanceOf(
      PlayerOfflineError,
    )
    presence.statuses.set(bia, 'in_match')
    await expect(send.execute({ userId: ana, playerId: bia })).rejects.toBeInstanceOf(
      PlayerBusyError,
    )
    expect(notifier.sent).toEqual([])
  })

  it('allows one invite waiting at a time, and an invite back accepts the first one', async () => {
    const first = await send.execute({ userId: ana, playerId: bia })
    await expect(send.execute({ userId: ana, playerId: caio })).rejects.toBeInstanceOf(
      InvitePendingError,
    )

    // bia invites ana back instead of accepting: same thing as accepting
    const back = await send.execute({ userId: bia, playerId: ana })

    expect(back).toMatchObject({
      status: 'accepted',
      invite: { id: first.invite.id },
      room: { hostId: ana },
    })
  })

  it('cancels the other pending invites when one is accepted, and keeps players in a room out', async () => {
    const toAna = await send.execute({ userId: caio, playerId: ana })
    const toBia = await send.execute({ userId: ana, playerId: bia })

    await accept.execute({ userId: bia, inviteId: toBia.invite.id })

    expect(await invites.findById(toAna.invite.id)).toMatchObject({
      status: 'cancelled',
      reason: 'player_busy',
    })
    expect(deadlines.due.has(toAna.invite.id)).toBe(false)
    expect(notifier.to(caio).at(-1)).toEqual({
      type: 'invite.updated',
      payload: { inviteId: toAna.invite.id, status: 'cancelled', reason: 'player_busy' },
    })
    // ana and bia are in a room now
    await expect(send.execute({ userId: caio, playerId: bia })).rejects.toBeInstanceOf(
      PlayerBusyError,
    )
  })

  it('declines and cancels, telling both players', async () => {
    const first = await send.execute({ userId: ana, playerId: bia })
    // only the invited friend answers
    await expect(accept.execute({ userId: ana, inviteId: first.invite.id })).rejects.toBeInstanceOf(
      InviteNotFoundError,
    )
    await decline.execute({ userId: bia, inviteId: first.invite.id })
    expect(notifier.to(ana).at(-1)).toMatchObject({
      type: 'invite.updated',
      payload: { status: 'declined', reason: 'declined' },
    })
    // a late answer finds nothing
    await expect(accept.execute({ userId: bia, inviteId: first.invite.id })).rejects.toBeInstanceOf(
      InviteNotFoundError,
    )

    const second = await send.execute({ userId: ana, playerId: bia })
    // only the inviter cancels
    await expect(
      cancel.execute({ userId: bia, inviteId: second.invite.id }),
    ).rejects.toBeInstanceOf(InviteNotFoundError)
    await cancel.execute({ userId: ana, inviteId: second.invite.id })
    expect(notifier.to(bia).at(-1)).toMatchObject({ payload: { status: 'cancelled' } })
    expect(deadlines.due.size).toBe(0)
  })

  it('expires unanswered invites, only once they are due', async () => {
    const pending = await send.execute({ userId: ana, playerId: bia })
    await expire.execute({ inviteId: pending.invite.id })
    expect((await invites.findById(pending.invite.id))?.status).toBe('pending')

    vi.advanceTimersByTime(INVITE_TIMEOUT_MS)
    await expire.execute({ inviteId: pending.invite.id })
    expect(notifier.to(ana).at(-1)).toMatchObject({ payload: { status: 'expired' } })
  })

  it('ends the invites of a player who goes offline', async () => {
    const pending = await send.execute({ userId: caio, playerId: ana })

    await endAll.execute({ userId: ana })

    expect(await invites.findById(pending.invite.id)).toMatchObject({
      status: 'cancelled',
      reason: 'player_offline',
    })
    expect(types(caio).at(-1)).toBe('invite.updated')
    expect(deadlines.due.size).toBe(0)
  })

  it('keeps players who joined a room out of an invite sent before', async () => {
    const pending = await send.execute({ userId: ana, playerId: bia })
    await rooms.create({
      code: 'ROOM22',
      name: 'Room',
      hostId: bia,
      mode: '1v1',
      mapId: 'map_arena',
      maxPlayers: 2,
      visibility: 'PRIVATE',
      inviteId: null,
      members: [{ userId: bia }],
    })

    await expect(
      accept.execute({ userId: bia, inviteId: pending.invite.id }),
    ).rejects.toBeInstanceOf(PlayerBusyError)
  })
})
