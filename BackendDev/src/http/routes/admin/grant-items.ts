import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { grantItemsController } from '@/http/controllers/admin/grant-items-controller'
import { verifyAuthHook } from '@/http/middlewares/auth'
import { requireCan } from '@/http/middlewares/casl'
import {
  AUTHENTICATED_ERRORS,
  errorResponses,
  VALIDATION_ERRORS,
} from '@/http/schemas/error-schemas'
import {
  grantItemsBodySchema,
  grantItemsParamsSchema,
  inventoryItemSchema,
} from '@/http/schemas/inventory-schemas'

export async function grantItems(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().post(
    '/players/:playerId/inventory',
    {
      preHandler: [verifyAuthHook, requireCan('create', 'Inventory')],
      schema: {
        tags: ['admin'],
        summary: 'Give serums to a player (admins only)',
        description:
          'Serums the player already owns are skipped, so sending the same request again never duplicates anything.',
        security: [{ bearerAuth: [] }],
        params: grantItemsParamsSchema,
        body: grantItemsBodySchema,
        response: {
          200: z
            .object({
              granted: z.array(inventoryItemSchema).meta({ description: 'Only the new items' }),
              items: z.array(inventoryItemSchema).meta({ description: 'The whole inventory now' }),
            })
            .meta({ description: 'Granted' }),
          ...errorResponses(AUTHENTICATED_ERRORS, VALIDATION_ERRORS, {
            400: ['UNKNOWN_SERUM'],
            403: ['FORBIDDEN'],
            404: ['PLAYER_NOT_FOUND'],
          }),
        },
      },
    },
    grantItemsController,
  )
}
