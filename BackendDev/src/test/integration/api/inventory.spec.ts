import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { buildApp } from '@/app'
import { prisma } from '@/lib/prisma'
import { resetDatabase } from '@/test/helpers/reset-database'

type Player = { id: string; token: string }

describe('inventory routes', () => {
  const app = buildApp({ docs: false })
  let ipCounter = 0

  const call = (method: 'GET' | 'PUT' | 'POST', url: string, token?: string, payload?: object) =>
    app.inject({
      method,
      url,
      payload,
      headers: token ? { authorization: `Bearer ${token}` } : {},
      remoteAddress: `10.8.0.${(ipCounter % 250) + 1}`,
    })

  const register = async (displayName: string): Promise<Player> => {
    ipCounter++
    const response = await call('POST', '/auth/register', undefined, {
      email: `${displayName}@example.com`,
      password: 'a-good-password',
      displayName,
    })
    expect(response.statusCode).toBe(201)
    const body = response.json<{ user: { id: string }; session: { accessToken: string } }>()
    return { id: body.user.id, token: body.session.accessToken }
  }

  let ana: Player

  beforeAll(async () => {
    await app.ready()
  })

  beforeEach(async () => {
    await resetDatabase(prisma)
    ana = await register('Ana_Player')
  })

  afterAll(async () => {
    await app.close()
  })

  it('returns the catalog the migration created', async () => {
    const response = await call('GET', '/catalog', ana.token)

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({
      characters: [
        { id: 'char_rx9', name: 'Rx9' },
        { id: 'char_xandros', name: 'Xandros' },
      ],
      serums: [
        { id: 'serum_blue', name: 'Blue Serum' },
        { id: 'serum_green', name: 'Green Serum' },
        { id: 'serum_pink', name: 'Pink Serum' },
        { id: 'serum_purple', name: 'Purple Serum' },
        { id: 'serum_red', name: 'Red Serum' },
      ],
    })
    expect((await call('GET', '/catalog')).statusCode).toBe(401)
  })

  it('syncs the inventory with the starter serums', async () => {
    const response = await call('GET', '/inventory', ana.token)

    expect(response.statusCode).toBe(200)
    const { items } = response.json<{ items: { type: string; id: string; source: string }[] }>()
    expect(items).toHaveLength(5)
    expect(items[0]).toMatchObject({ type: 'serum', quantity: 1, source: 'starter' })
    // reading again changes nothing
    expect((await call('GET', '/inventory', ana.token)).json()).toEqual({ items })
  })

  it('saves and gives the serum kits, refusing what the player cannot have', async () => {
    expect((await call('GET', '/kits', ana.token)).json()).toEqual({
      kits: [
        { kit: 1, serumIds: [] },
        { kit: 2, serumIds: [] },
      ],
      lastLoadout: null,
    })

    const put = (kit: string, serumIds: unknown[]) =>
      call('PUT', `/kits/${kit}`, ana.token, { serumIds })

    // partial kits and repeats are fine
    const saved = await put('2', ['serum_pink', 'serum_pink'])
    expect([saved.statusCode, saved.json()]).toEqual([
      200,
      { kit: { kit: 2, serumIds: ['serum_pink', 'serum_pink'] } },
    ])
    expect((await call('GET', '/kits', ana.token)).json()).toMatchObject({
      kits: [
        { kit: 1, serumIds: [] },
        { kit: 2, serumIds: ['serum_pink', 'serum_pink'] },
      ],
    })

    for (const [kit, serumIds] of [
      ['3', []],
      ['0', []],
      ['one', []],
      ['1', ['serum_pink', 'serum_pink', 'serum_pink', 'serum_pink']],
    ] as const) {
      expect((await put(kit, [...serumIds])).json()).toMatchObject({ code: 'VALIDATION_ERROR' })
    }
    const unknownSerum = await put('1', ['serum_pink', 'serum_gold'])
    expect([unknownSerum.statusCode, unknownSerum.json<{ code: string }>().code]).toEqual([
      400,
      'UNKNOWN_SERUM',
    ])
  })

  it('lets only admins grant serums, without duplicating', async () => {
    const bia = await register('Bia_Player')
    const grant = (token: string, serumIds: string[]) =>
      call('POST', `/admin/players/${bia.id}/inventory`, token, { serumIds })

    expect((await grant(ana.token, ['serum_red'])).statusCode).toBe(403)

    await prisma.user.update({ where: { id: ana.id }, data: { role: 'ADMIN' } })
    const first = await grant(ana.token, ['serum_red'])
    expect(first.statusCode).toBe(200)
    expect(first.json()).toMatchObject({
      granted: [{ type: 'serum', id: 'serum_red', source: 'admin' }],
      items: [{ id: 'serum_red' }],
    })

    const again = await grant(ana.token, ['serum_red'])
    expect(again.json()).toMatchObject({ granted: [], items: [{ id: 'serum_red' }] })

    const unknown = await grant(ana.token, ['serum_gold'])
    expect([unknown.statusCode, unknown.json<{ code: string }>().code]).toEqual([
      400,
      'UNKNOWN_SERUM',
    ])
  })
})
