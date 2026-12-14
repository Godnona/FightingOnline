import { normalizeEmail } from '@/utils/email'

import {
  invalidToken,
  type SocialTokenVerification,
  type SocialTokenVerifier,
} from './social-token-verifier'

// mock:<id> or mock:<id>:<email>
const MOCK_TOKEN = /^mock:([\w.-]{1,64})(?::([^\s:@]+@[^\s:@]+\.[^\s:@]+))?$/

export const PRIVATE_RELAY_DOMAIN = '@privaterelay.appleid.com'

/**
 * Stand-in until the real client ids exist. Ids get a "mock:" prefix so they
 * can never collide with a real provider account.
 */
export class MockTokenVerifier implements SocialTokenVerifier {
  async verify(token: string): Promise<SocialTokenVerification> {
    const match = MOCK_TOKEN.exec(token)
    if (!match?.[1]) return invalidToken

    const email = match[2] ? normalizeEmail(match[2]) : null
    return {
      valid: true,
      profile: {
        providerUserId: `mock:${match[1]}`,
        email,
        // lets the game test apple's hidden email with a relay-looking address
        isPrivateEmail: email?.endsWith(PRIVATE_RELAY_DOMAIN) ?? false,
      },
    }
  }
}
