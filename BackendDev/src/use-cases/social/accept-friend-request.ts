import type { FriendsRepository } from '@/repositories/friends-repository'
import {
  FriendLimitReachedError,
  FriendRequestNotFoundError,
} from '@/use-cases/_errors/social-errors'

import type { FriendEvents, FriendWithStatus } from './friend-events'
import { MAX_FRIENDS, type PlayerPair } from './friend-rules'

export class AcceptFriendRequestUseCase {
  constructor(
    private readonly friends: FriendsRepository,
    private readonly events: FriendEvents,
  ) {}

  async execute({ userId, playerId }: PlayerPair): Promise<FriendWithStatus> {
    const result = await this.friends.acceptRequest(userId, playerId, MAX_FRIENDS)
    if (result === 'not_found') throw new FriendRequestNotFoundError()
    if (result === 'limit_reached') throw new FriendLimitReachedError(MAX_FRIENDS)

    const friend = await this.events.friendOf(userId, playerId)
    if (!friend) throw new Error('friendship vanished right after it was created')

    await this.events.requestAccepted(playerId, userId)
    return friend
  }
}
