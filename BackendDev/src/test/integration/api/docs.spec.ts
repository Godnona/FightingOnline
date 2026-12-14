import { afterEach, describe, expect, it } from 'vitest'

import { type App, buildApp } from '@/app'

const basic = (user: string, password: string) =>
  `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}`

describe('api docs', () => {
  let app: App | undefined

  afterEach(async () => {
    await app?.close()
    app = undefined
  })

  it('serves the openapi document with every route', async () => {
    app = buildApp({ docs: {} })

    const response = await app.inject({ method: 'GET', url: '/docs/json' })

    expect(response.statusCode).toBe(200)
    const document = response.json<{ openapi: string; paths: Record<string, unknown> }>()
    expect(document.openapi).toBe('3.1.0')
    expect(Object.keys(document.paths)).toEqual(
      expect.arrayContaining([
        '/auth/login',
        '/auth/google',
        '/profile',
        '/admin/users/{userId}/role',
      ]),
    )
  })

  it('documents the error codes of each route', async () => {
    app = buildApp({ docs: {} })
    await app.ready()

    const login = (app.swagger() as { paths: Record<string, { post: { responses: object } }> })
      .paths['/auth/login']!.post.responses

    expect(login).toMatchObject({
      401: { description: '`INVALID_CREDENTIALS`' },
      429: { description: '`RATE_LIMITED`' },
    })
  })

  it('asks for the docs credentials when they are set', async () => {
    app = buildApp({ docs: { auth: { username: 'unity', password: 's3cret:with-colon' } } })

    const without = await app.inject({ method: 'GET', url: '/docs/json' })
    expect(without.statusCode).toBe(401)
    expect(without.headers['www-authenticate']).toContain('Basic')

    const wrong = await app.inject({
      method: 'GET',
      url: '/docs/json',
      headers: { authorization: basic('unity', 'nope') },
    })
    expect(wrong.statusCode).toBe(401)

    const right = await app.inject({
      method: 'GET',
      url: '/docs/json',
      headers: { authorization: basic('unity', 's3cret:with-colon') },
    })
    expect(right.statusCode).toBe(200)

    // the credentials only guard the docs, the api stays as it was
    expect((await app.inject({ method: 'GET', url: '/health' })).statusCode).toBe(200)
  })

  it('can be switched off', async () => {
    app = buildApp({ docs: false })

    const response = await app.inject({ method: 'GET', url: '/docs/json' })

    expect(response.statusCode).toBe(404)
  })
})
