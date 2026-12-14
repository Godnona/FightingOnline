import type { RoomsRepository, RoomWithMembers } from '@/repositories/rooms-repository'
import type { Presence } from '@/services/realtime/presence'

/** how many joinable rooms the lobby shows at most */
export const LOBBY_ROOMS_LIMIT = 20

export type Lobby = {
  onlinePlayers: number
  /** open public rooms with a free seat, newest first */
  rooms: RoomWithMembers[]
}

/** the basic global lobby: rooms anyone can join, and how many players are online */
export class GetLobbyUseCase {
  constructor(
    private readonly rooms: RoomsRepository,
    private readonly presence: Presence,
  ) {}

  async execute(): Promise<Lobby> {
    const [rooms, onlinePlayers] = await Promise.all([
      this.rooms.listJoinable(LOBBY_ROOMS_LIMIT),
      this.presence.onlineCount(),
    ])
    return { onlinePlayers, rooms }
  }
}
