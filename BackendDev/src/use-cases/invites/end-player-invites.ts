import type { InvitesRepository } from '@/repositories/invites-repository'
import type { Deadlines } from '@/services/realtime/deadlines'

import type { InviteEvents } from './invite-events'

/** the player's last connection closed: their invites end, and a selection aborts for both */
export class EndPlayerInvitesUseCase {
  constructor(
    private readonly invites: InvitesRepository,
    private readonly deadlines: Deadlines,
    private readonly events: InviteEvents,
  ) {}

  async execute({ userId }: { userId: string }): Promise<void> {
    for (const invite of await this.invites.endAllOf(userId)) {
      this.deadlines.clear(invite.id)
      await this.events.ended(invite)
    }
  }
}
