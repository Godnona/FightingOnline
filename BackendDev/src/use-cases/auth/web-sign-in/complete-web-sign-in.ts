import type { WebSignInProvider, WebSignInSetups } from '@/lib/oauth/web-sign-in'
import type { SealedTokens } from '@/lib/sealed-token'

import {
  parseAppleUser,
  readSignInState,
  SIGN_IN_CODE_TTL_SECONDS,
  type SignInCode,
  withParams,
} from './web-sign-in-shared'

export type CompleteWebSignInRequest = {
  provider: WebSignInProvider
  state?: string
  code?: string
  error?: string
  /** apple only: json posted on the first authorization, with the name */
  user?: string
}

/** invalid-state: there is no trusted return url to send the player back to */
export type CompleteWebSignInResult = { kind: 'redirect'; url: string } | { kind: 'invalid-state' }

// what each provider sends when the player gives up on its page
const CANCELLED: Record<WebSignInProvider, string> = {
  GOOGLE: 'access_denied',
  FACEBOOK: 'access_denied',
  APPLE: 'user_cancelled_authorize',
}

/** handles the provider sending the browser back, then sends the player back to the game */
export class CompleteWebSignInUseCase {
  constructor(
    private readonly setups: WebSignInSetups,
    private readonly stateTokens: SealedTokens,
    private readonly signInCodes: SealedTokens,
  ) {}

  async execute(request: CompleteWebSignInRequest): Promise<CompleteWebSignInResult> {
    const { provider } = request
    const state = readSignInState(request.state ? await this.stateTokens.open(request.state) : null)
    const setup = this.setups[provider]

    // a state made for another provider is as good as no state
    if (!state || state.provider !== provider || setup.mode !== 'real') {
      return { kind: 'invalid-state' }
    }

    // apple_error, facebook_unavailable...
    const prefix = provider.toLowerCase()
    const back = (params: Record<string, string>) => ({
      kind: 'redirect' as const,
      url: withParams(state.returnUrl, { ...params, state: state.clientState }),
    })

    if (request.error || !request.code) {
      return back({
        error: request.error === CANCELLED[provider] ? 'cancelled' : `${prefix}_error`,
      })
    }

    const result = await setup.client.finish(request.code, state.nonce)
    if (!result.ok) {
      return back({
        error: result.reason === 'unavailable' ? `${prefix}_unavailable` : `${prefix}_error`,
      })
    }

    const name = provider === 'APPLE' ? parseAppleUser(request.user) : undefined
    const signInCode: SignInCode = {
      provider,
      sub: result.profile.providerUserId,
      email: result.profile.email,
      isPrivateEmail: result.profile.isPrivateEmail ?? false,
      givenName: name?.givenName ?? null,
      familyName: name?.familyName ?? null,
      codeChallenge: state.codeChallenge,
    }
    return back({ code: await this.signInCodes.seal(signInCode, SIGN_IN_CODE_TTL_SECONDS) })
  }
}
