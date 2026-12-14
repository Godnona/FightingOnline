import { DEFAULT_MAP_ID, GAME_MODES, type GameMode } from '@/lib/game-catalog'
import type { QueueTicket } from '@/repositories/matchmaking-queue'
import type { RoomsRepository, RoomWithMembers } from '@/repositories/rooms-repository'
import type { Deadlines } from '@/services/realtime/deadlines'
import type { RoomEvents } from '@/use-cases/rooms/room-events'
import { createWithFreshCode } from '@/use-cases/rooms/room-rules'

import type { MatchmakingEvents } from './matchmaking-events'

/** how long both players have to accept a match */
export const MATCH_ACCEPT_TIMEOUT_MS = 15_000

export const MATCH_ROOM_NAME = 'Quick match'

/**
 * Two players were paired. They end up in one matchmaking room (a new one, or the room of the
 * one who was looking for a new opponent) and get 15 seconds to accept.
 */
export class MatchPlayersUseCase {
  constructor(
    private readonly rooms: RoomsRepository,
    private readonly deadlines: Deadlines,
    private readonly events: MatchmakingEvents,
    private readonly roomEvents: RoomEvents,
  ) {}

  async execute({
    first,
    second,
  }: {
    /** the one who waited longest */
    first: QueueTicket
    second: QueueTicket
  }): Promise<RoomWithMembers> {
    const room = (await this.reuseRoom(first, second)) ?? (await this.newRoom(first, second))

    const deadline = new Date(Date.now() + MATCH_ACCEPT_TIMEOUT_MS)
    const confirming = await this.rooms.startConfirmation(room.id, deadline)
    if (confirming.status !== 'started') {
      throw new Error(`match room ${room.id} could not start the confirmation`)
    }
    this.deadlines.set(room.id, deadline)

    await this.events.matched(confirming.room)
    await this.roomEvents.state(confirming.room)
    return confirming.room
  }

  /** the player who kept a room after the last opponent left gets the new one in it */
  private async reuseRoom(first: QueueTicket, second: QueueTicket) {
    const holder = first.roomId ? first : second.roomId ? second : null
    if (!holder?.roomId) return null
    const other = holder === first ? second : first
    // both had a room: the other one's empty room closes
    if (other.roomId) await this.rooms.reopen(other.roomId, [other.userId])

    const added = await this.rooms.addMember(holder.roomId, other.userId)
    return added.status === 'joined' ? added.room : null
  }

  private newRoom(first: QueueTicket, second: QueueTicket) {
    const mode = first.mode as GameMode
    return createWithFreshCode(this.rooms, {
      name: MATCH_ROOM_NAME,
      hostId: first.userId,
      mode,
      mapId: DEFAULT_MAP_ID,
      maxPlayers: GAME_MODES[mode].maxPlayers,
      visibility: 'PRIVATE',
      inviteId: null,
      source: 'MATCHMAKING',
      simulationVersion: first.build.simulationVersion,
      configurationHash: first.build.configurationHash,
      members: [{ userId: first.userId }, { userId: second.userId }],
    })
  }
}
