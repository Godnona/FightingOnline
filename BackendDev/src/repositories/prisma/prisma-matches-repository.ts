import type { MatchStatus, Prisma, PrismaClient } from '@/generated/prisma/client'
import {
  ACTIVE_MATCH_STATUSES,
  type AuthenticateResult,
  type CreateMatchData,
  type FinalMatchStatus,
  type MatchesRepository,
  type MatchWithPlayers,
} from '@/repositories/matches-repository'

type Tx = Prisma.TransactionClient

const withPlayers = {
  players: {
    orderBy: { slot: 'asc' },
    include: { user: { select: { id: true, displayName: true, avatar: true } } },
  },
} as const satisfies Prisma.MatchInclude

type MatchRow = Prisma.MatchGetPayload<{ include: typeof withPlayers }>

function toMatch({ players, ...match }: MatchRow): MatchWithPlayers {
  return {
    ...match,
    players: players.map((player) => ({
      player: player.user,
      slot: player.slot,
      characterId: player.characterId,
      serumIds: player.serumIds,
      resultReporter: player.resultReporter,
      authenticatedAt: player.authenticatedAt,
    })),
  }
}

/** takes the match row lock and reads it */
async function lockMatch(tx: Tx, matchId: string) {
  await tx.$queryRaw`SELECT id FROM matches WHERE id = ${matchId}::uuid FOR UPDATE`
  const match = await tx.match.findUnique({ where: { id: matchId }, include: withPlayers })
  return match ? toMatch(match) : null
}

async function reload(tx: Tx, matchId: string) {
  return toMatch(await tx.match.findUniqueOrThrow({ where: { id: matchId }, include: withPlayers }))
}

const isActive = (status: MatchStatus) =>
  (ACTIVE_MATCH_STATUSES as readonly MatchStatus[]).includes(status)

export class PrismaMatchesRepository implements MatchesRepository {
  constructor(private readonly db: PrismaClient) {}

  async create({ players, ...data }: CreateMatchData) {
    const match = await this.db.match.create({
      data: { ...data, players: { create: players } },
      include: withPlayers,
    })
    return toMatch(match)
  }

  async findById(id: string) {
    const match = await this.db.match.findUnique({ where: { id }, include: withPlayers })
    return match ? toMatch(match) : null
  }

  findActiveOf(userId: string) {
    return this.newestOf(userId, { status: { in: [...ACTIVE_MATCH_STATUSES] } })
  }

  findLatestOf(userId: string) {
    return this.newestOf(userId, {})
  }

  private async newestOf(userId: string, where: Prisma.MatchWhereInput) {
    const match = await this.db.match.findFirst({
      where: { ...where, players: { some: { userId } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: withPlayers,
    })
    return match ? toMatch(match) : null
  }

  async listActive() {
    const matches = await this.db.match.findMany({
      where: { status: { in: [...ACTIVE_MATCH_STATUSES] } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      include: withPlayers,
    })
    return matches.map(toMatch)
  }

  authenticate(matchId: string, userId: string): Promise<AuthenticateResult> {
    return this.db.$transaction(async (tx) => {
      const match = await lockMatch(tx, matchId)
      const me = match?.players.find((player) => player.player.id === userId)
      if (!match || !me) return { status: 'not_found' }
      if (!isActive(match.status)) return { status: 'not_joinable', match }

      const now = new Date()
      if (!me.authenticatedAt) {
        await tx.matchPlayer.update({
          where: { matchId_userId: { matchId, userId } },
          data: { authenticatedAt: now },
        })
      }
      const others = match.players.filter((player) => player.player.id !== userId)
      const started = match.status === 'PENDING' && others.every((player) => player.authenticatedAt)
      if (started) {
        await tx.match.update({
          where: { id: matchId },
          data: { status: 'IN_PROGRESS', startedAt: now },
        })
      }
      return { status: 'authenticated', match: await reload(tx, matchId), started }
    })
  }

  end(matchId: string, from: MatchStatus[], to: FinalMatchStatus, reason: string | null) {
    return this.db.$transaction(async (tx) => {
      const match = await lockMatch(tx, matchId)
      if (!match || !from.includes(match.status)) return null

      await tx.match.update({
        where: { id: matchId },
        data: { status: to, endReason: reason, endedAt: new Date() },
      })
      return reload(tx, matchId)
    })
  }
}
