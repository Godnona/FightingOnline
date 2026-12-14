import type { FriendsRepository, PlayerSummary } from '@/repositories/friends-repository'
import type { UsersRepository } from '@/repositories/users-repository'
import { PlayerNotFoundError } from '@/use-cases/_errors/profile-errors'
import {
  AlreadyFriendsError,
  CannotFriendYourselfError,
  FriendLimitReachedError,
  FriendRequestAlreadySentError,
} from '@/use-cases/_errors/social-errors'

import type { FriendEvents } from './friend-events'
import { MAX_FRIENDS, type PlayerPair } from './friend-rules'

export type SendFriendRequestResponse = {
  /** accepted: the other player had already asked, so you are friends now */
  status: 'requested' | 'accepted'
  player: PlayerSummary
}

export class SendFriendRequestUseCase {
  constructor(
    private readonly users: UsersRepository,
    private readonly friends: FriendsRepository,
    private readonly events: FriendEvents,
  ) {}

  async execute({ userId, playerId }: PlayerPair): Promise<SendFriendRequestResponse> {
    if (userId === playerId) throw new CannotFriendYourselfError()

    // banned and deleted players look like they don't exist
    const target = await this.users.findById(playerId)
    if (target?.status !== 'ACTIVE') throw new PlayerNotFoundError()

    const sentAt = new Date()
    const result = await this.friends.sendRequest(userId, playerId, MAX_FRIENDS)
    if (result === 'already_friends') throw new AlreadyFriendsError()
    if (result === 'already_requested') throw new FriendRequestAlreadySentError()
    if (result === 'limit_reached') throw new FriendLimitReachedError(MAX_FRIENDS)

    if (result === 'accepted') {
      // the other player had asked first: they learn the request turned into a friendship
      await this.events.requestAccepted(playerId, userId)
    } else {
      const sender = await this.users.findById(userId)
      if (sender) await this.events.requestReceived(playerId, sender, sentAt)
    }

    return {
      status: result,
      player: { id: target.id, displayName: target.displayName, avatar: target.avatar },
    }
  }
}
