import type { RoomsRepository } from '@/repositories/rooms-repository'
import type { Deadlines } from '@/services/realtime/deadlines'
import {
  NotInRoomError,
  NotRoomHostError,
  RoomNotFullError,
  RoomNotWaitingError,
} from '@/use-cases/_errors/room-errors'

import type { RoomEvents } from './room-events'
import { ROOM_SELECTION_TIMEOUT_MS } from './room-rules'

/**
 * The host presses Start: every seat taken, the roster locks (nobody else joins) and both
 * players get 60 seconds, timed by the server, to pick a character and 3 serums.
 */
export class StartRoomSelectionUseCase {
  constructor(
    private readonly rooms: RoomsRepository,
    private readonly deadlines: Deadlines,
    private readonly events: RoomEvents,
  ) {}

  async execute({ userId }: { userId: string }): Promise<void> {
    const room = await this.rooms.findOpenOf(userId)
    if (!room) throw new NotInRoomError()
    // matchmaking rooms have no host controls: they run on their own
    if (room.hostId !== userId || room.source === 'MATCHMAKING') throw new NotRoomHostError()

    const deadline = new Date(Date.now() + ROOM_SELECTION_TIMEOUT_MS)
    const result = await this.rooms.startSelection(room.id, deadline)
    if (result.status === 'not_found') throw new NotInRoomError()
    if (result.status === 'not_waiting') throw new RoomNotWaitingError()
    if (result.status === 'not_full') throw new RoomNotFullError()

    this.deadlines.set(room.id, deadline)
    await this.events.selectionStarted(result.room)
    await this.events.state(result.room)
  }
}
