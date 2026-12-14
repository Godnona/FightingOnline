import { DEFAULT_MODE, isGameMode } from '@/lib/game-catalog'
import type { RoomsRepository } from '@/repositories/rooms-repository'
import type { BuildVersion } from '@/services/realtime/protocol'
import { PlayerBusyError } from '@/use-cases/_errors/invite-errors'
import {
  AlreadyInQueueError,
  BuildVersionRequiredError,
} from '@/use-cases/_errors/matchmaking-errors'
import { UnknownModeError } from '@/use-cases/_errors/room-errors'
import { presentRoom, type RoomView } from '@/use-cases/rooms/room-events'

import type { Matchmaker } from './matchmaker'

export type JoinQueueResponse =
  { status: 'queued'; mode: string; queuedAt: string } | { status: 'matched'; room: RoomView }

/**
 * Looks for a 1v1 opponent with the same build. If one is waiting, both are matched right away
 * and asked to accept; if not, the player waits in the queue.
 */
export class JoinQueueUseCase {
  constructor(
    private readonly rooms: RoomsRepository,
    private readonly matchmaker: Matchmaker,
  ) {}

  async execute({
    userId,
    build,
    mode = DEFAULT_MODE,
  }: {
    userId: string
    build: BuildVersion | null
    mode?: string
  }): Promise<JoinQueueResponse> {
    if (!build) throw new BuildVersionRequiredError()
    if (!isGameMode(mode)) throw new UnknownModeError(mode)
    if (await this.rooms.findOpenOf(userId)) throw new PlayerBusyError(userId)

    const joinedAt = new Date()
    const result = await this.matchmaker.enqueue({ userId, mode, build, joinedAt, roomId: null })
    if (result.status === 'already_queued') throw new AlreadyInQueueError()
    if (result.status === 'matched') return { status: 'matched', room: presentRoom(result.room) }
    return { status: 'queued', mode, queuedAt: joinedAt.toISOString() }
  }
}
