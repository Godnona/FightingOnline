import type { InvitesRepository } from '@/repositories/invites-repository'

import type { InviteEvents } from './invite-events'

/** runs when an invite's deadline is due: an unanswered invite expires */
export class ExpireInviteUseCase {
  constructor(
    private readonly invites: InvitesRepository,
    private readonly events: InviteEvents,
  ) {}

  async execute({ inviteId }: { inviteId: string }): Promise<void> {
    const invite = await this.invites.findById(inviteId)
    if (invite?.status !== 'pending' || invite.expiresAt.getTime() > Date.now()) return

    const ended = await this.invites.end(inviteId, ['pending'], 'expired', 'expired')
    if (ended) await this.events.ended(ended)
  }
}
