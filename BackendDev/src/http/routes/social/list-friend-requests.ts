import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { listFriendRequestsController } from '@/http/controllers/social/list-friend-requests-controller'
import { verifyAuthHook } from '@/http/middlewares/auth'
import { AUTHENTICATED_ERRORS, errorResponses } from '@/http/schemas/error-schemas'
import { pendingRequestSchema } from '@/http/schemas/social-schemas'

export async function listFriendRequests(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().get(
    '/friends/requests',
    {
      preHandler: [verifyAuthHook],
      schema: {
        tags: ['social'],
        summary: 'Pending friend requests, received and sent',
        description: 'Newest first.',
        security: [{ bearerAuth: [] }],
        response: {
          200: z
            .object({
              incoming: z
                .array(pendingRequestSchema)
                .meta({ description: 'Sent to you: accept or decline' }),
              outgoing: z
                .array(pendingRequestSchema)
                .meta({ description: 'Sent by you: you can cancel them' }),
            })
            .meta({ description: 'The pending requests' }),
          ...errorResponses(AUTHENTICATED_ERRORS),
        },
      },
    },
    listFriendRequestsController,
  )
}
