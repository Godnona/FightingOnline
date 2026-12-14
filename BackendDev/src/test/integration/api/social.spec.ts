import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { buildApp } from '@/app'
import { prisma } from '@/lib/prisma'
import { resetDatabase } from '@/test/helpers/reset-database'

type Player = { id: string; token: string }

describe('social routes', () => {
  const app = buildApp({ docs: false })

  let ipCounter = 0
  let ip = ''

  const call = (
    method: 'GET' | 'POST' | 'DELETE',
    url: string,
    token: string | undefined,
    payload?: object,
  ) =>
    app.inject({
      method,
      url,
      payload,
      headers: token ? { authorization: `Bearer ${token}` } : {},
      remoteAddress: ip,
    })

  const register = async (displayName: string): Promise<Player> => {
    const response = await call('POST', '/auth/register', undefined, {
      email: `${displayName.toLowerCase()}@example.com`,
      password: 'a-good-password',
      displayName,
    })
    expect(response.statusCode).toBe(201)
    const body = response.json<{ user: { id: string }; session: { accessToken: string } }>()
    return { id: body.user.id, token: body.session.accessToken }
  }

  let ana: Player
  let bia: Player

  beforeAll(async () => {
    await app.ready()
  })

  beforeEach(async () => {
    ipCounter++
    ip = `10.5.${Math.floor(ipCounter / 250)}.${(ipCounter % 250) + 1}`
    await resetDatabase(prisma)
    ana = await register('Ana_Player')
    bia = await register('Bia_Player')
  })

  afterAll(async () => {
    await app.close()
  })

  it('finds players by name', async () => {
    const response = await call('GET', '/players/search?q=bia', ana.token)

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({
      players: [{ id: bia.id, displayName: 'Bia_Player', avatar: null }],
    })
    expect((await call('GET', '/players/search?q=no%20spaces', ana.token)).statusCode).toBe(400)
  })

  it('runs a friend request from sending to removing', async () => {
    const sent = await call('POST', '/friends/requests', ana.token, { playerId: bia.id })
    expect(sent.statusCode).toBe(200)
    expect(sent.json()).toMatchObject({ status: 'requested', player: { id: bia.id } })

    const requests = await call('GET', '/friends/requests', bia.token)
    expect(requests.json()).toMatchObject({
      incoming: [{ player: { id: ana.id, displayName: 'Ana_Player' } }],
      outgoing: [],
    })

    const accepted = await call('POST', `/friends/requests/${ana.id}/accept`, bia.token)
    expect(accepted.statusCode).toBe(200)
    expect(accepted.json()).toMatchObject({
      friend: { id: ana.id, since: expect.any(String) as string, status: 'offline' },
    })

    const list = await call('GET', '/friends', ana.token)
    expect(list.json()).toMatchObject({
      friends: [{ id: bia.id, displayName: 'Bia_Player', status: 'offline' }],
    })

    expect((await call('DELETE', `/friends/${ana.id}`, bia.token)).statusCode).toBe(204)
    expect((await call('GET', '/friends', ana.token)).json()).toEqual({ friends: [] })
  })

  it('accepts on the spot when the other player had already asked', async () => {
    await call('POST', '/friends/requests', bia.token, { playerId: ana.id })

    const response = await call('POST', '/friends/requests', ana.token, { playerId: bia.id })

    expect(response.json()).toMatchObject({ status: 'accepted' })
    expect(await prisma.friendship.count()).toBe(1)
    expect(await prisma.friendRequest.count()).toBe(0)
  })

  it('maps the refusals to error codes', async () => {
    const expectError = async (
      response: Awaited<ReturnType<typeof call>>,
      status: number,
      code: string,
    ) => {
      expect(response.statusCode).toBe(status)
      expect(response.json()).toMatchObject({ code })
    }

    await expectError(
      await call('POST', '/friends/requests', ana.token, { playerId: ana.id }),
      400,
      'CANNOT_FRIEND_YOURSELF',
    )
    await expectError(
      await call('POST', '/friends/requests', ana.token, {
        playerId: '00000000-0000-7000-8000-000000000000',
      }),
      404,
      'PLAYER_NOT_FOUND',
    )
    await call('POST', '/friends/requests', ana.token, { playerId: bia.id })
    await expectError(
      await call('POST', '/friends/requests', ana.token, { playerId: bia.id }),
      409,
      'FRIEND_REQUEST_ALREADY_SENT',
    )
    await expectError(
      await call('POST', `/friends/requests/${bia.id}/decline`, ana.token),
      404,
      'FRIEND_REQUEST_NOT_FOUND',
    )
    expect((await call('DELETE', `/friends/requests/${bia.id}`, ana.token)).statusCode).toBe(204)
    await expectError(await call('DELETE', `/friends/${bia.id}`, ana.token), 404, 'NOT_FRIENDS')
  })

  it('requires a signed-in player', async () => {
    expect((await call('GET', '/friends', undefined)).statusCode).toBe(401)
    expect((await call('GET', '/players/search?q=ana', undefined)).statusCode).toBe(401)
  })
})
