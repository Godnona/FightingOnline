import type { RoomsRepository } from '@/repositories/rooms-repository'
import type { Deadlines } from '@/services/realtime/deadlines'

import type { RoomEvents } from './room-events'

export type LeaveReason = 'player_left' | 'player_offline'

/** what happens when someone leaves a matchmaking room (the other player keeps looking) */
export type MatchRoomExit = (roomId: string, userId: string, reason: LeaveReason) => Promise<void>

/**
 * Leaves the player's room, by choice or because their last connection closed. The host
 * passes to the oldest member; the last one out closes the room. A selection in progress is
 * cancelled and the room goes back to waiting, where someone else can join.
 */
export class LeaveRoomUseCase {
  constructor(
    private readonly rooms: RoomsRepository,
    private readonly deadlines: Deadlines,
    private readonly events: RoomEvents,
    private readonly leaveMatchRoom?: MatchRoomExit,
  ) {}

  /** left: false when the player was in no room */
  async execute({
    userId,
    reason = 'player_left',
  }: {
    userId: string
    reason?: LeaveReason
  }): Promise<{ left: boolean }> {
    const room = await this.rooms.findOpenOf(userId)
    if (!room) return { left: false }

    if (room.source === 'MATCHMAKING' && this.leaveMatchRoom) {
      await this.leaveMatchRoom(room.id, userId, reason)
      return { left: true }
    }

    const result = await this.rooms.leave(room.id, userId)
    if (result.status === 'not_member') return { left: false }

    if (result.status === 'closed' || result.selectionCancelled) this.deadlines.clear(room.id)
    if (result.status === 'left') {
      if (result.selectionCancelled) await this.events.selectionCancelled(result.room, reason)
      await this.events.state(result.room)
    }
    return { left: true }
  }
}
