import type { MatchmakingQueue, QueueTicket } from '@/repositories/matchmaking-queue'
import type { RoomsRepository, RoomWithMembers } from '@/repositories/rooms-repository'

import type { MatchPlayersUseCase } from './match-players'

export type EnqueueResult =
  { status: 'queued' } | { status: 'already_queued' } | { status: 'matched'; room: RoomWithMembers }

/**
 * Puts a ticket in the queue and pairs it when someone compatible is waiting. Used when a
 * player looks for a match, and when a matchmaking room goes back to looking for an opponent.
 */
export class Matchmaker {
  constructor(
    private readonly queue: MatchmakingQueue,
    private readonly rooms: RoomsRepository,
    private readonly matchPlayers: MatchPlayersUseCase,
  ) {}

  async enqueue(ticket: QueueTicket): Promise<EnqueueResult> {
    // each turn either ends or takes one stale opponent out of the queue, so it always ends
    for (;;) {
      const result = await this.queue.join(ticket)
      if (result.status !== 'matched') return { status: result.status }

      let opponent = result.opponent
      const opponentRoom = await this.rooms.findOpenOf(opponent.userId)
      // the opponent entered another room (invite, code) while waiting: it's dropped
      if (opponentRoom && opponentRoom.id !== opponent.roomId) continue
      // the room it was keeping is gone: a new one will do
      if (opponent.roomId && !opponentRoom) opponent = { ...opponent, roomId: null }

      const room = await this.matchPlayers.execute({ first: opponent, second: result.ticket })
      return { status: 'matched', room }
    }
  }
}
