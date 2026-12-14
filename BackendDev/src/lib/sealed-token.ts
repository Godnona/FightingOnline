import { createHash } from 'node:crypto'

import { EncryptJWT, jwtDecrypt, type JWTPayload } from 'jose'

/**
 * Short-lived encrypted tokens (JWE, dir + A256GCM): nobody can read or change them,
 * and each purpose gets its own key, so a token made for one use can't be replayed in another.
 */
export class SealedTokens {
  private readonly key: Uint8Array

  constructor(
    secret: string,
    private readonly purpose: string,
  ) {
    this.key = createHash('sha256').update(`sealed-token:${purpose}:${secret}`).digest()
  }

  seal(payload: JWTPayload, ttlSeconds: number): Promise<string> {
    return new EncryptJWT(payload)
      .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
      .setAudience(this.purpose)
      .setIssuedAt()
      .setExpirationTime(`${ttlSeconds}s`)
      .encrypt(this.key)
  }

  /** null when the token is broken, expired or sealed for another purpose */
  async open(token: string): Promise<JWTPayload | null> {
    try {
      const { payload } = await jwtDecrypt(token, this.key, { audience: this.purpose })
      return payload
    } catch {
      return null
    }
  }
}
