import { createHash } from 'node:crypto'

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { buildApp } from '@/app'
import { prisma } from '@/lib/prisma'
import { resetDatabase } from '@/test/helpers/reset-database'

// the test env has no apple web settings and SOCIAL_AUTH_MOCK=true, so this runs the mock mode
const VERIFIER = 'pkce-verifier-generated-by-the-game-0123456789abcdef'
const CHALLENGE = createHash('sha256').update(VERIFIER).digest('base64url')
const RETURN_URL = 'http://127.0.0.1:53682/apple/callback'

describe('browser sign-in routes', () => {
  const app = buildApp({ docs: false })

  let ipCounter = 0
  let ip = ''

  const startUrl = (params: Record<string, string>) =>
    `/auth/apple/web?${new URLSearchParams({ returnUrl: RETURN_URL, codeChallenge: CHALLENGE, ...params }).toString()}`

  const start = (params: Record<string, string> = {}) =>
    app.inject({ method: 'GET', url: startUrl(params), remoteAddress: ip })

  const trade = (code: string, codeVerifier = VERIFIER) =>
    app.inject({
      method: 'POST',
      url: '/auth/apple/web/token',
      payload: { code, codeVerifier },
      remoteAddress: ip,
    })

  beforeAll(async () => {
    await app.ready()
  })

  beforeEach(async () => {
    ipCounter++
    ip = `10.4.${Math.floor(ipCounter / 250)}.${(ipCounter % 250) + 1}`
    await resetDatabase(prisma)
  })

  afterAll(async () => {
    await app.close()
  })

  it('runs the whole flow and signs the player in', async () => {
    const started = await start({ state: 'game-state', mockUser: 'web-tester' })

    expect(started.statusCode).toBe(302)
    const back = new URL(started.headers.location!)
    expect(`${back.origin}${back.pathname}`).toBe(RETURN_URL)
    expect(back.searchParams.get('state')).toBe('game-state')

    const first = await trade(back.searchParams.get('code')!)
    expect(first.statusCode).toBe(200)
    expect(first.json()).toMatchObject({ isNewUser: true, session: { tokenType: 'Bearer' } })

    const identity = await prisma.userIdentity.findFirstOrThrow()
    expect(identity).toMatchObject({ provider: 'APPLE', providerUserId: 'mock:web-tester' })
  })

  it('saves the name of the first web sign-in', async () => {
    const started = await start({
      mockUser: 'named-tester',
      mockEmail: 'xyz@privaterelay.appleid.com',
      mockGivenName: 'Ana',
      mockFamilyName: 'Souza',
    })

    const traded = await trade(new URL(started.headers.location!).searchParams.get('code')!)
    expect(traded.statusCode).toBe(200)

    const identity = await prisma.userIdentity.findFirstOrThrow()
    expect(identity).toMatchObject({
      givenName: 'Ana',
      familyName: 'Souza',
      isPrivateEmail: true,
    })
  })

  it('refuses the code without the right verifier', async () => {
    const code = new URL((await start()).headers.location!).searchParams.get('code')!

    const response = await trade(code, `${VERIFIER}-wrong`)

    expect(response.statusCode).toBe(401)
    expect(response.json()).toMatchObject({ code: 'INVALID_SIGN_IN_CODE' })
  })

  it('refuses return urls outside loopback and the app schemes', async () => {
    const response = await start({ returnUrl: 'https://evil.example.com/steal' })

    expect(response.statusCode).toBe(400)
    expect(response.json()).toMatchObject({ code: 'INVALID_RETURN_URL' })
  })

  it('shows a page when apple posts back an unknown sign-in', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/apple/callback',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      payload: 'state=garbage&code=abc&user=%7B%7D',
      remoteAddress: ip,
    })

    expect(response.statusCode).toBe(400)
    expect(response.headers['content-type']).toContain('text/html')
    expect(response.body).toContain('Sign-in expired')
  })

  it('keeps form bodies away from the other routes', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      payload: 'email=a%40b.com&password=x',
      remoteAddress: ip,
    })

    expect(response.statusCode).toBe(415)
  })

  describe('google (pc)', () => {
    it('runs the whole flow and signs the player in', async () => {
      const started = await app.inject({
        method: 'GET',
        url: `/auth/google/web?${new URLSearchParams({ returnUrl: RETURN_URL, codeChallenge: CHALLENGE, mockUser: 'pc-google', mockEmail: 'pc@gmail.com' }).toString()}`,
        remoteAddress: ip,
      })
      expect(started.statusCode).toBe(302)

      const traded = await app.inject({
        method: 'POST',
        url: '/auth/google/web/token',
        payload: {
          code: new URL(started.headers.location!).searchParams.get('code'),
          codeVerifier: VERIFIER,
        },
        remoteAddress: ip,
      })
      expect(traded.statusCode).toBe(200)

      const identity = await prisma.userIdentity.findFirstOrThrow()
      expect(identity).toMatchObject({ provider: 'GOOGLE', providerUserId: 'mock:pc-google' })
    })

    it('shows a page when google sends back an unknown sign-in', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/auth/google/callback?state=garbage&code=abc',
        remoteAddress: ip,
      })

      expect(response.statusCode).toBe(400)
      expect(response.body).toContain('Sign-in expired')
    })
  })

  describe('facebook (pc)', () => {
    const facebookStart = (params: Record<string, string> = {}) =>
      app.inject({
        method: 'GET',
        url: `/auth/facebook/web?${new URLSearchParams({ returnUrl: RETURN_URL, codeChallenge: CHALLENGE, ...params }).toString()}`,
        remoteAddress: ip,
      })

    const facebookTrade = (code: string) =>
      app.inject({
        method: 'POST',
        url: '/auth/facebook/web/token',
        payload: { code, codeVerifier: VERIFIER },
        remoteAddress: ip,
      })

    const codeOf = (response: { headers: Record<string, unknown> }) =>
      new URL(response.headers.location as string).searchParams.get('code')!

    it('runs the whole flow and signs the player in', async () => {
      const started = await facebookStart({ mockUser: 'pc-player', mockEmail: 'pc@example.com' })
      expect(started.statusCode).toBe(302)

      const traded = await facebookTrade(codeOf(started))
      expect(traded.statusCode).toBe(200)
      expect(traded.json()).toMatchObject({ isNewUser: true })

      const identity = await prisma.userIdentity.findFirstOrThrow()
      expect(identity).toMatchObject({
        provider: 'FACEBOOK',
        providerUserId: 'mock:pc-player',
        email: 'pc@example.com',
      })
    })

    it('refuses a code made for apple', async () => {
      const response = await facebookTrade(codeOf(await start()))

      expect(response.statusCode).toBe(401)
      expect(response.json()).toMatchObject({ code: 'INVALID_SIGN_IN_CODE' })
    })

    it('shows a page when facebook sends back an unknown sign-in', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/auth/facebook/callback?state=garbage&code=abc',
        remoteAddress: ip,
      })

      expect(response.statusCode).toBe(400)
      expect(response.body).toContain('Sign-in expired')
    })
  })
})
