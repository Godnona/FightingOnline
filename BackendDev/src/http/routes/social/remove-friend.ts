import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { removeFriendController } from '@/http/controllers/social/remove-friend-controller'
import { verifyAuthHook } from '@/http/middlewares/auth'
import {
  AUTHENTICATED_ERRORS,
  errorResponses,
  VALIDATION_ERRORS,
} from '@/http/schemas/error-schemas'
import { playerIdParamsSchema } from '@/http/schemas/social-schemas'

export async function removeFriend(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().delete(
    '/friends/:playerId',
    {
      preHandler: [verifyAuthHook],
      schema: {
        tags: ['social'],
        summary: 'Remove a friend',
        description: 'Removes the friendship for both players.',
        security: [{ bearerAuth: [] }],
        params: playerIdParamsSchema,
        response: {
          204: z.null().meta({ description: 'Removed' }),
          ...errorResponses(AUTHENTICATED_ERRORS, VALIDATION_ERRORS, { 404: ['NOT_FRIENDS'] }),
        },
      },
    },
    removeFriendController,
  )
}
