import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { saveSerumKitController } from '@/http/controllers/inventory/save-serum-kit-controller'
import { verifyAuthHook } from '@/http/middlewares/auth'
import {
  AUTHENTICATED_ERRORS,
  errorResponses,
  VALIDATION_ERRORS,
} from '@/http/schemas/error-schemas'
import {
  saveSerumKitBodySchema,
  serumKitParamsSchema,
  serumKitSchema,
} from '@/http/schemas/inventory-schemas'

export async function saveSerumKit(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().put(
    '/kits/:kit',
    {
      preHandler: [verifyAuthHook],
      schema: {
        tags: ['inventory'],
        summary: 'Save Kit 1 or Kit 2',
        description:
          'Replaces the kit. 0 to 3 active serums the player owns; a serum may repeat, and an empty list clears the kit.',
        security: [{ bearerAuth: [] }],
        params: serumKitParamsSchema,
        body: saveSerumKitBodySchema,
        response: {
          200: z.object({ kit: serumKitSchema }).meta({ description: 'Saved' }),
          ...errorResponses(AUTHENTICATED_ERRORS, VALIDATION_ERRORS, {
            400: ['UNKNOWN_SERUM'],
            403: ['SERUM_NOT_OWNED'],
          }),
        },
      },
    },
    saveSerumKitController,
  )
}
