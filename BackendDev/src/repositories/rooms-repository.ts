import type { Room, RoomSource, RoomVisibility } from '@/generated/prisma/client'

import type { PlayerSummary } from './friends-repository'

export type RoomMemberView = {
  player: PlayerSummary
  characterId: string | null
  serumIds: string[]
  /** while confirming: the match was accepted. During the selection: the pick is locked */
  ready: boolean
  joinedAt: Date
}

/** members in join order: the first one is the oldest */
export type RoomWithMembers = Room & { members: RoomMemberView[] }

export type NewRoomMember = { userId: string }

export type CreateRoomData = {
  code: string
  name: string
  hostId: string
  mode: string
  mapId: string
  maxPlayers: number
  visibility: RoomVisibility
  inviteId: string | null
  members: NewRoomMember[]
  /** CUSTOM when left out */
  source?: RoomSource
  /** matchmaking rooms keep the pair's build */
  simulationVersion?: string | null
  configurationHash?: string | null
}

export type AddMemberResult =
  | { status: 'joined'; room: RoomWithMembers }
  | { status: 'not_found' }
  | { status: 'not_joinable' }
  | { status: 'full' }
  | { status: 'busy' }

export type StartConfirmationResult =
  | { status: 'started'; room: RoomWithMembers }
  | { status: 'not_found' }
  | { status: 'not_waiting' }
  | { status: 'not_full' }

export type AcceptMatchResult =
  /** started: this was the last accept, so the selection began (phase SELECTING) */
  | { status: 'accepted'; room: RoomWithMembers; started: boolean }
  | { status: 'not_confirming' }
  | { status: 'already_accepted' }

export type ReopenResult =
  /** the others stay, back to WAITING with picks cleared; the host passes on if needed */
  | { status: 'reopened'; room: RoomWithMembers }
  /** nobody was left */
  | { status: 'closed'; room: RoomWithMembers }
  | { status: 'not_found' }

export type RoomSettings = {
  name: string
  mode: string
  mapId: string
  maxPlayers: number
  visibility: RoomVisibility
}

export type Pick = { characterId: string | null; serumIds: string[] }

export type JoinRoomResult =
  | { status: 'joined'; room: RoomWithMembers }
  | { status: 'not_found' }
  | { status: 'full' }
  /** the selection has started (or ended): the roster is locked */
  | { status: 'not_joinable' }
  /** the player is already in a room */
  | { status: 'busy' }

export type LeaveRoomResult =
  /**
   * room: as it is now. newHostId: set when the host left and someone took over.
   * selectionCancelled: the room was selecting or locked, and went back to waiting
   */
  | { status: 'left'; room: RoomWithMembers; newHostId: string | null; selectionCancelled: boolean }
  /** the last player left, so the room closed */
  | { status: 'closed'; room: RoomWithMembers }
  | { status: 'not_member' }

export type UpdateSettingsResult =
  { status: 'updated'; room: RoomWithMembers } | { status: 'not_found' } | { status: 'not_waiting' }

export type StartSelectionResult =
  | { status: 'started'; room: RoomWithMembers }
  | { status: 'not_found' }
  | { status: 'not_waiting' }
  /** every seat must be taken to start */
  | { status: 'not_full' }

export type UpdatePickResult =
  | { status: 'updated'; room: RoomWithMembers }
  | { status: 'not_selecting' }
  | { status: 'already_ready' }

export type MarkReadyResult =
  /** locked: this was the last player to be ready, so the room is now LOCKED */
  | { status: 'ready'; room: RoomWithMembers; locked: boolean }
  | { status: 'not_selecting' }
  | { status: 'already_ready' }
  /** a character is needed (serums are optional) */
  | { status: 'incomplete' }

export interface RoomsRepository {
  /**
   * one step: the room (phase WAITING) and its members. Throws UniqueConstraintError on
   * `code` (try another) or on `userId` (a member is already in a room)
   */
  create(data: CreateRoomData): Promise<RoomWithMembers>

  findOpenById(id: string): Promise<RoomWithMembers | null>

  findOpenByCode(code: string): Promise<RoomWithMembers | null>

  /** the room the player is in */
  findOpenOf(userId: string): Promise<RoomWithMembers | null>

  /**
   * atomic: the room is locked while the seat is checked. Only WAITING rooms take players, and
   * matchmaking rooms are never joined by code
   */
  join(code: string, userId: string): Promise<JoinRoomResult>

  /** matchmaking puts a paired player into a WAITING room that has a free seat */
  addMember(roomId: string, userId: string): Promise<AddMemberResult>

  /** matchmaking: WAITING and full -> CONFIRMING until `deadline`, accepts cleared */
  startConfirmation(roomId: string, deadline: Date): Promise<StartConfirmationResult>

  /** the player accepts the match; the last accept starts the selection until `selectionDeadline` */
  acceptMatch(roomId: string, userId: string, selectionDeadline: Date): Promise<AcceptMatchResult>

  /**
   * Takes `userIds` out and puts the room back to WAITING (picks, accepts and deadlines
   * cleared). Closes it when nobody is left. Used when a match is declined, not accepted in
   * time, or left
   */
  reopen(roomId: string, userIds: string[]): Promise<ReopenResult>

  /**
   * atomic: passes the host to the oldest member, or closes the room when nobody is left. A
   * selection in progress (or locked) is cancelled: back to WAITING, picks cleared
   */
  leave(roomId: string, userId: string): Promise<LeaveRoomResult>

  /** only while WAITING */
  updateSettings(roomId: string, settings: RoomSettings): Promise<UpdateSettingsResult>

  /** WAITING and full -> SELECTING until `deadline`, with every pick cleared */
  startSelection(roomId: string, deadline: Date): Promise<StartSelectionResult>

  /** replaces the player's pick while SELECTING and not ready yet */
  updatePick(roomId: string, userId: string, pick: Pick): Promise<UpdatePickResult>

  /** confirms the player's pick (needs a character; serums are optional). The last one locks the room */
  markReady(roomId: string, userId: string): Promise<MarkReadyResult>

  /**
   * The selection timed out: SELECTING -> LOCKED in one step, with `picks` (by user id) as the
   * final pick of every player who wasn't ready. Null if the room is no longer selecting.
   */
  lockSelection(roomId: string, picks: Record<string, Pick>): Promise<RoomWithMembers | null>

  /** open public WAITING rooms with a free seat, newest first */
  listJoinable(limit: number): Promise<RoomWithMembers[]>
}
