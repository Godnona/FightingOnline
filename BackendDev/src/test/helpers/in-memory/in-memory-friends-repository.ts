import { randomUUID } from 'node:crypto'

import type { Friendship } from '@/generated/prisma/client'
import {
  type AcceptFriendRequestResult,
  type FriendsRepository,
  orderedPair,
  type PlayerSummary,
  type SendFriendRequestResult,
} from '@/repositories/friends-repository'

import type { InMemoryDatabase } from './in-memory-database'

// single-threaded, so every method is atomic on its own like the prisma transactions
export class InMemoryFriendsRepository implements FriendsRepository {
  constructor(private readonly db: InMemoryDatabase) {}

  private summary(userId: string): PlayerSummary {
    const user = this.db.users.find((item) => item.id === userId)
    if (!user) throw new Error(`user ${userId} not found`)
    return { id: user.id, displayName: user.displayName, avatar: user.avatar }
  }

  private friendshipsOf(userId: string) {
    return this.db.friendships.filter((row) => row.userAId === userId || row.userBId === userId)
  }

  private findRequest(senderId: string, receiverId: string) {
    return this.db.friendRequests.find(
      (row) => row.senderId === senderId && row.receiverId === receiverId,
    )
  }

  private befriend(a: string, b: string) {
    this.db.friendRequests = this.db.friendRequests.filter(
      (row) =>
        !(
          (row.senderId === a && row.receiverId === b) ||
          (row.senderId === b && row.receiverId === a)
        ),
    )
    const [userAId, userBId] = orderedPair(a, b)
    const friendship: Friendship = { id: randomUUID(), userAId, userBId, createdAt: new Date() }
    this.db.friendships.push(friendship)
  }

  private bothHaveRoom(a: string, b: string, maxFriends: number) {
    return this.friendshipsOf(a).length < maxFriends && this.friendshipsOf(b).length < maxFriends
  }

  async areFriends(userId: string, otherId: string) {
    const [userAId, userBId] = orderedPair(userId, otherId)
    return this.db.friendships.some((row) => row.userAId === userAId && row.userBId === userBId)
  }

  async listFriends(userId: string) {
    return this.friendshipsOf(userId)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .map((row) => ({
        player: this.summary(row.userAId === userId ? row.userBId : row.userAId),
        since: row.createdAt,
      }))
  }

  async listFriendIds(userId: string) {
    return this.friendshipsOf(userId).map((row) =>
      row.userAId === userId ? row.userBId : row.userAId,
    )
  }

  async listIncomingRequests(userId: string) {
    return this.db.friendRequests
      .filter((row) => row.receiverId === userId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map((row) => ({ player: this.summary(row.senderId), sentAt: row.createdAt }))
  }

  async listOutgoingRequests(userId: string) {
    return this.db.friendRequests
      .filter((row) => row.senderId === userId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map((row) => ({ player: this.summary(row.receiverId), sentAt: row.createdAt }))
  }

  async sendRequest(
    senderId: string,
    receiverId: string,
    maxFriends: number,
  ): Promise<SendFriendRequestResult> {
    if (senderId === receiverId) throw new Error('check constraint violated: request to self')
    if (await this.areFriends(senderId, receiverId)) return 'already_friends'

    if (this.findRequest(receiverId, senderId)) {
      if (!this.bothHaveRoom(senderId, receiverId, maxFriends)) return 'limit_reached'
      this.befriend(senderId, receiverId)
      return 'accepted'
    }

    if (this.findRequest(senderId, receiverId)) return 'already_requested'
    if (this.friendshipsOf(senderId).length >= maxFriends) return 'limit_reached'

    this.db.friendRequests.push({ id: randomUUID(), senderId, receiverId, createdAt: new Date() })
    return 'requested'
  }

  async acceptRequest(
    receiverId: string,
    senderId: string,
    maxFriends: number,
  ): Promise<AcceptFriendRequestResult> {
    if (!this.findRequest(senderId, receiverId)) return 'not_found'
    if (!this.bothHaveRoom(senderId, receiverId, maxFriends)) return 'limit_reached'
    this.befriend(senderId, receiverId)
    return 'accepted'
  }

  async deleteRequest(senderId: string, receiverId: string) {
    const before = this.db.friendRequests.length
    this.db.friendRequests = this.db.friendRequests.filter(
      (row) => !(row.senderId === senderId && row.receiverId === receiverId),
    )
    return this.db.friendRequests.length < before
  }

  async removeFriend(userId: string, friendId: string) {
    const [userAId, userBId] = orderedPair(userId, friendId)
    const before = this.db.friendships.length
    this.db.friendships = this.db.friendships.filter(
      (row) => !(row.userAId === userAId && row.userBId === userBId),
    )
    return this.db.friendships.length < before
  }
}
