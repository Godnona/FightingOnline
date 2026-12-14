import type { UserIdentity } from '@/generated/prisma/client'
import type { ProviderName } from '@/lib/oauth/social-token-verifier'

const clean = (value: string | null | undefined) => value?.trim() || null

/** the name to store on a new identity */
export function nameFields(name: ProviderName | undefined) {
  return { givenName: clean(name?.givenName), familyName: clean(name?.familyName) }
}

/**
 * Apple sends the name once, so a name we already have is never overwritten. This only fills
 * a missing one, for example when the first sign-in failed after apple gave it out.
 */
export function missingNameFields(
  identity: Pick<UserIdentity, 'givenName' | 'familyName'>,
  name: ProviderName | undefined,
) {
  const { givenName, familyName } = nameFields(name)
  return {
    ...(!identity.givenName && givenName && { givenName }),
    ...(!identity.familyName && familyName && { familyName }),
  }
}
