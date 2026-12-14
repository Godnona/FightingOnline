import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { logoutAllController } from '@/http/controllers/auth/logout-all-controller'
import { verifyAuthHook } from '@/http/middlewares/auth'
import { AUTHENTICATED_ERRORS, errorResponses } from '@/http/schemas/error-schemas'

export async function logoutAll(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().post(
    '/logout-all',
    {
      preHandler: [verifyAuthHook],
      schema: {
        tags: ['auth'],
        summary: 'End every session of the player, on all devices',
        security: [{ bearerAuth: [] }],
        response: {
          204: z.null().meta({ description: 'All sessions ended' }),
          ...errorResponses(AUTHENTICATED_ERRORS),
        },
      },
    },
    logoutAllController,
  )
}
