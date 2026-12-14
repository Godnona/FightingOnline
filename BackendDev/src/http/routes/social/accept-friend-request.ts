import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { acceptFriendRequestController } from '@/http/controllers/social/accept-friend-request-controller'
import { verifyAuthHook } from '@/http/middlewares/auth'
import {
  AUTHENTICATED_ERRORS,
  errorResponses,
  VALIDATION_ERRORS,
} from '@/http/schemas/error-schemas'
import { friendSchema, playerIdParamsSchema } from '@/http/schemas/social-schemas'

export async function acceptFriendRequest(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().post(
    '/friends/requests/:playerId/accept',
    {
      preHandler: [verifyAuthHook],
      schema: {
        tags: ['social'],
        summary: 'Accept the friend request of a player',
        security: [{ bearerAuth: [] }],
        params: playerIdParamsSchema,
        response: {
          200: z.object({ friend: friendSchema }).meta({ description: 'You are friends now' }),
          ...errorResponses(AUTHENTICATED_ERRORS, VALIDATION_ERRORS, {
            404: ['FRIEND_REQUEST_NOT_FOUND'],
            409: ['FRIEND_LIMIT_REACHED'],
          }),
        },
      },
    },
    acceptFriendRequestController,
  )
}
