import { logger } from '@/lib/logger'
import { registerInviteHandlers } from '@/http/routes/realtime/handlers/invite-handlers'
import { registerMatchmakingHandlers } from '@/http/routes/realtime/handlers/matchmaking-handlers'
import { registerRoomHandlers } from '@/http/routes/realtime/handlers/room-handlers'
import { type GatewayOptions, RealtimeGateway } from '@/services/realtime/gateway'
import {
  connectionRegistry,
  inviteDeadlines,
  realtimeRouter,
  roomDeadlines,
} from '@/services/websocket-service'

import { makeAuthenticateAccessTokenUseCase } from './make-authenticate-access-token-use-case'
import { makeEndPlayerInvitesUseCase, makeExpireInviteUseCase } from './make-invite-use-cases'
import {
  makeExpireMatchConfirmationUseCase,
  makeLeaveQueueUseCase,
} from './make-matchmaking-use-cases'
import {
  makeGetFriendsPresenceUseCase,
  makePublishPresenceUseCase,
} from './make-presence-use-cases'
import { makeFinalizeRoomSelectionUseCase, makeLeaveRoomUseCase } from './make-room-use-cases'

// once per process: the router and the deadlines are singletons
registerInviteHandlers(realtimeRouter)
registerRoomHandlers(realtimeRouter)
registerMatchmakingHandlers(realtimeRouter)
inviteDeadlines.onDue((inviteId) => {
  makeExpireInviteUseCase()
    .execute({ inviteId })
    .catch((error: unknown) => logger.error({ err: error, inviteId }, 'invite expiry failed'))
})
// one timer per room: the accept window (matchmaking) or the selection; each step checks the phase
roomDeadlines.onDue((roomId) => {
  void (async () => {
    try {
      await makeExpireMatchConfirmationUseCase().execute({ roomId })
      await makeFinalizeRoomSelectionUseCase().execute({ roomId })
    } catch (error) {
      logger.error({ err: error, roomId }, 'room deadline failed')
    }
  })()
})

export function makeRealtimeGateway(options: Partial<GatewayOptions> = {}) {
  const publishPresence = (userId: string) => makePublishPresenceUseCase().execute({ userId })

  return new RealtimeGateway(
    {
      registry: connectionRegistry,
      router: realtimeRouter,
      authenticate: (accessToken) => makeAuthenticateAccessTokenUseCase().execute({ accessToken }),
      onConnected: async (connection) => {
        const friends = await makeGetFriendsPresenceUseCase().execute({
          userId: connection.userId,
        })
        connection.send({ type: 'presence.snapshot', payload: { friends } })
      },
      onOnline: publishPresence,
      onOffline: async (userId) => {
        // a player who leaves can't keep anyone waiting: invites, the queue, a room
        await makeEndPlayerInvitesUseCase().execute({ userId })
        await makeLeaveQueueUseCase().execute({ userId, reason: 'player_offline' })
        await makeLeaveRoomUseCase().execute({ userId, reason: 'player_offline' })
        await publishPresence(userId)
      },
    },
    options,
  )
}
