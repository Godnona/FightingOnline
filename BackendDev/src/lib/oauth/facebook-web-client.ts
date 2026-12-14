import type { SocialTokenVerifier } from './social-token-verifier'
import type { WebSignInClient, WebSignInResult } from './web-sign-in'

export type FacebookWebConfig = {
  appId: string
  appSecret: string
  apiVersion: string
  /** our https callback, exactly as listed in "Valid OAuth Redirect URIs" */
  redirectUri: string
}

/**
 * Facebook login in the browser, for pc where the unity sdk doesn't run. The code is traded on
 * the server because that needs the app secret, which must never ship inside the game.
 */
export class FacebookWebSignIn implements WebSignInClient {
  private readonly fetch: typeof fetch

  constructor(
    private readonly config: FacebookWebConfig,
    /** checks the access token we get (debug_token + /me) */
    private readonly verifier: SocialTokenVerifier,
    options: { fetch?: typeof fetch } = {},
  ) {
    this.fetch = options.fetch ?? globalThis.fetch
  }

  authorizeUrl({ state }: { state: string; nonce: string }) {
    const params = new URLSearchParams({
      client_id: this.config.appId,
      redirect_uri: this.config.redirectUri,
      response_type: 'code',
      scope: 'public_profile,email',
      state,
    })
    return `https://www.facebook.com/${this.config.apiVersion}/dialog/oauth?${params.toString()}`
  }

  async finish(code: string): Promise<WebSignInResult> {
    const params = new URLSearchParams({
      client_id: this.config.appId,
      client_secret: this.config.appSecret,
      redirect_uri: this.config.redirectUri,
      code,
    })

    let response: Response
    try {
      response = await this.fetch(
        `https://graph.facebook.com/${this.config.apiVersion}/oauth/access_token?${params.toString()}`,
        { signal: AbortSignal.timeout(10_000) },
      )
    } catch {
      return { ok: false, reason: 'unavailable' }
    }

    if (response.status >= 500) return { ok: false, reason: 'unavailable' }
    if (!response.ok) return { ok: false, reason: 'invalid' }

    const body = (await response.json().catch(() => null)) as { access_token?: unknown } | null
    if (typeof body?.access_token !== 'string') return { ok: false, reason: 'invalid' }

    const verification = await this.verifier.verify(body.access_token)
    return verification.valid
      ? { ok: true, profile: verification.profile }
      : { ok: false, reason: verification.reason }
  }
}
