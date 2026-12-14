import { exportPKCS8, generateKeyPair, jwtVerify } from 'jose'
import { beforeAll, describe, expect, it } from 'vitest'

import { type AppleWebConfig, HttpAppleWebClient } from '@/lib/oauth/apple-web-client'

type KeyPair = Awaited<ReturnType<typeof generateKeyPair>>

describe('HttpAppleWebClient', () => {
  let keys: KeyPair
  let config: AppleWebConfig

  beforeAll(async () => {
    keys = await generateKeyPair('ES256', { extractable: true })
    config = {
      teamId: 'TEAM123456',
      servicesId: 'com.ripptopia.game.signin',
      keyId: 'KEY1234567',
      privateKey: await exportPKCS8(keys.privateKey),
      redirectUri: 'https://api-staging.ripptopia.com/auth/apple/callback',
    }
  })

  const clientWith = (reply: { status: number; body?: unknown } | Error) => {
    const sent: { url: string; body: URLSearchParams }[] = []
    const fakeFetch = (async (url: string, init: { body: URLSearchParams }) => {
      sent.push({ url, body: init.body })
      if (reply instanceof Error) throw reply
      return new Response(JSON.stringify(reply.body ?? {}), { status: reply.status })
    }) as unknown as typeof fetch
    return { client: new HttpAppleWebClient(config, { fetch: fakeFetch }), sent }
  }

  it('builds the authorize url apple expects', () => {
    const url = new URL(clientWith({ status: 200 }).client.authorizeUrl({ state: 's', nonce: 'n' }))

    expect(url.origin + url.pathname).toBe('https://appleid.apple.com/auth/authorize')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: config.servicesId,
      redirect_uri: config.redirectUri,
      response_type: 'code',
      response_mode: 'form_post',
      scope: 'name email',
      state: 's',
      nonce: 'n',
    })
  })

  it('signs the client secret with the .p8 key (ES256)', async () => {
    const secret = await clientWith({ status: 200 }).client.clientSecret()

    const { payload, protectedHeader } = await jwtVerify(secret, keys.publicKey, {
      algorithms: ['ES256'],
      issuer: config.teamId,
      audience: 'https://appleid.apple.com',
      subject: config.servicesId,
    })
    expect(protectedHeader.kid).toBe(config.keyId)
    expect(payload.exp! - payload.iat!).toBeLessThanOrEqual(300)
  })

  it('trades the code for the id token', async () => {
    const { client, sent } = clientWith({ status: 200, body: { id_token: 'the-id-token' } })

    expect(await client.exchangeCode('apple-code')).toEqual({ ok: true, idToken: 'the-id-token' })
    expect(sent[0]?.url).toBe('https://appleid.apple.com/auth/token')
    expect(sent[0]?.body.get('code')).toBe('apple-code')
    expect(sent[0]?.body.get('grant_type')).toBe('authorization_code')
    expect(sent[0]?.body.get('redirect_uri')).toBe(config.redirectUri)
  })

  it.each([
    [{ status: 400, body: { error: 'invalid_grant' } }, 'invalid'],
    [{ status: 200, body: {} }, 'invalid'],
    [{ status: 503 }, 'unavailable'],
    [new TypeError('fetch failed'), 'unavailable'],
  ] as const)('reports failed exchanges (%#)', async (reply, reason) => {
    expect(await clientWith(reply).client.exchangeCode('c')).toEqual({ ok: false, reason })
  })
})
