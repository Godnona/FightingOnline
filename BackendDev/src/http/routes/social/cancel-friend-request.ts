import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { cancelFriendRequestController } from '@/http/controllers/social/cancel-friend-request-controller'
import { verifyAuthHook } from '@/http/middlewares/auth'
import {
  AUTHENTICATED_ERRORS,
  errorResponses,
  VALIDATION_ERRORS,
} from '@/http/schemas/error-schemas'
import { playerIdParamsSchema } from '@/http/schemas/social-schemas'

export async function cancelFriendRequest(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().delete(
    '/friends/requests/:playerId',
    {
      preHandler: [verifyAuthHook],
      schema: {
        tags: ['social'],
        summary: 'Cancel a friend request you sent',
        security: [{ bearerAuth: [] }],
        params: playerIdParamsSchema,
        response: {
          204: z.null().meta({ description: 'Cancelled' }),
          ...errorResponses(AUTHENTICATED_ERRORS, VALIDATION_ERRORS, {
            404: ['FRIEND_REQUEST_NOT_FOUND'],
          }),
        },
      },
    },
    cancelFriendRequestController,
  )
}
