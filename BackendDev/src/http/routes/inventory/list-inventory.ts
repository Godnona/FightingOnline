import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { listInventoryController } from '@/http/controllers/inventory/list-inventory-controller'
import { verifyAuthHook } from '@/http/middlewares/auth'
import { AUTHENTICATED_ERRORS, errorResponses } from '@/http/schemas/error-schemas'
import { inventoryItemSchema } from '@/http/schemas/inventory-schemas'

export async function listInventory(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().get(
    '/inventory',
    {
      preHandler: [verifyAuthHook],
      schema: {
        tags: ['inventory'],
        summary: "The signed-in player's items",
        description:
          'Load it after sign-in to sync the inventory. A player always has the starter items (for now, all 5 serums).',
        security: [{ bearerAuth: [] }],
        response: {
          200: z.object({ items: z.array(inventoryItemSchema) }).meta({ description: 'The items' }),
          ...errorResponses(AUTHENTICATED_ERRORS),
        },
      },
    },
    listInventoryController,
  )
}
