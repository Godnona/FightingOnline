import { randomUUID } from 'node:crypto'

import type {
  AcceptInviteResult,
  CreateInviteResult,
  Invite,
  InviteEndReason,
  InvitesRepository,
  InviteStatus,
} from '../invites-repository'

/** ended invites are kept a little, so a late answer gets a clear error and not a crash */
const KEEP_ENDED_MS = 10 * 60_000

const involves = (invite: Invite, userId: string) =>
  invite.inviterId === userId || invite.inviteeId === userId
/** callers get copies: nobody changes an invite without going through a method */
const copy = (invite: Invite): Invite => ({ ...invite })

/** all methods run synchronously inside, so each one is atomic in this process */
export class InMemoryInvitesRepository implements InvitesRepository {
  private readonly invites = new Map<string, Invite>()

  private pending() {
    return [...this.invites.values()].filter((invite) => invite.status === 'pending')
  }

  private finish(invite: Invite, status: InviteStatus, reason: InviteEndReason) {
    invite.status = status
    invite.reason = reason
    invite.endedAt = new Date()
    return copy(invite)
  }

  private sweep() {
    const limit = Date.now() - KEEP_ENDED_MS
    for (const [id, invite] of this.invites) {
      if (invite.endedAt && invite.endedAt.getTime() < limit) this.invites.delete(id)
    }
  }

  create(data: { inviterId: string; inviteeId: string; expiresAt: Date }) {
    this.sweep()
    const pending = this.pending()
    const reverse = pending.find(
      (invite) => invite.inviterId === data.inviteeId && invite.inviteeId === data.inviterId,
    )

    let result: CreateInviteResult
    if (reverse) {
      result = { status: 'reverse_pending', invite: copy(reverse) }
    } else if (pending.some((invite) => invite.inviterId === data.inviterId)) {
      result = { status: 'already_pending' }
    } else {
      const invite: Invite = {
        id: randomUUID(),
        ...data,
        status: 'pending',
        reason: null,
        createdAt: new Date(),
        endedAt: null,
      }
      this.invites.set(invite.id, invite)
      result = { status: 'created', invite: copy(invite) }
    }
    return Promise.resolve(result)
  }

  findById(id: string) {
    const invite = this.invites.get(id)
    return Promise.resolve(invite ? copy(invite) : null)
  }

  accept(id: string) {
    const invite = this.invites.get(id)
    let result: AcceptInviteResult
    if (invite?.status !== 'pending') {
      result = { status: 'not_pending' }
    } else {
      const accepted = this.finish(invite, 'accepted', 'accepted')
      const cancelled = this.pending()
        .filter((other) => involves(other, invite.inviterId) || involves(other, invite.inviteeId))
        .map((other) => this.finish(other, 'cancelled', 'player_busy'))
      result = { status: 'accepted', invite: accepted, cancelled }
    }
    return Promise.resolve(result)
  }

  end(id: string, from: InviteStatus[], status: InviteStatus, reason: InviteEndReason) {
    const invite = this.invites.get(id)
    if (!invite || !from.includes(invite.status)) return Promise.resolve(null)
    return Promise.resolve(this.finish(invite, status, reason))
  }

  endAllOf(userId: string) {
    const changed = this.pending()
      .filter((invite) => involves(invite, userId))
      .map((invite) => this.finish(invite, 'cancelled', 'player_offline'))
    return Promise.resolve(changed)
  }
}
