import type { RoomsRepository } from '@/repositories/rooms-repository'
import { NoMatchToConfirmError } from '@/use-cases/_errors/matchmaking-errors'

import type { ReopenMatchRoomUseCase } from './reopen-match-room'

/** the player says no to the match: out of the room, the other one keeps looking */
export class DeclineMatchUseCase {
  constructor(
    private readonly rooms: RoomsRepository,
    private readonly reopen: ReopenMatchRoomUseCase,
  ) {}

  async execute({ userId }: { userId: string }): Promise<void> {
    const room = await this.rooms.findOpenOf(userId)
    if (room?.source !== 'MATCHMAKING' || room.phase !== 'CONFIRMING') {
      throw new NoMatchToConfirmError()
    }
    await this.reopen.execute({ roomId: room.id, removeUserIds: [userId], reason: 'declined' })
  }
}
