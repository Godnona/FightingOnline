import type { RoomsRepository } from '@/repositories/rooms-repository'
import type { Deadlines } from '@/services/realtime/deadlines'
import { NotInRoomError } from '@/use-cases/_errors/room-errors'
import {
  SelectionConfirmedError,
  SelectionIncompleteError,
  SelectionNotOpenError,
} from '@/use-cases/_errors/selection-errors'

import type { RoomEvents } from './room-events'

/**
 * "Ready": confirms and locks the player's pick (a character and 0 to 3 serums). When the last
 * player is ready, the selection is over: picks are final and both go to the loading scene.
 */
export class ConfirmRoomSelectionUseCase {
  constructor(
    private readonly rooms: RoomsRepository,
    private readonly deadlines: Deadlines,
    private readonly events: RoomEvents,
  ) {}

  async execute({ userId }: { userId: string }): Promise<{ locked: boolean }> {
    const room = await this.rooms.findOpenOf(userId)
    if (!room) throw new NotInRoomError()

    const result = await this.rooms.markReady(room.id, userId)
    if (result.status === 'not_selecting') throw new SelectionNotOpenError()
    if (result.status === 'already_ready') throw new SelectionConfirmedError()
    if (result.status === 'incomplete') throw new SelectionIncompleteError()

    if (result.locked) {
      this.deadlines.clear(room.id)
      await this.events.selectionLocked(result.room)
    }
    await this.events.state(result.room)
    return { locked: result.locked }
  }
}
