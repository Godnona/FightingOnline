import { matchmakingQueue, realtimeNotifier, roomDeadlines } from '@/services/websocket-service'
import { AcceptMatchUseCase } from '@/use-cases/matchmaking/accept-match'
import { DeclineMatchUseCase } from '@/use-cases/matchmaking/decline-match'
import { ExpireMatchConfirmationUseCase } from '@/use-cases/matchmaking/expire-match-confirmation'
import { JoinQueueUseCase } from '@/use-cases/matchmaking/join-queue'
import { LeaveQueueUseCase } from '@/use-cases/matchmaking/leave-queue'
import { MatchPlayersUseCase } from '@/use-cases/matchmaking/match-players'
import { Matchmaker } from '@/use-cases/matchmaking/matchmaker'
import { MatchmakingEvents } from '@/use-cases/matchmaking/matchmaking-events'
import { ReopenMatchRoomUseCase } from '@/use-cases/matchmaking/reopen-match-room'
import { RoomEvents } from '@/use-cases/rooms/room-events'

import { makeRoomsRepository } from './make-repositories'

const makeRoomEvents = () => new RoomEvents(realtimeNotifier)
const makeMatchmakingEvents = () => new MatchmakingEvents(realtimeNotifier)

const makeMatchmaker = () =>
  new Matchmaker(
    matchmakingQueue,
    makeRoomsRepository(),
    new MatchPlayersUseCase(
      makeRoomsRepository(),
      roomDeadlines,
      makeMatchmakingEvents(),
      makeRoomEvents(),
    ),
  )

export const makeReopenMatchRoomUseCase = () =>
  new ReopenMatchRoomUseCase(
    makeRoomsRepository(),
    roomDeadlines,
    makeMatchmaker(),
    makeMatchmakingEvents(),
    makeRoomEvents(),
  )

export const makeJoinQueueUseCase = () =>
  new JoinQueueUseCase(makeRoomsRepository(), makeMatchmaker())
export const makeLeaveQueueUseCase = () =>
  new LeaveQueueUseCase(matchmakingQueue, makeReopenMatchRoomUseCase())
export const makeAcceptMatchUseCase = () =>
  new AcceptMatchUseCase(makeRoomsRepository(), roomDeadlines, makeRoomEvents())
export const makeDeclineMatchUseCase = () =>
  new DeclineMatchUseCase(makeRoomsRepository(), makeReopenMatchRoomUseCase())
export const makeExpireMatchConfirmationUseCase = () =>
  new ExpireMatchConfirmationUseCase(makeRoomsRepository(), makeReopenMatchRoomUseCase())

/** leaving a matchmaking room: out of the queue too, and the other player keeps looking */
export const leaveMatchRoom = async (
  roomId: string,
  userId: string,
  reason: 'player_left' | 'player_offline',
) => {
  await matchmakingQueue.leave(userId)
  await makeReopenMatchRoomUseCase().execute({ roomId, removeUserIds: [userId], reason })
}
