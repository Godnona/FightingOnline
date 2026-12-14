import type { FriendsRepository } from '@/repositories/friends-repository'
import type { InvitesRepository } from '@/repositories/invites-repository'
import type { RoomsRepository } from '@/repositories/rooms-repository'
import type { UsersRepository } from '@/repositories/users-repository'
import type { Deadlines } from '@/services/realtime/deadlines'
import type { Presence } from '@/services/realtime/presence'
import {
  CannotInviteYourselfError,
  InvitePendingError,
  PlayerBusyError,
  PlayerOfflineError,
} from '@/use-cases/_errors/invite-errors'
import { PlayerNotFoundError } from '@/use-cases/_errors/profile-errors'
import { NotFriendsError } from '@/use-cases/_errors/social-errors'
import type { RoomView } from '@/use-cases/rooms/room-events'

import type { AcceptInviteUseCase } from './accept-invite'
import type { InviteEvents, InviteView } from './invite-events'
import { ensureNotInRoom, INVITE_TIMEOUT_MS } from './invite-rules'

export type SendInviteResponse = {
  /** accepted: the friend had invited you first, so this answered that invite */
  status: 'sent' | 'accepted'
  invite: InviteView
  /** the room, when accepted */
  room: RoomView | null
}

export class SendInviteUseCase {
  constructor(
    private readonly users: UsersRepository,
    private readonly friends: FriendsRepository,
    private readonly presence: Presence,
    private readonly invites: InvitesRepository,
    private readonly rooms: RoomsRepository,
    private readonly deadlines: Deadlines,
    private readonly events: InviteEvents,
    private readonly accept: AcceptInviteUseCase,
  ) {}

  async execute({
    userId,
    playerId,
  }: {
    userId: string
    playerId: string
  }): Promise<SendInviteResponse> {
    if (userId === playerId) throw new CannotInviteYourselfError()

    const target = await this.users.findById(playerId)
    if (target?.status !== 'ACTIVE') throw new PlayerNotFoundError()
    if (!(await this.friends.areFriends(userId, playerId))) throw new NotFriendsError()

    const status = await this.presence.statusOf(playerId)
    if (status === 'offline') throw new PlayerOfflineError()
    if (status === 'in_match') throw new PlayerBusyError(playerId)
    await ensureNotInRoom(this.rooms, [userId, playerId])

    const expiresAt = new Date(Date.now() + INVITE_TIMEOUT_MS)
    const result = await this.invites.create({ inviterId: userId, inviteeId: playerId, expiresAt })

    if (result.status === 'reverse_pending') {
      const { invite, room } = await this.accept.execute({ userId, inviteId: result.invite.id })
      return { status: 'accepted', invite, room }
    }
    if (result.status === 'already_pending') throw new InvitePendingError()

    this.deadlines.set(result.invite.id, expiresAt)
    await this.events.received(result.invite)
    return { status: 'sent', invite: await this.events.present(result.invite), room: null }
  }
}
