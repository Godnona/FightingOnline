import type { WebSignInProvider } from '@/lib/oauth/web-sign-in'
import type { SealedTokens } from '@/lib/sealed-token'
import { InvalidSignInCodeError } from '@/use-cases/_errors/auth-errors'
import type {
  AuthenticateWithSocialResponse,
  AuthenticateWithSocialUseCase,
} from '@/use-cases/auth/authenticate-with-social'
import type { SessionMetadata } from '@/use-cases/auth/session-issuer'

import { readSignInCode, verifierMatches } from './web-sign-in-shared'

export type ExchangeWebSignInCodeRequest = SessionMetadata & {
  provider: WebSignInProvider
  code: string
  codeVerifier: string
}

/** the game trades the code from its return url (plus its pkce verifier) for a session */
export class ExchangeWebSignInCodeUseCase {
  constructor(
    private readonly signInCodes: SealedTokens,
    private readonly socialSignIn: AuthenticateWithSocialUseCase,
  ) {}

  async execute(request: ExchangeWebSignInCodeRequest): Promise<AuthenticateWithSocialResponse> {
    const code = readSignInCode(await this.signInCodes.open(request.code))
    if (!code || code.provider !== request.provider) throw new InvalidSignInCodeError()

    // whoever caught the code on the way (another app on the same scheme) lacks the verifier
    if (!verifierMatches(request.codeVerifier, code.codeChallenge)) {
      throw new InvalidSignInCodeError()
    }

    return this.socialSignIn.executeWithProfile({
      provider: code.provider,
      profile: { providerUserId: code.sub, email: code.email, isPrivateEmail: code.isPrivateEmail },
      name: { givenName: code.givenName, familyName: code.familyName },
      deviceInfo: request.deviceInfo,
      ipAddress: request.ipAddress,
    })
  }
}
