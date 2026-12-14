import type { RoomsRepository } from '@/repositories/rooms-repository'
import type { Deadlines } from '@/services/realtime/deadlines'
import type { RoomEvents } from '@/use-cases/rooms/room-events'

import type { MatchCancelReason, MatchmakingEvents } from './matchmaking-events'
import type { Matchmaker } from './matchmaker'

/**
 * A matched player declined, didn't accept in time, left or disconnected. They are taken out;
 * whoever stays keeps the room, which goes back to looking for an opponent, keeping its place
 * in the queue. The room closes if nobody stays.
 */
export class ReopenMatchRoomUseCase {
  constructor(
    private readonly rooms: RoomsRepository,
    private readonly deadlines: Deadlines,
    private readonly matchmaker: Matchmaker,
    private readonly events: MatchmakingEvents,
    private readonly roomEvents: RoomEvents,
  ) {}

  async execute({
    roomId,
    removeUserIds,
    reason,
  }: {
    roomId: string
    removeUserIds: string[]
    reason: MatchCancelReason
  }): Promise<void> {
    const room = await this.rooms.findOpenById(roomId)
    if (room?.source !== 'MATCHMAKING') return
    const removed = room.members
      .map((member) => member.player.id)
      .filter((id) => removeUserIds.includes(id))
    if (removed.length === 0) return

    const result = await this.rooms.reopen(roomId, removed)
    this.deadlines.clear(roomId)
    // nobody was in a match yet if the room was only looking for an opponent
    const hadMatch = room.phase !== 'WAITING'
    if (hadMatch) await this.events.cancelled(removed, roomId, reason, false)
    if (result.status !== 'reopened') return

    const staying = result.room.members.map((member) => member.player.id)
    if (hadMatch) await this.events.cancelled(staying, roomId, reason, true)
    await this.roomEvents.state(result.room)

    if (!room.simulationVersion || !room.configurationHash) return
    for (const userId of staying) {
      await this.matchmaker.enqueue({
        userId,
        mode: room.mode,
        build: {
          simulationVersion: room.simulationVersion,
          configurationHash: room.configurationHash,
        },
        // queued since the room was made: they keep their place ahead of newcomers
        joinedAt: room.createdAt,
        roomId,
      })
    }
  }
}
