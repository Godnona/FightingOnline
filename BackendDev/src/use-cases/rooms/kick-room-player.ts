import type { RoomsRepository } from '@/repositories/rooms-repository'
import type { Deadlines } from '@/services/realtime/deadlines'
import {
  CannotKickYourselfError,
  NotInRoomError,
  NotRoomHostError,
  PlayerNotInRoomError,
} from '@/use-cases/_errors/room-errors'

import type { RoomEvents } from './room-events'

/** host only: takes another player out of the room (a selection in progress is cancelled) */
export class KickRoomPlayerUseCase {
  constructor(
    private readonly rooms: RoomsRepository,
    private readonly deadlines: Deadlines,
    private readonly events: RoomEvents,
  ) {}

  async execute({ userId, playerId }: { userId: string; playerId: string }): Promise<void> {
    if (userId === playerId) throw new CannotKickYourselfError()
    const room = await this.rooms.findOpenOf(userId)
    if (!room) throw new NotInRoomError()
    // matchmaking rooms have no host controls: they run on their own
    if (room.hostId !== userId || room.source === 'MATCHMAKING') throw new NotRoomHostError()

    const result = await this.rooms.leave(room.id, playerId)
    if (result.status === 'not_member') throw new PlayerNotInRoomError()

    await this.events.kicked(playerId, room.id)
    if (result.status === 'left') {
      if (result.selectionCancelled) {
        this.deadlines.clear(room.id)
        await this.events.selectionCancelled(result.room, 'player_kicked')
      }
      await this.events.state(result.room)
    }
  }
}
