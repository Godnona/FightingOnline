import type { FriendsRepository } from '@/repositories/friends-repository'
import { FriendRequestNotFoundError } from '@/use-cases/_errors/social-errors'

import type { FriendEvents } from './friend-events'
import type { PlayerPair } from './friend-rules'

/** the sender takes it back */
export class CancelFriendRequestUseCase {
  constructor(
    private readonly friends: FriendsRepository,
    private readonly events: FriendEvents,
  ) {}

  async execute({ userId, playerId }: PlayerPair): Promise<void> {
    if (!(await this.friends.deleteRequest(userId, playerId))) {
      throw new FriendRequestNotFoundError()
    }
    await this.events.requestCancelled(playerId, userId)
  }
}
