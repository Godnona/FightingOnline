import { randomUUID } from 'node:crypto'

import type { Match, MatchStatus } from '@/generated/prisma/client'
import {
  ACTIVE_MATCH_STATUSES,
  type AuthenticateResult,
  type CreateMatchData,
  type FinalMatchStatus,
  type MatchesRepository,
  type MatchWithPlayers,
} from '@/repositories/matches-repository'

import type { InMemoryDatabase } from './in-memory-database'

const isActive = (status: MatchStatus) =>
  (ACTIVE_MATCH_STATUSES as readonly MatchStatus[]).includes(status)

// single-threaded, so every method is atomic on its own like the prisma transactions
export class InMemoryMatchesRepository implements MatchesRepository {
  constructor(private readonly db: InMemoryDatabase) {}

  private view(match: Match): MatchWithPlayers {
    const players = this.db.matchPlayers
      .filter((player) => player.matchId === match.id)
      .sort((a, b) => a.slot - b.slot)
      .map((player) => {
        const user = this.db.users.find((item) => item.id === player.userId)
        if (!user) throw new Error(`user ${player.userId} not found`)
        return {
          player: { id: user.id, displayName: user.displayName, avatar: user.avatar },
          slot: player.slot,
          characterId: player.characterId,
          serumIds: [...player.serumIds],
          resultReporter: player.resultReporter,
          authenticatedAt: player.authenticatedAt,
        }
      })
    return { ...match, players }
  }

  private find(id: string) {
    return this.db.matches.find((item) => item.id === id)
  }

  /** stored order is creation order */
  private active() {
    return this.db.matches.filter((match) => isActive(match.status))
  }

  create({ players, ...data }: CreateMatchData) {
    // the database's foreign keys, checked before writing
    for (const player of players) {
      if (!this.db.users.some((user) => user.id === player.userId)) {
        return Promise.reject(new Error(`user ${player.userId} not found`))
      }
      if (!this.db.characters.some((character) => character.id === player.characterId)) {
        return Promise.reject(new Error(`character ${player.characterId} not found`))
      }
    }

    const match: Match = {
      ...data,
      id: randomUUID(),
      status: 'PENDING',
      endReason: null,
      createdAt: new Date(),
      startedAt: null,
      endedAt: null,
    }
    this.db.matches.push(match)
    for (const player of players) {
      this.db.matchPlayers.push({
        ...player,
        serumIds: [...player.serumIds],
        id: randomUUID(),
        matchId: match.id,
        authenticatedAt: null,
      })
    }
    return Promise.resolve(this.view(match))
  }

  findById(id: string) {
    const match = this.find(id)
    return Promise.resolve(match ? this.view(match) : null)
  }

  findActiveOf(userId: string) {
    return this.newestOf(userId, this.active())
  }

  findLatestOf(userId: string) {
    return this.newestOf(userId, this.db.matches)
  }

  private newestOf(userId: string, matches: Match[]) {
    const match = matches.findLast((item) =>
      this.db.matchPlayers.some((player) => player.matchId === item.id && player.userId === userId),
    )
    return Promise.resolve(match ? this.view(match) : null)
  }

  listActive() {
    return Promise.resolve(this.active().map((match) => this.view(match)))
  }

  authenticate(matchId: string, userId: string): Promise<AuthenticateResult> {
    const match = this.find(matchId)
    const players = this.db.matchPlayers.filter((player) => player.matchId === matchId)
    const me = players.find((player) => player.userId === userId)
    if (!match || !me) return Promise.resolve({ status: 'not_found' })
    if (!isActive(match.status)) {
      return Promise.resolve({ status: 'not_joinable', match: this.view(match) })
    }

    const now = new Date()
    me.authenticatedAt ??= now
    const started = match.status === 'PENDING' && players.every((player) => player.authenticatedAt)
    if (started) Object.assign(match, { status: 'IN_PROGRESS', startedAt: now })
    return Promise.resolve({ status: 'authenticated', match: this.view(match), started })
  }

  end(matchId: string, from: MatchStatus[], to: FinalMatchStatus, reason: string | null) {
    const match = this.find(matchId)
    if (!match || !from.includes(match.status)) return Promise.resolve(null)

    Object.assign(match, { status: to, endReason: reason, endedAt: new Date() })
    return Promise.resolve(this.view(match))
  }
}
