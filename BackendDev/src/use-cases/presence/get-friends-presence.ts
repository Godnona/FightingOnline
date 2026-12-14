import type { FriendsRepository } from '@/repositories/friends-repository'
import type { Presence, PresenceStatus } from '@/services/realtime/presence'

export type FriendPresence = { playerId: string; status: PresenceStatus }

/** the status of every friend, sent once when a connection signs in */
export class GetFriendsPresenceUseCase {
  constructor(
    private readonly friends: FriendsRepository,
    private readonly presence: Presence,
  ) {}

  async execute({ userId }: { userId: string }): Promise<FriendPresence[]> {
    const friendIds = await this.friends.listFriendIds(userId)
    const statuses = await this.presence.statusesOf(friendIds)
    return friendIds.map((playerId) => ({
      playerId,
      status: statuses.get(playerId) ?? 'offline',
    }))
  }
}
