import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { listFriendsController } from '@/http/controllers/social/list-friends-controller'
import { verifyAuthHook } from '@/http/middlewares/auth'
import { AUTHENTICATED_ERRORS, errorResponses } from '@/http/schemas/error-schemas'
import { friendSchema } from '@/http/schemas/social-schemas'

export async function listFriends(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().get(
    '/friends',
    {
      preHandler: [verifyAuthHook],
      schema: {
        tags: ['social'],
        summary: 'Friends of the signed-in player',
        description:
          'Oldest friendships first, each with its status right now. After that, status changes come through the WebSocket (`presence.update`).',
        security: [{ bearerAuth: [] }],
        response: {
          200: z.object({ friends: z.array(friendSchema) }).meta({ description: 'The friends' }),
          ...errorResponses(AUTHENTICATED_ERRORS),
        },
      },
    },
    listFriendsController,
  )
}
