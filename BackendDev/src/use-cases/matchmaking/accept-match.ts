import type { RoomsRepository } from '@/repositories/rooms-repository'
import type { Deadlines } from '@/services/realtime/deadlines'
import {
  MatchAlreadyAcceptedError,
  NoMatchToConfirmError,
} from '@/use-cases/_errors/matchmaking-errors'
import type { RoomEvents } from '@/use-cases/rooms/room-events'
import { ROOM_SELECTION_TIMEOUT_MS } from '@/use-cases/rooms/room-rules'

/** the player accepts the match; when both did, the 60-second selection starts */
export class AcceptMatchUseCase {
  constructor(
    private readonly rooms: RoomsRepository,
    private readonly deadlines: Deadlines,
    private readonly roomEvents: RoomEvents,
  ) {}

  async execute({ userId }: { userId: string }): Promise<{ started: boolean }> {
    const room = await this.rooms.findOpenOf(userId)
    if (room?.source !== 'MATCHMAKING') throw new NoMatchToConfirmError()

    const selectionDeadline = new Date(Date.now() + ROOM_SELECTION_TIMEOUT_MS)
    const result = await this.rooms.acceptMatch(room.id, userId, selectionDeadline)
    if (result.status === 'not_confirming') throw new NoMatchToConfirmError()
    if (result.status === 'already_accepted') throw new MatchAlreadyAcceptedError()

    if (result.started) {
      // replaces the accept timer
      this.deadlines.set(room.id, selectionDeadline)
      await this.roomEvents.selectionStarted(result.room)
    }
    await this.roomEvents.state(result.room)
    return { started: result.started }
  }
}
