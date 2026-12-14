import { UnsecuredJWT } from 'jose'
import { describe, expect, it } from 'vitest'

import { GoogleWebSignIn } from '@/lib/oauth/google-web-client'
import type { SocialTokenVerification } from '@/lib/oauth/social-token-verifier'

const config = {
  clientId: 'web-client.apps.googleusercontent.com',
  clientSecret: 'web-secret',
  redirectUri: 'https://api-staging.ripptopia.com/auth/google/callback',
}

const idToken = (nonce: string) => new UnsecuredJWT({ nonce }).encode()

describe('GoogleWebSignIn', () => {
  const make = (
    reply: { status: number; body?: unknown } | Error,
    verification: SocialTokenVerification = {
      valid: true,
      profile: { providerUserId: 'google-sub-1', email: 'player@gmail.com' },
    },
  ) => {
    const sent: { url: string; body: URLSearchParams }[] = []
    const verified: string[] = []
    const fakeFetch = (async (url: string, init: { body: URLSearchParams }) => {
      sent.push({ url, body: init.body })
      if (reply instanceof Error) throw reply
      return new Response(JSON.stringify(reply.body ?? {}), { status: reply.status })
    }) as unknown as typeof fetch
    const client = new GoogleWebSignIn(
      config,
      {
        verify: async (token) => {
          verified.push(token)
          return verification
        },
      },
      { fetch: fakeFetch },
    )
    return { client, sent, verified }
  }

  it("builds google's sign-in url", () => {
    const url = new URL(make({ status: 200 }).client.authorizeUrl({ state: 's', nonce: 'n' }))

    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: config.clientId,
      redirect_uri: config.redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state: 's',
      nonce: 'n',
      prompt: 'select_account',
    })
  })

  it('trades the code with the client secret and checks the id token and nonce', async () => {
    const token = idToken('n1')
    const { client, sent, verified } = make({ status: 200, body: { id_token: token } })

    expect(await client.finish('google-code', 'n1')).toEqual({
      ok: true,
      profile: { providerUserId: 'google-sub-1', email: 'player@gmail.com' },
    })
    expect(sent[0]?.url).toBe('https://oauth2.googleapis.com/token')
    expect(sent[0]?.body.get('client_secret')).toBe('web-secret')
    expect(sent[0]?.body.get('code')).toBe('google-code')
    expect(verified).toEqual([token])

    // a token from another sign-in
    expect(await client.finish('google-code', 'n2')).toEqual({ ok: false, reason: 'invalid' })
  })

  it.each([
    [{ status: 400, body: { error: 'invalid_grant' } }, 'invalid'],
    [{ status: 200, body: {} }, 'invalid'],
    [{ status: 503 }, 'unavailable'],
    [new TypeError('fetch failed'), 'unavailable'],
  ] as const)('reports failed exchanges (%#)', async (reply, reason) => {
    expect(await make(reply).client.finish('c', 'n')).toEqual({ ok: false, reason })
  })

  it('reports a token google itself refuses', async () => {
    const { client } = make(
      { status: 200, body: { id_token: idToken('n') } },
      { valid: false, reason: 'unavailable' },
    )

    expect(await client.finish('c', 'n')).toEqual({ ok: false, reason: 'unavailable' })
  })
})
