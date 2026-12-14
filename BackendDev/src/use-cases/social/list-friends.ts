import type { FriendsRepository } from '@/repositories/friends-repository'

import type { FriendEvents, FriendWithStatus } from './friend-events'

export class ListFriendsUseCase {
  constructor(
    private readonly friends: FriendsRepository,
    private readonly events: FriendEvents,
  ) {}

  async execute({ userId }: { userId: string }): Promise<FriendWithStatus[]> {
    return this.events.withStatus(await this.friends.listFriends(userId))
  }
}
