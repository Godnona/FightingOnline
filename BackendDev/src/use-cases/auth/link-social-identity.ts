import type { UserIdentity } from '@/generated/prisma/client'
import type {
  ProviderName,
  SocialProvider,
  SocialTokenVerifiers,
} from '@/lib/oauth/social-token-verifier'
import { UniqueConstraintError } from '@/repositories/_errors/unique-constraint-error'
import type { UserIdentitiesRepository } from '@/repositories/user-identities-repository'
import {
  EmailAlreadyInUseError,
  IdentityAlreadyLinkedError,
  ProviderAlreadyLinkedError,
} from '@/use-cases/_errors/auth-errors'

import { missingNameFields, nameFields } from './provider-name'
import { verifySocialToken } from './verify-social-token'

export type LinkSocialIdentityRequest = {
  userId: string
  provider: SocialProvider
  token: string
  /** apple only: the name the app received on the first authorization */
  name?: ProviderName
}

export class LinkSocialIdentityUseCase {
  constructor(
    private readonly identities: UserIdentitiesRepository,
    private readonly verifiers: SocialTokenVerifiers,
  ) {}

  async execute({
    userId,
    provider,
    token,
    name,
  }: LinkSocialIdentityRequest): Promise<UserIdentity> {
    const profile = await verifySocialToken(this.verifiers, provider, token)

    const existing = await this.identities.findByProvider(provider, profile.providerUserId)
    if (existing) {
      if (existing.userId !== userId) throw new IdentityAlreadyLinkedError()
      const missing = missingNameFields(existing, name)
      return Object.keys(missing).length > 0
        ? this.identities.update(existing.id, missing)
        : existing
    }

    if (profile.email) {
      const owners = await this.identities.findManyByEmail(profile.email)
      if (owners.some((identity) => identity.userId !== userId)) throw new EmailAlreadyInUseError()
    }

    try {
      return await this.identities.create(userId, {
        provider,
        providerUserId: profile.providerUserId,
        email: profile.email,
        emailVerifiedAt: profile.email ? new Date() : null,
        isPrivateEmail: profile.isPrivateEmail ?? false,
        ...nameFields(name),
      })
    } catch (error) {
      if (!(error instanceof UniqueConstraintError)) throw error
      if (error.involves('providerUserId')) throw new IdentityAlreadyLinkedError()
      throw new ProviderAlreadyLinkedError()
    }
  }
}
