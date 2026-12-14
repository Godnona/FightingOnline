import type { Match, MatchStatus, RoomSource } from '@/generated/prisma/client'

import type { PlayerSummary } from './friends-repository'

export type MatchPlayerView = {
  player: PlayerSummary
  slot: number
  characterId: string
  serumIds: string[]
  resultReporter: boolean
  authenticatedAt: Date | null
}

/** players by slot */
export type MatchWithPlayers = Match & { players: MatchPlayerView[] }

export type NewMatchPlayer = {
  userId: string
  slot: number
  characterId: string
  serumIds: string[]
  resultReporter: boolean
}

export type CreateMatchData = {
  roomId: string | null
  source: RoomSource
  mode: string
  mapId: string
  simulationVersion: string | null
  configurationHash: string | null
  networkProfile: string
  connectDeadline: Date
  expiresAt: Date
  players: NewMatchPlayer[]
}

/** the states a match can still change from */
export const ACTIVE_MATCH_STATUSES = ['PENDING', 'IN_PROGRESS'] as const satisfies MatchStatus[]

export type FinalMatchStatus = Exclude<MatchStatus, (typeof ACTIVE_MATCH_STATUSES)[number]>

export type AuthenticateResult =
  /** started: this was the last player to pass, so the match is now IN_PROGRESS */
  | { status: 'authenticated'; match: MatchWithPlayers; started: boolean }
  /** no such match, or the player isn't in it */
  | { status: 'not_found' }
  /** the match already ended */
  | { status: 'not_joinable'; match: MatchWithPlayers }

export interface MatchesRepository {
  /** one step: the match (PENDING) and its players */
  create(data: CreateMatchData): Promise<MatchWithPlayers>

  findById(id: string): Promise<MatchWithPlayers | null>

  /** the PENDING or IN_PROGRESS match the player is in (the newest, should there be two) */
  findActiveOf(userId: string): Promise<MatchWithPlayers | null>

  /** the player's newest match, in any status (Last Loadout on the selection screen) */
  findLatestOf(userId: string): Promise<MatchWithPlayers | null>

  /** every PENDING or IN_PROGRESS match, oldest first: their deadlines are set again on boot */
  listActive(): Promise<MatchWithPlayers[]>

  /**
   * atomic: the player passed Photon custom authentication. The first time is kept (a player
   * who drops can pass again). When every player has passed, PENDING -> IN_PROGRESS
   */
  authenticate(matchId: string, userId: string): Promise<AuthenticateResult>

  /**
   * atomic: moves the match to a final status, only if it is in one of `from`. Null when it
   * isn't (or doesn't exist), so a deadline and a result never both end it
   */
  end(
    matchId: string,
    from: MatchStatus[],
    to: FinalMatchStatus,
    reason: string | null,
  ): Promise<MatchWithPlayers | null>
}
