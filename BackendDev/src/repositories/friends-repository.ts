import type { User } from '@/generated/prisma/client'

export type PlayerSummary = Pick<User, 'id' | 'displayName' | 'avatar'>

export type Friend = { player: PlayerSummary; since: Date }

export type PendingRequest = { player: PlayerSummary; sentAt: Date }

/**
 * requested: a new pending request. accepted: the other player had already asked, so this
 * made them friends. The rest are refusals.
 */
export type SendFriendRequestResult =
  'requested' | 'accepted' | 'already_friends' | 'already_requested' | 'limit_reached'

export type AcceptFriendRequestResult = 'accepted' | 'not_found' | 'limit_reached'

/** friendships are stored once per pair with the smaller id first */
export function orderedPair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a]
}

export interface FriendsRepository {
  areFriends(userId: string, otherId: string): Promise<boolean>

  listFriends(userId: string): Promise<Friend[]>

  /** ids only, for pushing presence updates */
  listFriendIds(userId: string): Promise<string[]>

  listIncomingRequests(userId: string): Promise<PendingRequest[]>

  listOutgoingRequests(userId: string): Promise<PendingRequest[]>

  /** atomic, so two players asking each other at the same time end up friends once */
  sendRequest(
    senderId: string,
    receiverId: string,
    maxFriends: number,
  ): Promise<SendFriendRequestResult>

  /** atomic: removes the request and creates the friendship together */
  acceptRequest(
    receiverId: string,
    senderId: string,
    maxFriends: number,
  ): Promise<AcceptFriendRequestResult>

  /** decline (by the receiver) or cancel (by the sender). false when there was no request */
  deleteRequest(senderId: string, receiverId: string): Promise<boolean>

  removeFriend(userId: string, friendId: string): Promise<boolean>
}
