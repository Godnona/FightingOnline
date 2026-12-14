import type { Friend, FriendsRepository, PlayerSummary } from '@/repositories/friends-repository'
import type { RealtimeNotifier } from '@/services/realtime/notifier'
import type { Presence, PresenceStatus } from '@/services/realtime/presence'

export type FriendWithStatus = Friend & { status: PresenceStatus }

const summary = (player: PlayerSummary) => ({
  id: player.id,
  displayName: player.displayName,
  avatar: player.avatar,
})

const friendPayload = (friend: FriendWithStatus) => ({
  ...summary(friend.player),
  since: friend.since.toISOString(),
  status: friend.status,
})

/**
 * The real-time side of the friends features: what each player gets pushed over the
 * websocket. Message names are a contract with the Unity client (docs/websocket-protocol.md).
 */
export class FriendEvents {
  constructor(
    private readonly friends: FriendsRepository,
    private readonly presence: Presence,
    private readonly notifier: RealtimeNotifier,
  ) {}

  async withStatus(friends: Friend[]): Promise<FriendWithStatus[]> {
    const statuses = await this.presence.statusesOf(friends.map((friend) => friend.player.id))
    return friends.map((friend) => ({
      ...friend,
      status: statuses.get(friend.player.id) ?? 'offline',
    }))
  }

  /** the friend of `userId` with id `friendId`, as `userId` sees them */
  async friendOf(userId: string, friendId: string): Promise<FriendWithStatus | null> {
    const friend = (await this.friends.listFriends(userId)).find(
      (item) => item.player.id === friendId,
    )
    return friend ? ((await this.withStatus([friend]))[0] ?? null) : null
  }

  requestReceived(receiverId: string, sender: PlayerSummary, sentAt: Date) {
    return this.notifier.notify([receiverId], {
      type: 'friend.request.received',
      payload: { player: summary(sender), sentAt: sentAt.toISOString() },
    })
  }

  /** tells `notifyId` that they are friends with `newFriendId` now */
  async requestAccepted(notifyId: string, newFriendId: string) {
    const friend = await this.friendOf(notifyId, newFriendId)
    if (!friend) return
    await this.notifier.notify([notifyId], {
      type: 'friend.request.accepted',
      payload: { friend: friendPayload(friend) },
    })
  }

  requestCancelled(receiverId: string, senderId: string) {
    return this.notifier.notify([receiverId], {
      type: 'friend.request.cancelled',
      payload: { playerId: senderId },
    })
  }

  friendRemoved(notifyId: string, removedById: string) {
    return this.notifier.notify([notifyId], {
      type: 'friend.removed',
      payload: { playerId: removedById },
    })
  }
}
