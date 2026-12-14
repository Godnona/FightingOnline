import type { RoomsRepository } from '@/repositories/rooms-repository'
import { PlayerBusyError } from '@/use-cases/_errors/invite-errors'

/** how long the invited friend has to answer */
export const INVITE_TIMEOUT_MS = 60_000

export type InviteAction = { userId: string; inviteId: string }

/** a player already in a room can't be in an invite too */
export async function ensureNotInRoom(rooms: RoomsRepository, userIds: string[]) {
  for (const userId of userIds) {
    if (await rooms.findOpenOf(userId)) throw new PlayerBusyError(userId)
  }
}
