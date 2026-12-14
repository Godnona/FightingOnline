import { beforeEach, describe, expect, it } from 'vitest'

import { PlayerNotFoundError } from '@/use-cases/_errors/profile-errors'
import {
  AlreadyFriendsError,
  CannotFriendYourselfError,
  FriendRequestAlreadySentError,
  FriendRequestNotFoundError,
  NotFriendsError,
} from '@/use-cases/_errors/social-errors'
import { AcceptFriendRequestUseCase } from '@/use-cases/social/accept-friend-request'
import { CancelFriendRequestUseCase } from '@/use-cases/social/cancel-friend-request'
import { DeclineFriendRequestUseCase } from '@/use-cases/social/decline-friend-request'
import { FriendEvents } from '@/use-cases/social/friend-events'
import { ListFriendRequestsUseCase } from '@/use-cases/social/list-friend-requests'
import { ListFriendsUseCase } from '@/use-cases/social/list-friends'
import { RemoveFriendUseCase } from '@/use-cases/social/remove-friend'
import { SearchPlayersUseCase } from '@/use-cases/social/search-players'
import { SendFriendRequestUseCase } from '@/use-cases/social/send-friend-request'
import { makeCreateUserData } from '@/test/helpers/factories/make-repository-data'
import { FakeNotifier, FakePresence } from '@/test/helpers/fakes/fake-realtime'
import { InMemoryDatabase } from '@/test/helpers/in-memory/in-memory-database'
import { InMemoryFriendsRepository } from '@/test/helpers/in-memory/in-memory-friends-repository'
import { InMemoryUsersRepository } from '@/test/helpers/in-memory/in-memory-users-repository'

describe('friends use cases', () => {
  let db: InMemoryDatabase
  let users: InMemoryUsersRepository
  let friends: InMemoryFriendsRepository
  let presence: FakePresence
  let notifier: FakeNotifier
  let events: FriendEvents
  let ana: string
  let bia: string

  const player = async (displayName: string) =>
    (await users.create(makeCreateUserData({ displayName }))).id

  const send = (userId: string, playerId: string) =>
    new SendFriendRequestUseCase(users, friends, events).execute({ userId, playerId })
  const accept = (userId: string, playerId: string) =>
    new AcceptFriendRequestUseCase(friends, events).execute({ userId, playerId })

  beforeEach(async () => {
    db = new InMemoryDatabase()
    users = new InMemoryUsersRepository(db)
    friends = new InMemoryFriendsRepository(db)
    presence = new FakePresence()
    notifier = new FakeNotifier()
    events = new FriendEvents(friends, presence, notifier)
    ana = await player('Ana_Player')
    bia = await player('Bia_Player')
  })

  it('sends a request, then the other player accepts it', async () => {
    expect(await send(ana, bia)).toMatchObject({
      status: 'requested',
      player: { id: bia, displayName: 'Bia_Player' },
    })

    const requests = await new ListFriendRequestsUseCase(friends).execute({ userId: bia })
    expect(requests.incoming).toMatchObject([{ player: { id: ana } }])
    expect(requests.outgoing).toEqual([])

    presence.statuses.set(ana, 'online')
    const friend = await accept(bia, ana)
    expect(friend).toMatchObject({
      player: { id: ana, displayName: 'Ana_Player' },
      status: 'online',
    })
    expect(await new ListFriendsUseCase(friends, events).execute({ userId: ana })).toMatchObject([
      { player: { id: bia }, status: 'offline' },
    ])
  })

  it('pushes the request and its answer to the other player', async () => {
    await send(ana, bia)
    expect(notifier.to(bia)).toEqual([
      {
        type: 'friend.request.received',
        payload: {
          player: { id: ana, displayName: 'Ana_Player', avatar: null },
          sentAt: expect.any(String) as string,
        },
      },
    ])

    presence.statuses.set(bia, 'in_match')
    await accept(bia, ana)
    expect(notifier.to(ana)).toEqual([
      {
        type: 'friend.request.accepted',
        payload: {
          friend: {
            id: bia,
            displayName: 'Bia_Player',
            avatar: null,
            since: expect.any(String) as string,
            status: 'in_match',
          },
        },
      },
    ])
  })

  it('makes friends right away when the other player had already asked', async () => {
    await send(bia, ana)

    expect(await send(ana, bia)).toMatchObject({ status: 'accepted' })
    // bia asked first, so bia is told it turned into a friendship
    expect(notifier.to(bia).map((message) => message.type)).toEqual(['friend.request.accepted'])
  })

  it('refuses requests that make no sense, and pushes nothing for them', async () => {
    await expect(send(ana, ana)).rejects.toBeInstanceOf(CannotFriendYourselfError)
    await expect(send(ana, '00000000-0000-7000-8000-000000000000')).rejects.toBeInstanceOf(
      PlayerNotFoundError,
    )

    await send(ana, bia)
    await expect(send(ana, bia)).rejects.toBeInstanceOf(FriendRequestAlreadySentError)

    await accept(bia, ana)
    await expect(send(bia, ana)).rejects.toBeInstanceOf(AlreadyFriendsError)
    expect(notifier.sent.map((item) => item.message.type)).toEqual([
      'friend.request.received',
      'friend.request.accepted',
    ])
  })

  it('hides banned players from requests and search', async () => {
    db.users.find((user) => user.id === bia)!.status = 'BANNED'

    await expect(send(ana, bia)).rejects.toBeInstanceOf(PlayerNotFoundError)
    expect(await new SearchPlayersUseCase(users).execute({ userId: ana, query: 'bia' })).toEqual([])
  })

  it('declines, cancels and removes, and reports what is not there', async () => {
    const decline = new DeclineFriendRequestUseCase(friends)
    const cancel = new CancelFriendRequestUseCase(friends, events)
    const remove = new RemoveFriendUseCase(friends, events)

    await send(ana, bia)
    // only the receiver declines and only the sender cancels
    await expect(decline.execute({ userId: ana, playerId: bia })).rejects.toBeInstanceOf(
      FriendRequestNotFoundError,
    )
    await expect(cancel.execute({ userId: bia, playerId: ana })).rejects.toBeInstanceOf(
      FriendRequestNotFoundError,
    )
    await decline.execute({ userId: bia, playerId: ana })
    // declining is silent on purpose
    expect(notifier.to(ana)).toEqual([])

    await send(ana, bia)
    await cancel.execute({ userId: ana, playerId: bia })
    expect(db.friendRequests).toEqual([])
    expect(notifier.to(bia).at(-1)).toEqual({
      type: 'friend.request.cancelled',
      payload: { playerId: ana },
    })

    await expect(remove.execute({ userId: ana, playerId: bia })).rejects.toBeInstanceOf(
      NotFriendsError,
    )
    await send(ana, bia)
    await accept(bia, ana)
    await remove.execute({ userId: bia, playerId: ana })
    expect(db.friendships).toEqual([])
    expect(notifier.to(ana).at(-1)).toEqual({ type: 'friend.removed', payload: { playerId: bia } })
  })

  it('searches players by the start of the name, without the searcher', async () => {
    await player('Anabel')

    const found = await new SearchPlayersUseCase(users).execute({ userId: ana, query: ' ana ' })

    expect(found).toEqual([
      { id: expect.any(String) as string, displayName: 'Anabel', avatar: null },
    ])
  })
})
