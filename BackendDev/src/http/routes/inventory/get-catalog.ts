import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'

import { getCatalogController } from '@/http/controllers/inventory/get-catalog-controller'
import { verifyAuthHook } from '@/http/middlewares/auth'
import { AUTHENTICATED_ERRORS, errorResponses } from '@/http/schemas/error-schemas'
import { catalogSchema } from '@/http/schemas/inventory-schemas'

export async function getCatalog(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().get(
    '/catalog',
    {
      preHandler: [verifyAuthHook],
      schema: {
        tags: ['inventory'],
        summary: 'Characters and serums the game can use',
        description: 'Only active ones. The ids are the ones used everywhere else.',
        security: [{ bearerAuth: [] }],
        response: {
          200: catalogSchema.meta({ description: 'The catalog' }),
          ...errorResponses(AUTHENTICATED_ERRORS),
        },
      },
    },
    getCatalogController,
  )
}
