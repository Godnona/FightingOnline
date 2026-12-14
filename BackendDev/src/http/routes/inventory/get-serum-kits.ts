import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'

import { getSerumKitsController } from '@/http/controllers/inventory/get-serum-kits-controller'
import { verifyAuthHook } from '@/http/middlewares/auth'
import { AUTHENTICATED_ERRORS, errorResponses } from '@/http/schemas/error-schemas'
import { serumKitsSchema } from '@/http/schemas/inventory-schemas'

export async function getSerumKits(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().get(
    '/kits',
    {
      preHandler: [verifyAuthHook],
      schema: {
        tags: ['inventory'],
        summary: 'Quick-select boxes: Last Loadout, Kit 1 and Kit 2',
        description:
          'Kits belong to the account, for any character. Last Loadout is what the player took into their last match.',
        security: [{ bearerAuth: [] }],
        response: {
          200: serumKitsSchema.meta({ description: 'The kits and the last loadout' }),
          ...errorResponses(AUTHENTICATED_ERRORS),
        },
      },
    },
    getSerumKitsController,
  )
}
