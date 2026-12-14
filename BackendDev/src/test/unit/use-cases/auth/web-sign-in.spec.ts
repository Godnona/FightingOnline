import { createHash } from 'node:crypto'

import { UnsecuredJWT } from 'jose'
import { beforeEach, describe, expect, it } from 'vitest'

import type { AppleWebClient, CodeExchange } from '@/lib/oauth/apple-web-client'
import type { SocialTokenVerification } from '@/lib/oauth/social-token-verifier'
import {
  AppleWebSignIn,
  type WebSignInClient,
  type WebSignInProvider,
  type WebSignInResult,
  type WebSignInSetups,
} from '@/lib/oauth/web-sign-in'
import { SealedTokens } from '@/lib/sealed-token'
import {
  InvalidReturnUrlError,
  InvalidSignInCodeError,
  ProviderNotConfiguredError,
} from '@/use-cases/_errors/auth-errors'
import { CompleteWebSignInUseCase } from '@/use-cases/auth/web-sign-in/complete-web-sign-in'
import { ExchangeWebSignInCodeUseCase } from '@/use-cases/auth/web-sign-in/exchange-web-sign-in-code'
import { StartWebSignInUseCase } from '@/use-cases/auth/web-sign-in/start-web-sign-in'
import {
  parseAppleUser,
  parseReturnUrl,
  verifierMatches,
} from '@/use-cases/auth/web-sign-in/web-sign-in-shared'
import { type AuthTestContext, makeAuthTestContext } from '@/test/helpers/make-auth-test-context'

const VERIFIER = 'a'.repeat(43) + '-verifier.with~safe_chars'
const CHALLENGE = createHash('sha256').update(VERIFIER).digest('base64url')
const RETURN_URL = 'http://127.0.0.1:53682/callback'
const SECRET = 'unit-test-secret-that-is-at-least-32-chars'

const stateTokens = new SealedTokens(SECRET, 'web-sign-in-state')
const signInCodes = new SealedTokens(SECRET, 'web-sign-in-code')

describe('web sign-in rules', () => {
  it.each([
    ['http://127.0.0.1:53682/cb', true],
    ['http://[::1]:53682/cb', true],
    ['ripptopia://auth/callback', true],
    ['http://127.0.0.1/cb', false],
    ['http://localhost:53682/cb', false],
    ['https://evil.example.com/cb', false],
    ['http://127.0.0.1:53682/cb#fragment', false],
    ['http://user:pass@127.0.0.1:53682/cb', false],
    ['otherapp://auth/callback', false],
    ['not a url', false],
    [`http://127.0.0.1:53682/${'x'.repeat(520)}`, false],
  ])('return url %s allowed: %s', (url, allowed) => {
    expect(parseReturnUrl(url, ['ripptopia']) !== null).toBe(allowed)
  })

  it('reads the name apple posts on the first authorization', () => {
    expect(
      parseAppleUser(JSON.stringify({ name: { firstName: ' Ana ', lastName: 'Souza' } })),
    ).toEqual({ givenName: 'Ana', familyName: 'Souza' })
    expect(parseAppleUser(JSON.stringify({ email: 'a@b.com' }))).toBeUndefined()
    expect(parseAppleUser('not json')).toBeUndefined()
    expect(parseAppleUser(undefined)).toBeUndefined()
  })

  it('checks the pkce verifier against the challenge', () => {
    expect(verifierMatches(VERIFIER, CHALLENGE)).toBe(true)
    expect(verifierMatches(`${VERIFIER}x`, CHALLENGE)).toBe(false)
  })

  it('seals tokens per purpose and lets them expire', async () => {
    const token = await stateTokens.seal({ returnUrl: RETURN_URL }, 60)

    expect(await stateTokens.open(token)).toMatchObject({ returnUrl: RETURN_URL })
    expect(await signInCodes.open(token)).toBeNull()
    expect(await stateTokens.open(`${token.slice(0, -4)}AAAA`)).toBeNull()
    expect(await stateTokens.open(await stateTokens.seal({}, -1))).toBeNull()
  })
})

describe('AppleWebSignIn', () => {
  let exchange: CodeExchange
  let verification: SocialTokenVerification

  const client: AppleWebClient = {
    authorizeUrl: () => 'https://appleid.apple.com/auth/authorize',
    exchangeCode: async () => exchange,
  }
  const apple = new AppleWebSignIn(client, { verify: async () => verification })
  const idTokenWithNonce = (nonce: string) => new UnsecuredJWT({ nonce }).encode()

  beforeEach(() => {
    verification = { valid: true, profile: { providerUserId: 'apple-sub-1', email: null } }
  })

  it('trades the code and checks the nonce of the token', async () => {
    exchange = { ok: true, idToken: idTokenWithNonce('n1') }
    expect(await apple.finish('code', 'n1')).toMatchObject({
      ok: true,
      profile: { providerUserId: 'apple-sub-1' },
    })

    // a token from another sign-in
    expect(await apple.finish('code', 'n2')).toEqual({ ok: false, reason: 'invalid' })
  })

  it('passes on apple failures', async () => {
    exchange = { ok: false, reason: 'unavailable' }
    expect(await apple.finish('code', 'n1')).toEqual({ ok: false, reason: 'unavailable' })

    exchange = { ok: true, idToken: idTokenWithNonce('n1') }
    verification = { valid: false, reason: 'invalid' }
    expect(await apple.finish('code', 'n1')).toEqual({ ok: false, reason: 'invalid' })
  })
})

describe('web sign-in flow', () => {
  let ctx: AuthTestContext
  let results: Record<WebSignInProvider, WebSignInResult>
  let lastCode: string | undefined

  const fakeClient = (provider: WebSignInProvider): WebSignInClient => ({
    authorizeUrl: ({ state, nonce }) =>
      `https://${provider.toLowerCase()}.test/auth?state=${encodeURIComponent(state)}&nonce=${nonce}`,
    finish: async (code) => {
      lastCode = code
      return results[provider]
    },
  })

  const realSetups: WebSignInSetups = {
    GOOGLE: { mode: 'real', client: fakeClient('GOOGLE') },
    APPLE: { mode: 'real', client: fakeClient('APPLE') },
    FACEBOOK: { mode: 'real', client: fakeClient('FACEBOOK') },
  }
  const mockSetups: WebSignInSetups = {
    GOOGLE: { mode: 'mock' },
    FACEBOOK: { mode: 'mock' },
    APPLE: { mode: 'mock' },
  }

  const start = (
    provider: WebSignInProvider,
    setups: WebSignInSetups = realSetups,
    overrides: Record<string, string> = {},
  ) =>
    new StartWebSignInUseCase(setups, stateTokens, signInCodes, ['ripptopia']).execute({
      provider,
      returnUrl: RETURN_URL,
      codeChallenge: CHALLENGE,
      clientState: 'game-state',
      ...overrides,
    })

  const complete = new CompleteWebSignInUseCase(realSetups, stateTokens, signInCodes)

  /** the state the provider page would receive */
  const stateFor = async (provider: WebSignInProvider) =>
    new URL(await start(provider)).searchParams.get('state')!

  const urlOf = (result: Awaited<ReturnType<typeof complete.execute>>) =>
    new URL((result as { url: string }).url)

  const exchange = () => new ExchangeWebSignInCodeUseCase(signInCodes, ctx.socialLogin)

  beforeEach(() => {
    ctx = makeAuthTestContext()
    lastCode = undefined
    results = {
      GOOGLE: {
        ok: true,
        profile: { providerUserId: 'google-sub-1', email: 'player@gmail.com' },
      },
      APPLE: {
        ok: true,
        profile: {
          providerUserId: 'apple-sub-1',
          email: 'relay@privaterelay.appleid.com',
          isPrivateEmail: true,
        },
      },
      FACEBOOK: {
        ok: true,
        profile: { providerUserId: 'fb-user-1', email: 'player@example.com' },
      },
    }
  })

  it('signs in with apple and keeps the name it sends the first time', async () => {
    const result = await complete.execute({
      provider: 'APPLE',
      state: await stateFor('APPLE'),
      code: 'apple-code',
      user: JSON.stringify({ name: { firstName: 'Ana', lastName: 'Souza' } }),
    })

    expect(lastCode).toBe('apple-code')
    const back = urlOf(result)
    expect(`${back.origin}${back.pathname}`).toBe(RETURN_URL)
    expect(back.searchParams.get('state')).toBe('game-state')

    const { user, isNewUser } = await exchange().execute({
      provider: 'APPLE',
      code: back.searchParams.get('code')!,
      codeVerifier: VERIFIER,
    })
    expect(isNewUser).toBe(true)
    expect(ctx.db.identities[0]).toMatchObject({
      userId: user.id,
      provider: 'APPLE',
      providerUserId: 'apple-sub-1',
      isPrivateEmail: true,
      givenName: 'Ana',
      familyName: 'Souza',
    })
  })

  it('signs in with google', async () => {
    const result = await complete.execute({
      provider: 'GOOGLE',
      state: await stateFor('GOOGLE'),
      code: 'google-code',
    })

    expect(lastCode).toBe('google-code')
    const { isNewUser } = await exchange().execute({
      provider: 'GOOGLE',
      code: urlOf(result).searchParams.get('code')!,
      codeVerifier: VERIFIER,
    })
    expect(isNewUser).toBe(true)
    expect(ctx.db.identities[0]).toMatchObject({
      provider: 'GOOGLE',
      providerUserId: 'google-sub-1',
      email: 'player@gmail.com',
      givenName: null,
    })
  })

  it('signs in with facebook', async () => {
    const result = await complete.execute({
      provider: 'FACEBOOK',
      state: await stateFor('FACEBOOK'),
      code: 'facebook-code',
      // only apple's name is read
      user: JSON.stringify({ name: { firstName: 'Ana' } }),
    })

    const { isNewUser } = await exchange().execute({
      provider: 'FACEBOOK',
      code: urlOf(result).searchParams.get('code')!,
      codeVerifier: VERIFIER,
    })
    expect(isNewUser).toBe(true)
    expect(ctx.db.identities[0]).toMatchObject({
      provider: 'FACEBOOK',
      providerUserId: 'fb-user-1',
      email: 'player@example.com',
      givenName: null,
    })
  })

  it("reports cancelled sign-ins and provider failures with the provider's prefix", async () => {
    const errorOf = async (
      provider: WebSignInProvider,
      request: { code?: string; error?: string },
    ) =>
      urlOf(
        await complete.execute({ provider, state: await stateFor(provider), ...request }),
      ).searchParams.get('error')

    expect(await errorOf('APPLE', { error: 'user_cancelled_authorize' })).toBe('cancelled')
    expect(await errorOf('FACEBOOK', { error: 'access_denied' })).toBe('cancelled')
    expect(await errorOf('GOOGLE', { error: 'access_denied' })).toBe('cancelled')
    expect(await errorOf('FACEBOOK', { error: 'server_error' })).toBe('facebook_error')

    results.FACEBOOK = { ok: false, reason: 'unavailable' }
    expect(await errorOf('FACEBOOK', { code: 'c' })).toBe('facebook_unavailable')

    results.APPLE = { ok: false, reason: 'invalid' }
    expect(await errorOf('APPLE', { code: 'c' })).toBe('apple_error')
  })

  it('refuses a broken state or one made for another provider', async () => {
    expect(await complete.execute({ provider: 'APPLE', state: 'garbage', code: 'c' })).toEqual({
      kind: 'invalid-state',
    })
    expect(
      await complete.execute({ provider: 'FACEBOOK', state: await stateFor('APPLE'), code: 'c' }),
    ).toEqual({ kind: 'invalid-state' })
    expect(lastCode).toBeUndefined()
  })

  it('only trades a code for its own provider and with the right verifier', async () => {
    const code = new URL(await start('APPLE', mockSetups)).searchParams.get('code')!

    await expect(
      exchange().execute({ provider: 'FACEBOOK', code, codeVerifier: VERIFIER }),
    ).rejects.toBeInstanceOf(InvalidSignInCodeError)
    await expect(
      exchange().execute({ provider: 'APPLE', code, codeVerifier: `${VERIFIER}x` }),
    ).rejects.toBeInstanceOf(InvalidSignInCodeError)
    await expect(
      exchange().execute({ provider: 'APPLE', code: 'garbage', codeVerifier: VERIFIER }),
    ).rejects.toBeInstanceOf(InvalidSignInCodeError)
  })

  it('skips the provider in mock mode', async () => {
    const redirect = await start('FACEBOOK', mockSetups, {
      mockUser: 'tester',
      mockEmail: 'T@Example.com',
      mockGivenName: 'Ignored',
    })

    expect(redirect.startsWith(RETURN_URL)).toBe(true)
    await exchange().execute({
      provider: 'FACEBOOK',
      code: new URL(redirect).searchParams.get('code')!,
      codeVerifier: VERIFIER,
    })
    expect(ctx.db.identities[0]).toMatchObject({
      provider: 'FACEBOOK',
      providerUserId: 'mock:tester',
      email: 't@example.com',
      givenName: null,
    })
  })

  it('refuses bad return urls and a disabled provider', async () => {
    await expect(
      start('APPLE', realSetups, { returnUrl: 'https://evil.example.com' }),
    ).rejects.toBeInstanceOf(InvalidReturnUrlError)
    await expect(
      start('FACEBOOK', { ...realSetups, FACEBOOK: { mode: 'disabled' } }),
    ).rejects.toBeInstanceOf(ProviderNotConfiguredError)
  })
})
