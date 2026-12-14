import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { sendFriendRequestController } from '@/http/controllers/social/send-friend-request-controller'
import { verifyAuthHook } from '@/http/middlewares/auth'
import {
  AUTHENTICATED_ERRORS,
  errorResponses,
  RATE_LIMIT_ERRORS,
  VALIDATION_ERRORS,
} from '@/http/schemas/error-schemas'
import { playerSummarySchema } from '@/http/schemas/social-schemas'
import { socialRateLimit } from '@/http/utils/rate-limits'

export const sendFriendRequestBodySchema = z.object({
  playerId: z.uuid().meta({ description: 'Who to add, usually from `GET /players/search`' }),
})

export type SendFriendRequestBody = z.infer<typeof sendFriendRequestBodySchema>

export async function sendFriendRequest(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().post(
    '/friends/requests',
    {
      preHandler: [verifyAuthHook],
      config: { rateLimit: socialRateLimit },
      schema: {
        tags: ['social'],
        summary: 'Send a friend request',
        description:
          'If that player had already sent you a request, you become friends right away and `status` is `accepted`. ' +
          'A player can have at most 200 friends.',
        security: [{ bearerAuth: [] }],
        body: sendFriendRequestBodySchema,
        response: {
          200: z
            .object({
              status: z.enum(['requested', 'accepted']),
              player: playerSummarySchema,
            })
            .meta({ description: 'Request sent, or friendship created' }),
          ...errorResponses(AUTHENTICATED_ERRORS, VALIDATION_ERRORS, RATE_LIMIT_ERRORS, {
            400: ['CANNOT_FRIEND_YOURSELF'],
            404: ['PLAYER_NOT_FOUND'],
            409: ['ALREADY_FRIENDS', 'FRIEND_REQUEST_ALREADY_SENT', 'FRIEND_LIMIT_REACHED'],
          }),
        },
      },
    },
    sendFriendRequestController,
  )
}
