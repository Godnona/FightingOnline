import type { MatchmakingQueue } from '@/repositories/matchmaking-queue'

import type { ReopenMatchRoomUseCase } from './reopen-match-room'

/**
 * The player stops looking for a match, by choice or because they disconnected. A player who
 * was looking from a matchmaking room (after an opponent declined) leaves that room too.
 */
export class LeaveQueueUseCase {
  constructor(
    private readonly queue: MatchmakingQueue,
    private readonly reopen: ReopenMatchRoomUseCase,
  ) {}

  /** left: false when the player was not queued */
  async execute({
    userId,
    reason = 'player_left',
  }: {
    userId: string
    reason?: 'player_left' | 'player_offline'
  }): Promise<{ left: boolean }> {
    const ticket = await this.queue.find(userId)
    const left = await this.queue.leave(userId)
    if (ticket?.roomId) {
      await this.reopen.execute({ roomId: ticket.roomId, removeUserIds: [userId], reason })
    }
    return { left }
  }
}
