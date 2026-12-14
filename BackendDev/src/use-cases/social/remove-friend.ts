import type { FriendsRepository } from '@/repositories/friends-repository'
import { NotFriendsError } from '@/use-cases/_errors/social-errors'

import type { FriendEvents } from './friend-events'
import type { PlayerPair } from './friend-rules'

export class RemoveFriendUseCase {
  constructor(
    private readonly friends: FriendsRepository,
    private readonly events: FriendEvents,
  ) {}

  async execute({ userId, playerId }: PlayerPair): Promise<void> {
    if (!(await this.friends.removeFriend(userId, playerId))) throw new NotFriendsError()
    await this.events.friendRemoved(playerId, userId)
  }
}
