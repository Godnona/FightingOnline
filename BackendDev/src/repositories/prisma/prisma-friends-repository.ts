import type { Prisma, PrismaClient } from '@/generated/prisma/client'
import {
  type AcceptFriendRequestResult,
  type FriendsRepository,
  orderedPair,
  type SendFriendRequestResult,
} from '@/repositories/friends-repository'

type Tx = Prisma.TransactionClient

const summary = { select: { id: true, displayName: true, avatar: true } } as const

export class PrismaFriendsRepository implements FriendsRepository {
  constructor(private readonly db: PrismaClient) {}

  async areFriends(userId: string, otherId: string) {
    const [userAId, userBId] = orderedPair(userId, otherId)
    const found = await this.db.friendship.findUnique({
      where: { userAId_userBId: { userAId, userBId } },
      select: { id: true },
    })
    return found !== null
  }

  async listFriends(userId: string) {
    const rows = await this.db.friendship.findMany({
      where: { OR: [{ userAId: userId }, { userBId: userId }] },
      include: { userA: summary, userB: summary },
      orderBy: { createdAt: 'asc' },
    })
    return rows.map((row) => ({
      player: row.userAId === userId ? row.userB : row.userA,
      since: row.createdAt,
    }))
  }

  async listFriendIds(userId: string) {
    const rows = await this.db.friendship.findMany({
      where: { OR: [{ userAId: userId }, { userBId: userId }] },
      select: { userAId: true, userBId: true },
    })
    return rows.map((row) => (row.userAId === userId ? row.userBId : row.userAId))
  }

  async listIncomingRequests(userId: string) {
    const rows = await this.db.friendRequest.findMany({
      where: { receiverId: userId },
      include: { sender: summary },
      orderBy: { createdAt: 'desc' },
    })
    return rows.map((row) => ({ player: row.sender, sentAt: row.createdAt }))
  }

  async listOutgoingRequests(userId: string) {
    const rows = await this.db.friendRequest.findMany({
      where: { senderId: userId },
      include: { receiver: summary },
      orderBy: { createdAt: 'desc' },
    })
    return rows.map((row) => ({ player: row.receiver, sentAt: row.createdAt }))
  }

  sendRequest(
    senderId: string,
    receiverId: string,
    maxFriends: number,
  ): Promise<SendFriendRequestResult> {
    return this.db.$transaction(async (tx) => {
      await lockPlayers(tx, senderId, receiverId)

      if (await friendshipExists(tx, senderId, receiverId)) return 'already_friends'

      // the other player already asked: sending back is the same as accepting
      const reverse = await tx.friendRequest.findUnique({
        where: { senderId_receiverId: { senderId: receiverId, receiverId: senderId } },
        select: { id: true },
      })
      if (reverse) {
        if (!(await bothHaveRoom(tx, senderId, receiverId, maxFriends))) return 'limit_reached'
        await befriend(tx, senderId, receiverId)
        return 'accepted'
      }

      const existing = await tx.friendRequest.findUnique({
        where: { senderId_receiverId: { senderId, receiverId } },
        select: { id: true },
      })
      if (existing) return 'already_requested'

      if ((await countFriends(tx, senderId)) >= maxFriends) return 'limit_reached'
      await tx.friendRequest.create({ data: { senderId, receiverId } })
      return 'requested'
    })
  }

  acceptRequest(
    receiverId: string,
    senderId: string,
    maxFriends: number,
  ): Promise<AcceptFriendRequestResult> {
    return this.db.$transaction(async (tx) => {
      await lockPlayers(tx, senderId, receiverId)

      const request = await tx.friendRequest.findUnique({
        where: { senderId_receiverId: { senderId, receiverId } },
        select: { id: true },
      })
      if (!request) return 'not_found'
      if (!(await bothHaveRoom(tx, senderId, receiverId, maxFriends))) return 'limit_reached'

      await befriend(tx, senderId, receiverId)
      return 'accepted'
    })
  }

  async deleteRequest(senderId: string, receiverId: string) {
    const { count } = await this.db.friendRequest.deleteMany({ where: { senderId, receiverId } })
    return count > 0
  }

  async removeFriend(userId: string, friendId: string) {
    const [userAId, userBId] = orderedPair(userId, friendId)
    const { count } = await this.db.friendship.deleteMany({ where: { userAId, userBId } })
    return count > 0
  }
}

/** always in the same order, so two crossed requests can't deadlock */
async function lockPlayers(tx: Tx, a: string, b: string) {
  const [first, second] = orderedPair(a, b)
  await tx.$queryRaw`SELECT id FROM users WHERE id = ${first}::uuid FOR UPDATE`
  await tx.$queryRaw`SELECT id FROM users WHERE id = ${second}::uuid FOR UPDATE`
}

async function friendshipExists(tx: Tx, a: string, b: string) {
  const [userAId, userBId] = orderedPair(a, b)
  const found = await tx.friendship.findUnique({
    where: { userAId_userBId: { userAId, userBId } },
    select: { id: true },
  })
  return found !== null
}

function countFriends(tx: Tx, userId: string) {
  return tx.friendship.count({ where: { OR: [{ userAId: userId }, { userBId: userId }] } })
}

async function bothHaveRoom(tx: Tx, a: string, b: string, maxFriends: number) {
  const [countA, countB] = await Promise.all([countFriends(tx, a), countFriends(tx, b)])
  return countA < maxFriends && countB < maxFriends
}

/** the pair's pending requests (either way) give place to the friendship */
async function befriend(tx: Tx, a: string, b: string) {
  await tx.friendRequest.deleteMany({
    where: {
      OR: [
        { senderId: a, receiverId: b },
        { senderId: b, receiverId: a },
      ],
    },
  })
  const [userAId, userBId] = orderedPair(a, b)
  await tx.friendship.create({ data: { userAId, userBId } })
}
