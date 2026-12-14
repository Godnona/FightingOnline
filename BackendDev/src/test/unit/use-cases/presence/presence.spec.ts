import { beforeEach, describe, expect, it } from 'vitest'

import {
  InMemoryConnectionRegistry,
  type RealtimeConnection,
} from '@/services/realtime/connection-registry'
import { PresenceTracker } from '@/services/realtime/presence'
import { GetFriendsPresenceUseCase } from '@/use-cases/presence/get-friends-presence'
import { PublishPresenceUseCase } from '@/use-cases/presence/publish-presence'
import { makeCreateUserData } from '@/test/helpers/factories/make-repository-data'
import { FakeNotifier } from '@/test/helpers/fakes/fake-realtime'
import { InMemoryDatabase } from '@/test/helpers/in-memory/in-memory-database'
import { InMemoryFriendsRepository } from '@/test/helpers/in-memory/in-memory-friends-repository'
import { InMemoryUsersRepository } from '@/test/helpers/in-memory/in-memory-users-repository'

const connectionOf = (userId: string): RealtimeConnection => ({
  id: `${userId}-${Math.random()}`,
  userId,
  build: null,
  send: () => undefined,
  close: () => undefined,
})

describe('PresenceTracker', () => {
  it('is offline without a connection, online with one, in_match when a match says so', async () => {
    const registry = new InMemoryConnectionRegistry()
    const presence = new PresenceTracker(registry)
    const connection = connectionOf('ana')

    expect(await presence.statusOf('ana')).toBe('offline')
    registry.add(connection)
    expect(await presence.statusOf('ana')).toBe('online')

    expect(presence.setInMatch('ana', true)).toBe(true)
    expect(presence.setInMatch('ana', true)).toBe(false)
    expect(await presence.statusesOf(['ana', 'bia'])).toEqual(
      new Map([
        ['ana', 'in_match'],
        ['bia', 'offline'],
      ]),
    )

    // a dropped connection mid match shows offline, and in_match again on reconnect
    registry.remove(connection)
    expect(await presence.statusOf('ana')).toBe('offline')
    registry.add(connectionOf('ana'))
    expect(await presence.statusOf('ana')).toBe('in_match')

    expect(presence.setInMatch('ana', false)).toBe(true)
    expect(await presence.statusOf('ana')).toBe('online')
  })
})

describe('presence use cases', () => {
  let friends: InMemoryFriendsRepository
  let registry: InMemoryConnectionRegistry
  let presence: PresenceTracker
  let notifier: FakeNotifier
  let ana: string
  let bia: string
  let caio: string

  beforeEach(async () => {
    const db = new InMemoryDatabase()
    const users = new InMemoryUsersRepository(db)
    friends = new InMemoryFriendsRepository(db)
    registry = new InMemoryConnectionRegistry()
    presence = new PresenceTracker(registry)
    notifier = new FakeNotifier()
    ana = (await users.create(makeCreateUserData({ displayName: 'Ana_Player' }))).id
    bia = (await users.create(makeCreateUserData({ displayName: 'Bia_Player' }))).id
    caio = (await users.create(makeCreateUserData({ displayName: 'Caio_Player' }))).id
    await friends.sendRequest(ana, bia, 200)
    await friends.acceptRequest(bia, ana, 200)
  })

  it('tells only the friends when a player comes online or goes offline', async () => {
    const publish = new PublishPresenceUseCase(friends, presence, notifier)
    const connection = connectionOf(ana)

    registry.add(connection)
    await publish.execute({ userId: ana })
    registry.remove(connection)
    await publish.execute({ userId: ana })

    expect(notifier.sent).toEqual([
      {
        userId: bia,
        message: { type: 'presence.update', payload: { playerId: ana, status: 'online' } },
      },
      {
        userId: bia,
        message: { type: 'presence.update', payload: { playerId: ana, status: 'offline' } },
      },
    ])

    // no friends, nothing to send
    await publish.execute({ userId: caio })
    expect(notifier.sent).toHaveLength(2)
  })

  it('lists the status of every friend', async () => {
    registry.add(connectionOf(bia))

    expect(await new GetFriendsPresenceUseCase(friends, presence).execute({ userId: ana })).toEqual(
      [{ playerId: bia, status: 'online' }],
    )
    expect(
      await new GetFriendsPresenceUseCase(friends, presence).execute({ userId: caio }),
    ).toEqual([])
  })
})
