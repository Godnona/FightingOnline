import { decodeJwt } from 'jose'

import type { SocialTokenVerifier } from './social-token-verifier'
import type { WebSignInClient, WebSignInResult } from './web-sign-in'

export type GoogleWebConfig = {
  /** the web oauth client (its secret never ships inside the game) */
  clientId: string
  clientSecret: string
  /** our https callback, exactly as listed in "Authorized redirect URIs" */
  redirectUri: string
}

/** google sign-in in the browser, for pc where the game has no google sdk */
export class GoogleWebSignIn implements WebSignInClient {
  private readonly fetch: typeof fetch

  constructor(
    private readonly config: GoogleWebConfig,
    /** checks the id token (audience: the web client id) */
    private readonly verifier: SocialTokenVerifier,
    options: { fetch?: typeof fetch } = {},
  ) {
    this.fetch = options.fetch ?? globalThis.fetch
  }

  authorizeUrl({ state, nonce }: { state: string; nonce: string }) {
    const params = new URLSearchParams({
      client_id: this.config.clientId,
      redirect_uri: this.config.redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      nonce,
      // lets the player pick the account instead of silently reusing the last one
      prompt: 'select_account',
    })
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`
  }

  async finish(code: string, nonce: string): Promise<WebSignInResult> {
    let response: Response
    try {
      response = await this.fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: this.config.clientId,
          client_secret: this.config.clientSecret,
          redirect_uri: this.config.redirectUri,
          grant_type: 'authorization_code',
          code,
        }),
        signal: AbortSignal.timeout(10_000),
      })
    } catch {
      return { ok: false, reason: 'unavailable' }
    }

    if (response.status >= 500) return { ok: false, reason: 'unavailable' }
    if (!response.ok) return { ok: false, reason: 'invalid' }

    const body = (await response.json().catch(() => null)) as { id_token?: unknown } | null
    if (typeof body?.id_token !== 'string') return { ok: false, reason: 'invalid' }

    const verification = await this.verifier.verify(body.id_token)
    if (!verification.valid) return { ok: false, reason: verification.reason }

    // the token must answer this exact sign-in, not an older one
    if (decodeJwt(body.id_token).nonce !== nonce) return { ok: false, reason: 'invalid' }

    return { ok: true, profile: verification.profile }
  }
}
