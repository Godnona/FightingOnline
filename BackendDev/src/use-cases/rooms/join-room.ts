import type { RoomsRepository } from '@/repositories/rooms-repository'
import {
  AlreadyInRoomError,
  RoomFullError,
  RoomNotFoundError,
  RoomNotJoinableError,
} from '@/use-cases/_errors/room-errors'

import { presentRoom, type RoomEvents, type RoomView } from './room-events'

export class JoinRoomUseCase {
  constructor(
    private readonly rooms: RoomsRepository,
    private readonly events: RoomEvents,
  ) {}

  async execute({ userId, code }: { userId: string; code: string }): Promise<RoomView> {
    // codes are shown in capitals; typing them in lower case still works
    const result = await this.rooms.join(code.trim().toUpperCase(), userId)
    if (result.status === 'not_found') throw new RoomNotFoundError()
    if (result.status === 'not_joinable') throw new RoomNotJoinableError()
    if (result.status === 'full') throw new RoomFullError()
    if (result.status === 'busy') throw new AlreadyInRoomError()

    await this.events.state(result.room)
    return presentRoom(result.room)
  }
}
