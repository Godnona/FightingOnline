import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { declineFriendRequestController } from '@/http/controllers/social/decline-friend-request-controller'
import { verifyAuthHook } from '@/http/middlewares/auth'
import {
  AUTHENTICATED_ERRORS,
  errorResponses,
  VALIDATION_ERRORS,
} from '@/http/schemas/error-schemas'
import { playerIdParamsSchema } from '@/http/schemas/social-schemas'

export async function declineFriendRequest(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().post(
    '/friends/requests/:playerId/decline',
    {
      preHandler: [verifyAuthHook],
      schema: {
        tags: ['social'],
        summary: 'Decline the friend request of a player',
        description: 'The other player is not told.',
        security: [{ bearerAuth: [] }],
        params: playerIdParamsSchema,
        response: {
          204: z.null().meta({ description: 'Declined' }),
          ...errorResponses(AUTHENTICATED_ERRORS, VALIDATION_ERRORS, {
            404: ['FRIEND_REQUEST_NOT_FOUND'],
          }),
        },
      },
    },
    declineFriendRequestController,
  )
}
