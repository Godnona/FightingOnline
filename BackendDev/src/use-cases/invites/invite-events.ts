import type { PlayerSummary } from '@/repositories/friends-repository'
import type { Invite } from '@/repositories/invites-repository'
import type { UsersRepository } from '@/repositories/users-repository'
import type { RealtimeNotifier } from '@/services/realtime/notifier'

export type InviteView = {
  id: string
  from: PlayerSummary
  to: PlayerSummary
  status: Invite['status']
  expiresAt: string
}

const UNKNOWN_PLAYER = { displayName: '', avatar: null }

/**
 * What the two players of an invite get over the websocket. Message names are a contract
 * with the Unity client (docs/websocket-protocol.md).
 */
export class InviteEvents {
  constructor(
    private readonly users: UsersRepository,
    private readonly notifier: RealtimeNotifier,
  ) {}

  private async player(id: string): Promise<PlayerSummary> {
    const user = await this.users.findById(id)
    return user
      ? { id, displayName: user.displayName, avatar: user.avatar }
      : { id, ...UNKNOWN_PLAYER }
  }

  async present(invite: Invite): Promise<InviteView> {
    const [from, to] = await Promise.all([
      this.player(invite.inviterId),
      this.player(invite.inviteeId),
    ])
    return {
      id: invite.id,
      from,
      to,
      status: invite.status,
      expiresAt: invite.expiresAt.toISOString(),
    }
  }

  async received(invite: Invite) {
    await this.notifier.notify([invite.inviteeId], {
      type: 'invite.received',
      payload: { invite: await this.present(invite) },
    })
  }

  /** accepted (with the room), declined, cancelled or expired: both players hear it */
  ended(invite: Invite, roomId: string | null = null) {
    return this.notifier.notify([invite.inviterId, invite.inviteeId], {
      type: 'invite.updated',
      payload: {
        inviteId: invite.id,
        status: invite.status,
        reason: invite.reason,
        ...(roomId && { roomId }),
      },
    })
  }
}
