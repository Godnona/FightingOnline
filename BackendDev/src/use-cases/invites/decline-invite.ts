import type { InvitesRepository } from '@/repositories/invites-repository'
import type { Deadlines } from '@/services/realtime/deadlines'
import { InviteNotFoundError } from '@/use-cases/_errors/invite-errors'

import type { InviteEvents } from './invite-events'
import type { InviteAction } from './invite-rules'

/** the invited friend says no. Unlike friend requests, the inviter is told: they are waiting */
export class DeclineInviteUseCase {
  constructor(
    private readonly invites: InvitesRepository,
    private readonly deadlines: Deadlines,
    private readonly events: InviteEvents,
  ) {}

  async execute({ userId, inviteId }: InviteAction): Promise<void> {
    const invite = await this.invites.findById(inviteId)
    if (invite?.inviteeId !== userId) throw new InviteNotFoundError()

    const ended = await this.invites.end(inviteId, ['pending'], 'declined', 'declined')
    if (!ended) throw new InviteNotFoundError()

    this.deadlines.clear(inviteId)
    await this.events.ended(ended)
  }
}
