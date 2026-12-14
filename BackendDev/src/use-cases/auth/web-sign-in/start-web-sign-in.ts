import { randomBytes } from 'node:crypto'

import { PRIVATE_RELAY_DOMAIN } from '@/lib/oauth/mock-token-verifier'
import type { WebSignInProvider, WebSignInSetups } from '@/lib/oauth/web-sign-in'
import type { SealedTokens } from '@/lib/sealed-token'
import { InvalidReturnUrlError, ProviderNotConfiguredError } from '@/use-cases/_errors/auth-errors'
import { normalizeEmail } from '@/utils/email'

import {
  parseReturnUrl,
  providerNames,
  SIGN_IN_CODE_TTL_SECONDS,
  type SignInCode,
  type SignInState,
  STATE_TTL_SECONDS,
  withParams,
} from './web-sign-in-shared'

export type StartWebSignInRequest = {
  provider: WebSignInProvider
  returnUrl: string
  codeChallenge: string
  /** opaque value of the game, handed back untouched */
  clientState?: string
  /** mock mode only: who signs in (and, for apple, the name it would send the first time) */
  mockUser?: string
  mockEmail?: string
  mockGivenName?: string
  mockFamilyName?: string
}

export class StartWebSignInUseCase {
  constructor(
    private readonly setups: WebSignInSetups,
    private readonly stateTokens: SealedTokens,
    private readonly signInCodes: SealedTokens,
    private readonly returnSchemes: readonly string[],
  ) {}

  /** returns where to send the browser */
  async execute(request: StartWebSignInRequest): Promise<string> {
    const { provider } = request
    const returnUrl = parseReturnUrl(request.returnUrl, this.returnSchemes)
    if (!returnUrl) throw new InvalidReturnUrlError()

    const setup = this.setups[provider]
    if (setup.mode === 'disabled') throw new ProviderNotConfiguredError(providerNames[provider])

    if (setup.mode === 'mock') {
      // no provider involved: straight back to the game, like a successful sign-in
      const email = request.mockEmail ? normalizeEmail(request.mockEmail) : null
      const isApple = provider === 'APPLE'
      const signInCode: SignInCode = {
        provider,
        sub: `mock:${request.mockUser ?? 'web-tester'}`,
        email,
        isPrivateEmail: isApple && (email?.endsWith(PRIVATE_RELAY_DOMAIN) ?? false),
        givenName: (isApple && request.mockGivenName?.trim()) || null,
        familyName: (isApple && request.mockFamilyName?.trim()) || null,
        codeChallenge: request.codeChallenge,
      }
      const code = await this.signInCodes.seal(signInCode, SIGN_IN_CODE_TTL_SECONDS)
      return withParams(returnUrl.toString(), { code, state: request.clientState })
    }

    const nonce = randomBytes(16).toString('base64url')
    const state: SignInState = {
      provider,
      returnUrl: returnUrl.toString(),
      codeChallenge: request.codeChallenge,
      clientState: request.clientState,
      nonce,
    }
    return setup.client.authorizeUrl({
      state: await this.stateTokens.seal(state, STATE_TTL_SECONDS),
      nonce,
    })
  }
}
