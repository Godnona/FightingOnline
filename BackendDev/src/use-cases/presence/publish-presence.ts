import type { FriendsRepository } from '@/repositories/friends-repository'
import type { RealtimeNotifier } from '@/services/realtime/notifier'
import type { Presence } from '@/services/realtime/presence'

/** the player's status changed (came online, went offline, entered a match): friends get it */
export class PublishPresenceUseCase {
  constructor(
    private readonly friends: FriendsRepository,
    private readonly presence: Presence,
    private readonly notifier: RealtimeNotifier,
  ) {}

  async execute({ userId }: { userId: string }): Promise<void> {
    const [status, friendIds] = await Promise.all([
      this.presence.statusOf(userId),
      this.friends.listFriendIds(userId),
    ])
    if (friendIds.length === 0) return

    await this.notifier.notify(friendIds, {
      type: 'presence.update',
      payload: { playerId: userId, status },
    })
  }
}
