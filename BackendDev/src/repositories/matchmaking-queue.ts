import type { BuildVersion } from '@/services/realtime/protocol'

export type QueueTicket = {
  userId: string
  mode: string
  /** only players with the same simulation and configuration are paired */
  build: BuildVersion
  /** the queue is first come, first served by this time */
  joinedAt: Date
  /**
   * a matchmaking room the player is already in, looking for a new opponent after the last
   * one declined or left. The next opponent joins this room
   */
  roomId: string | null
}

export type JoinQueueResult =
  | { status: 'queued'; ticket: QueueTicket }
  | { status: 'already_queued' }
  /** paired on the spot: the opponent left the queue in the same step. opponent waited longer */
  | { status: 'matched'; ticket: QueueTicket; opponent: QueueTicket }

/**
 * The 1v1 queue. In memory while there is one instance; Redis when there are more. join is one
 * atomic step, so a waiting player is never paired twice.
 */
export interface MatchmakingQueue {
  /** pairs with the longest-waiting compatible player (same mode and build), or waits */
  join(ticket: QueueTicket): Promise<JoinQueueResult>

  /** false when the player was not queued */
  leave(userId: string): Promise<boolean>

  find(userId: string): Promise<QueueTicket | null>
}
