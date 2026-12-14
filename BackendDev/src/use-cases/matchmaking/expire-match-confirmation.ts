import type { RoomsRepository } from '@/repositories/rooms-repository'

import type { ReopenMatchRoomUseCase } from './reopen-match-room'

/**
 * Runs when the 15 seconds to accept are up: whoever didn't accept is out. Does nothing if the
 * room is no longer confirming (everyone accepted, or it was cancelled) or it isn't due yet.
 */
export class ExpireMatchConfirmationUseCase {
  constructor(
    private readonly rooms: RoomsRepository,
    private readonly reopen: ReopenMatchRoomUseCase,
  ) {}

  async execute({ roomId }: { roomId: string }): Promise<void> {
    const room = await this.rooms.findOpenById(roomId)
    if (room?.phase !== 'CONFIRMING' || !room.acceptDeadline) return
    if (room.acceptDeadline.getTime() > Date.now()) return

    const notAccepted = room.members
      .filter((member) => !member.ready)
      .map((member) => member.player.id)
    await this.reopen.execute({ roomId, removeUserIds: notAccepted, reason: 'timeout' })
  }
}
