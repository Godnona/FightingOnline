import { DEFAULT_MAP_ID, DEFAULT_MODE } from '@/lib/game-catalog'
import type { RoomsRepository } from '@/repositories/rooms-repository'
import type { UsersRepository } from '@/repositories/users-repository'
import { PlayerNotFoundError } from '@/use-cases/_errors/profile-errors'

import { presentRoom, type RoomEvents, type RoomView } from './room-events'
import {
  checkSettings,
  createWithFreshCode,
  defaultRoomName,
  type RoomVisibilityInput,
  toVisibility,
} from './room-rules'

export type CreateRoomInput = {
  userId: string
  name?: string
  mode?: string
  mapId?: string
  visibility?: RoomVisibilityInput
}

/** a player opens a room; friends join it with the code */
export class CreateRoomUseCase {
  constructor(
    private readonly rooms: RoomsRepository,
    private readonly users: UsersRepository,
    private readonly events: RoomEvents,
  ) {}

  async execute({ userId, name, mode, mapId, visibility }: CreateRoomInput): Promise<RoomView> {
    const settings = checkSettings({ mode: mode ?? DEFAULT_MODE, mapId: mapId ?? DEFAULT_MAP_ID })
    const host = await this.users.findById(userId)
    if (!host) throw new PlayerNotFoundError()

    const room = await createWithFreshCode(this.rooms, {
      ...settings,
      name: name ?? defaultRoomName(host.displayName),
      hostId: userId,
      visibility: toVisibility(visibility ?? 'private'),
      inviteId: null,
      members: [{ userId }],
    })
    await this.events.state(room)
    return presentRoom(room)
  }
}
