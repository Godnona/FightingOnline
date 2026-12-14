import { decodeJwt } from 'jose'

import type { AppleWebClient } from './apple-web-client'
import type { SocialProfile, SocialTokenVerifier } from './social-token-verifier'

/** providers whose sign-in runs in the browser through the api (no sdk on that platform) */
export type WebSignInProvider = 'GOOGLE' | 'FACEBOOK' | 'APPLE'

export const WEB_SIGN_IN_PROVIDERS: readonly WebSignInProvider[] = ['GOOGLE', 'FACEBOOK', 'APPLE']

export type WebSignInResult =
  { ok: true; profile: SocialProfile } | { ok: false; reason: 'invalid' | 'unavailable' }

export interface WebSignInClient {
  /** the provider's sign-in page */
  authorizeUrl(params: { state: string; nonce: string }): string
  /** trades the code the provider sent back for a checked profile */
  finish(code: string, nonce: string): Promise<WebSignInResult>
}

export type WebSignInSetup =
  { mode: 'real'; client: WebSignInClient } | { mode: 'mock' } | { mode: 'disabled' }

export type WebSignInSetups = Record<WebSignInProvider, WebSignInSetup>

export class AppleWebSignIn implements WebSignInClient {
  constructor(
    private readonly client: AppleWebClient,
    /** audience: the services id */
    private readonly verifier: SocialTokenVerifier,
  ) {}

  authorizeUrl(params: { state: string; nonce: string }) {
    return this.client.authorizeUrl(params)
  }

  async finish(code: string, nonce: string): Promise<WebSignInResult> {
    const exchange = await this.client.exchangeCode(code)
    if (!exchange.ok) return exchange

    const verification = await this.verifier.verify(exchange.idToken)
    if (!verification.valid) return { ok: false, reason: verification.reason }

    // the token must answer this exact sign-in, not an older one
    if (decodeJwt(exchange.idToken).nonce !== nonce) return { ok: false, reason: 'invalid' }

    return { ok: true, profile: verification.profile }
  }
}
