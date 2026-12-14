import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { buildApp } from '@/app'
import { prisma } from '@/lib/prisma'
import { PrismaRoomsRepository } from '@/repositories/prisma/prisma-rooms-repository'
import { connectionRegistry } from '@/services/websocket-service'
import { resetDatabase } from '@/test/helpers/reset-database'

describe('lobby', () => {
  const app = buildApp({ docs: false })
  const rooms = new PrismaRoomsRepository(prisma)
  let ipCounter = 0

  const register = async (displayName: string) => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email: `${displayName}@example.com`, password: 'a-good-password', displayName },
      remoteAddress: `10.7.0.${++ipCounter}`,
    })
    expect(response.statusCode).toBe(201)
    const body = response.json<{ user: { id: string }; session: { accessToken: string } }>()
    return { id: body.user.id, token: body.session.accessToken }
  }

  const roomOf = (hostId: string, code: string, visibility: 'PUBLIC' | 'PRIVATE') =>
    rooms.create({
      code,
      name: 'A room',
      hostId,
      mode: '1v1',
      mapId: 'map_arena',
      maxPlayers: 2,
      visibility,
      inviteId: null,
      members: [{ userId: hostId }],
    })

  beforeAll(async () => {
    await app.ready()
  })

  beforeEach(async () => {
    await resetDatabase(prisma)
  })

  afterAll(async () => {
    await app.close()
  })

  it('needs a signed-in player', async () => {
    expect((await app.inject({ method: 'GET', url: '/lobby' })).statusCode).toBe(401)
  })

  it('lists public rooms with a free seat and counts the players online', async () => {
    const ana = await register('Ana_Player')
    const bia = await register('Bia_Player')
    const caio = await register('Caio_Player')
    await roomOf(ana.id, 'PUB234', 'PUBLIC')
    await roomOf(bia.id, 'PRV234', 'PRIVATE')
    await roomOf(caio.id, 'FUL234', 'PUBLIC')
    const duda = await register('Duda_Player')
    await rooms.join('FUL234', duda.id)

    // two players connected, one of them on two devices
    const fake = (userId: string, n: number) => ({
      id: `${userId}-${n}`,
      userId,
      build: null,
      send: () => undefined,
      close: () => undefined,
    })
    const connections = [fake(ana.id, 1), fake(ana.id, 2), fake(bia.id, 1)]
    for (const connection of connections) connectionRegistry.add(connection)

    const response = await app.inject({
      method: 'GET',
      url: '/lobby',
      headers: { authorization: `Bearer ${bia.token}` },
    })
    for (const connection of connections) connectionRegistry.remove(connection)

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({
      onlinePlayers: 2,
      rooms: [
        {
          id: expect.any(String) as string,
          code: 'PUB234',
          mode: '1v1',
          mapId: 'map_arena',
          players: 1,
          maxPlayers: 2,
          host: { id: ana.id, displayName: 'Ana_Player', avatar: null },
        },
      ],
    })
  })
})
