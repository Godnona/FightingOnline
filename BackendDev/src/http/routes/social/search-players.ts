import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { searchPlayersController } from '@/http/controllers/social/search-players-controller'
import { verifyAuthHook } from '@/http/middlewares/auth'
import {
  AUTHENTICATED_ERRORS,
  errorResponses,
  RATE_LIMIT_ERRORS,
  VALIDATION_ERRORS,
} from '@/http/schemas/error-schemas'
import { playerSummarySchema } from '@/http/schemas/social-schemas'
import { socialRateLimit } from '@/http/utils/rate-limits'

export const searchPlayersQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .regex(/^\w{1,16}$/, 'Letters, digits and _ only, up to 16 characters')
    .meta({ description: 'The start of the display name, not case sensitive', examples: ['rx9'] }),
})

export type SearchPlayersQuery = z.infer<typeof searchPlayersQuerySchema>

export async function searchPlayers(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().get(
    '/players/search',
    {
      preHandler: [verifyAuthHook],
      config: { rateLimit: socialRateLimit },
      schema: {
        tags: ['social'],
        summary: 'Find players by the start of their display name',
        description:
          'Up to 20 players, sorted by name. The signed-in player, banned and deleted players are left out.',
        security: [{ bearerAuth: [] }],
        querystring: searchPlayersQuerySchema,
        response: {
          200: z
            .object({ players: z.array(playerSummarySchema) })
            .meta({ description: 'Matching players' }),
          ...errorResponses(AUTHENTICATED_ERRORS, VALIDATION_ERRORS, RATE_LIMIT_ERRORS),
        },
      },
    },
    searchPlayersController,
  )
}
