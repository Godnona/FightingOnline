import { importPKCS8, SignJWT } from 'jose'

const APPLE = 'https://appleid.apple.com'

export type AppleWebConfig = {
  teamId: string
  servicesId: string
  keyId: string
  /** contents of the .p8 key */
  privateKey: string
  /** our https callback, exactly as registered on the services id */
  redirectUri: string
}

export type CodeExchange =
  { ok: true; idToken: string } | { ok: false; reason: 'invalid' | 'unavailable' }

export interface AppleWebClient {
  authorizeUrl(params: { state: string; nonce: string }): string
  exchangeCode(code: string): Promise<CodeExchange>
}

export class HttpAppleWebClient implements AppleWebClient {
  private readonly fetch: typeof fetch

  constructor(
    private readonly config: AppleWebConfig,
    options: { fetch?: typeof fetch } = {},
  ) {
    this.fetch = options.fetch ?? globalThis.fetch
  }

  authorizeUrl({ state, nonce }: { state: string; nonce: string }) {
    const params = new URLSearchParams({
      client_id: this.config.servicesId,
      redirect_uri: this.config.redirectUri,
      response_type: 'code',
      // apple requires form_post whenever a scope is asked. the name comes only on the first sign-in
      response_mode: 'form_post',
      scope: 'name email',
      state,
      nonce,
    })
    return `${APPLE}/auth/authorize?${params.toString()}`
  }

  async exchangeCode(code: string): Promise<CodeExchange> {
    let response: Response
    try {
      response = await this.fetch(`${APPLE}/auth/token`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: this.config.servicesId,
          client_secret: await this.clientSecret(),
          code,
          grant_type: 'authorization_code',
          redirect_uri: this.config.redirectUri,
        }),
        signal: AbortSignal.timeout(10_000),
      })
    } catch {
      return { ok: false, reason: 'unavailable' }
    }

    if (response.status >= 500) return { ok: false, reason: 'unavailable' }
    if (!response.ok) return { ok: false, reason: 'invalid' }

    const body = (await response.json().catch(() => null)) as { id_token?: unknown } | null
    return typeof body?.id_token === 'string'
      ? { ok: true, idToken: body.id_token }
      : { ok: false, reason: 'invalid' }
  }

  /** the "client secret" apple wants is a short jwt signed with the .p8 key */
  async clientSecret(now = Math.floor(Date.now() / 1000)): Promise<string> {
    const key = await importPKCS8(this.config.privateKey, 'ES256')
    return new SignJWT({})
      .setProtectedHeader({ alg: 'ES256', kid: this.config.keyId })
      .setIssuer(this.config.teamId)
      .setSubject(this.config.servicesId)
      .setAudience(APPLE)
      .setIssuedAt(now)
      .setExpirationTime(now + 5 * 60)
      .sign(key)
  }
}
