import type { FriendsRepository } from '@/repositories/friends-repository'
import { FriendRequestNotFoundError } from '@/use-cases/_errors/social-errors'

import type { PlayerPair } from './friend-rules'

/** the receiver says no. On purpose, the sender is not told */
export class DeclineFriendRequestUseCase {
  constructor(private readonly friends: FriendsRepository) {}

  async execute({ userId, playerId }: PlayerPair): Promise<void> {
    if (!(await this.friends.deleteRequest(playerId, userId))) {
      throw new FriendRequestNotFoundError()
    }
  }
}
