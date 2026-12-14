import { createHash, timingSafeEqual } from 'node:crypto'

import type { ProviderName } from '@/lib/oauth/social-token-verifier'
import { WEB_SIGN_IN_PROVIDERS, type WebSignInProvider } from '@/lib/oauth/web-sign-in'

export const STATE_TTL_SECONDS = 10 * 60
export const SIGN_IN_CODE_TTL_SECONDS = 2 * 60

// rfc 7636: the challenge is base64url(sha256(verifier)), the verifier 43 to 128 safe characters
export const CODE_CHALLENGE_PATTERN = /^[A-Za-z0-9_-]{43}$/
export const CODE_VERIFIER_PATTERN = /^[A-Za-z0-9._~-]{43,128}$/

const LOOPBACK_HOSTS = new Set(['127.0.0.1', '[::1]'])

/**
 * Where the game gets the player back: a loopback port on pc (rfc 8252) or an app scheme on
 * android. Anything else is refused, so the server can't be used as an open redirect.
 */
export function parseReturnUrl(value: string, allowedSchemes: readonly string[]): URL | null {
  if (value.length > 512) return null

  let url: URL
  try {
    url = new URL(value)
  } catch {
    return null
  }

  if (url.username || url.password || url.hash) return null
  if (url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname) && url.port) return url
  if (allowedSchemes.some((scheme) => url.protocol === `${scheme}:`)) return url
  return null
}

export function withParams(returnUrl: string, params: Record<string, string | undefined>): string {
  const url = new URL(returnUrl)
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) url.searchParams.set(key, value)
  }
  return url.toString()
}

const NAME_MAX_LENGTH = 100

const namePart = (value: unknown) =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, NAME_MAX_LENGTH) : null

/**
 * On the first authorization apple posts `user` as json: {"name":{"firstName","lastName"},"email"}.
 * Later sign-ins don't send it. Anything unexpected gives no name.
 */
export function parseAppleUser(raw: string | undefined): ProviderName | undefined {
  if (!raw) return undefined
  try {
    const name = (JSON.parse(raw) as { name?: Record<string, unknown> } | null)?.name
    const givenName = namePart(name?.firstName)
    const familyName = namePart(name?.lastName)
    return givenName || familyName ? { givenName, familyName } : undefined
  } catch {
    return undefined
  }
}

const text = (value: unknown) => (typeof value === 'string' ? value : null)

const isWebProvider = (value: unknown): value is WebSignInProvider =>
  WEB_SIGN_IN_PROVIDERS.includes(value as WebSignInProvider)

/** what travels through the provider's page (sealed): where to go back and what to check */
export type SignInState = {
  provider: WebSignInProvider
  returnUrl: string
  codeChallenge: string
  clientState?: string
  nonce: string
}

export function readSignInState(payload: Record<string, unknown> | null): SignInState | null {
  if (!payload) return null
  const { provider, returnUrl, codeChallenge, clientState, nonce } = payload
  if (!isWebProvider(provider) || typeof returnUrl !== 'string') return null
  if (typeof codeChallenge !== 'string' || typeof nonce !== 'string') return null
  return { provider, returnUrl, codeChallenge, nonce, clientState: text(clientState) ?? undefined }
}

/** what the short code handed to the game carries (sealed, so the game can't read or change it) */
export type SignInCode = {
  provider: WebSignInProvider
  sub: string
  email: string | null
  isPrivateEmail: boolean
  givenName: string | null
  familyName: string | null
  codeChallenge: string
}

export function readSignInCode(payload: Record<string, unknown> | null): SignInCode | null {
  if (!payload) return null
  const { provider, sub, email, isPrivateEmail, givenName, familyName, codeChallenge } = payload
  if (!isWebProvider(provider)) return null
  if (typeof sub !== 'string' || typeof codeChallenge !== 'string') return null
  return {
    provider,
    sub,
    codeChallenge,
    email: text(email),
    isPrivateEmail: isPrivateEmail === true,
    givenName: text(givenName),
    familyName: text(familyName),
  }
}

export const providerNames: Record<WebSignInProvider, string> = {
  GOOGLE: 'Google',
  FACEBOOK: 'Facebook',
  APPLE: 'Apple',
}

export function verifierMatches(codeVerifier: string, codeChallenge: string): boolean {
  const computed = Buffer.from(createHash('sha256').update(codeVerifier).digest('base64url'))
  const expected = Buffer.from(codeChallenge)
  return computed.length === expected.length && timingSafeEqual(computed, expected)
}
