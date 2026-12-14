import type { PendingRequest, PlayerSummary } from '@/repositories/friends-repository'
import type { FriendWithStatus } from '@/use-cases/social/friend-events'

export function presentPlayer(player: PlayerSummary) {
  return { id: player.id, displayName: player.displayName, avatar: player.avatar }
}

export function presentFriend(friend: FriendWithStatus) {
  return {
    ...presentPlayer(friend.player),
    since: friend.since.toISOString(),
    status: friend.status,
  }
}

export function presentPendingRequest(request: PendingRequest) {
  return { player: presentPlayer(request.player), sentAt: request.sentAt.toISOString() }
}
