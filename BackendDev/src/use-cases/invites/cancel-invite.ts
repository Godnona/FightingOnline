import type { InvitesRepository } from '@/repositories/invites-repository'
import type { Deadlines } from '@/services/realtime/deadlines'
import { InviteNotFoundError } from '@/use-cases/_errors/invite-errors'

import type { InviteEvents } from './invite-events'
import type { InviteAction } from './invite-rules'

/** the inviter takes back an invite still waiting for an answer */
export class CancelInviteUseCase {
  constructor(
    private readonly invites: InvitesRepository,
    private readonly deadlines: Deadlines,
    private readonly events: InviteEvents,
  ) {}

  async execute({ userId, inviteId }: InviteAction): Promise<void> {
    const invite = await this.invites.findById(inviteId)
    if (invite?.inviterId !== userId) throw new InviteNotFoundError()

    const ended = await this.invites.end(inviteId, ['pending'], 'cancelled', 'cancelled')
    if (!ended) throw new InviteNotFoundError()

    this.deadlines.clear(inviteId)
    await this.events.ended(ended)
  }
}
