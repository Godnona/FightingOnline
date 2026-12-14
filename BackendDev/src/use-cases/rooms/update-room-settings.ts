import type { RoomsRepository } from '@/repositories/rooms-repository'
import {
  NotInRoomError,
  NotRoomHostError,
  RoomNotWaitingError,
} from '@/use-cases/_errors/room-errors'

import type { RoomEvents } from './room-events'
import { checkSettings, type RoomVisibilityInput, toVisibility } from './room-rules'

export type UpdateRoomSettingsInput = {
  userId: string
  name?: string
  mode?: string
  mapId?: string
  visibility?: RoomVisibilityInput
}

/** host only, while the room is waiting */
export class UpdateRoomSettingsUseCase {
  constructor(
    private readonly rooms: RoomsRepository,
    private readonly events: RoomEvents,
  ) {}

  async execute({ userId, name, mode, mapId, visibility }: UpdateRoomSettingsInput): Promise<void> {
    const room = await this.rooms.findOpenOf(userId)
    if (!room) throw new NotInRoomError()
    // matchmaking rooms have no host controls: they run on their own
    if (room.hostId !== userId || room.source === 'MATCHMAKING') throw new NotRoomHostError()

    const settings = checkSettings({ mode: mode ?? room.mode, mapId: mapId ?? room.mapId })
    const result = await this.rooms.updateSettings(room.id, {
      ...settings,
      name: name ?? room.name,
      visibility: visibility ? toVisibility(visibility) : room.visibility,
    })
    if (result.status === 'not_found') throw new NotInRoomError()
    if (result.status === 'not_waiting') throw new RoomNotWaitingError()
    await this.events.state(result.room)
  }
}
