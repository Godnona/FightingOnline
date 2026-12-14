import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { getPlayerProfileController } from '@/http/controllers/profile/get-player-profile-controller'
import { verifyAuthHook } from '@/http/middlewares/auth'
import {
  AUTHENTICATED_ERRORS,
  errorResponses,
  VALIDATION_ERRORS,
} from '@/http/schemas/error-schemas'
import { publicProfileResponseSchema } from '@/http/schemas/profile-schemas'

export const getPlayerProfileParamsSchema = z.object({ playerId: z.uuid() })

export type GetPlayerProfileParams = z.infer<typeof getPlayerProfileParamsSchema>

export async function getPlayerProfile(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().get(
    '/players/:playerId',
    {
      preHandler: [verifyAuthHook],
      schema: {
        tags: ['profile'],
        summary: 'Public profile of another player',
        security: [{ bearerAuth: [] }],
        params: getPlayerProfileParamsSchema,
        response: {
          200: publicProfileResponseSchema.meta({ description: 'Public profile' }),
          ...errorResponses(AUTHENTICATED_ERRORS, VALIDATION_ERRORS, { 404: ['PLAYER_NOT_FOUND'] }),
        },
      },
    },
    getPlayerProfileController,
  )
}
