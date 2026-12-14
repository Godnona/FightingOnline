import { describe, expect, it } from 'vitest'

import { FacebookWebSignIn } from '@/lib/oauth/facebook-web-client'
import type { SocialTokenVerification } from '@/lib/oauth/social-token-verifier'

const config = {
  appId: 'app-1',
  appSecret: 'secret',
  apiVersion: 'v24.0',
  redirectUri: 'https://api-staging.ripptopia.com/auth/facebook/callback',
}

describe('FacebookWebSignIn', () => {
  const make = (
    reply: { status: number; body?: unknown } | Error,
    verification: SocialTokenVerification = {
      valid: true,
      profile: { providerUserId: '42', email: 'fb@example.com' },
    },
  ) => {
    const calls: string[] = []
    const verified: string[] = []
    const fakeFetch = (async (url: string) => {
      calls.push(url)
      if (reply instanceof Error) throw reply
      return new Response(JSON.stringify(reply.body ?? {}), { status: reply.status })
    }) as unknown as typeof fetch
    const client = new FacebookWebSignIn(
      config,
      {
        verify: async (token) => {
          verified.push(token)
          return verification
        },
      },
      { fetch: fakeFetch },
    )
    return { client, calls, verified }
  }

  it('builds the facebook login dialog url', () => {
    const url = new URL(make({ status: 200 }).client.authorizeUrl({ state: 's', nonce: 'n' }))

    expect(url.origin + url.pathname).toBe('https://www.facebook.com/v24.0/dialog/oauth')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: 'app-1',
      redirect_uri: config.redirectUri,
      response_type: 'code',
      scope: 'public_profile,email',
      state: 's',
    })
  })

  it('trades the code on the server and checks the access token', async () => {
    const { client, calls, verified } = make({ status: 200, body: { access_token: 'user-token' } })

    expect(await client.finish('fb-code')).toEqual({
      ok: true,
      profile: { providerUserId: '42', email: 'fb@example.com' },
    })
    const exchange = new URL(calls[0]!)
    expect(exchange.origin + exchange.pathname).toBe(
      'https://graph.facebook.com/v24.0/oauth/access_token',
    )
    expect(exchange.searchParams.get('client_secret')).toBe('secret')
    expect(exchange.searchParams.get('code')).toBe('fb-code')
    expect(exchange.searchParams.get('redirect_uri')).toBe(config.redirectUri)
    expect(verified).toEqual(['user-token'])
  })

  it.each([
    [{ status: 400, body: { error: { message: 'bad code' } } }, 'invalid'],
    [{ status: 200, body: {} }, 'invalid'],
    [{ status: 502 }, 'unavailable'],
    [new TypeError('fetch failed'), 'unavailable'],
  ] as const)('reports failed exchanges (%#)', async (reply, reason) => {
    expect(await make(reply).client.finish('c')).toEqual({ ok: false, reason })
  })

  it('reports a token that facebook refuses', async () => {
    const { client } = make(
      { status: 200, body: { access_token: 'user-token' } },
      { valid: false, reason: 'invalid' },
    )

    expect(await client.finish('c')).toEqual({ ok: false, reason: 'invalid' })
  })
})
