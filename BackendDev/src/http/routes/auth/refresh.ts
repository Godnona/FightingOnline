import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { refreshController } from '@/http/controllers/auth/refresh-controller'
import {
  deviceInfoSchema,
  refreshTokenSchema,
  sessionResponseSchema,
} from '@/http/schemas/auth-schemas'
import { errorResponses, RATE_LIMIT_ERRORS, VALIDATION_ERRORS } from '@/http/schemas/error-schemas'
import { authRateLimit } from '@/http/utils/rate-limits'

export const refreshBodySchema = z.object({
  refreshToken: refreshTokenSchema,
  deviceInfo: deviceInfoSchema,
})

export type RefreshBody = z.infer<typeof refreshBodySchema>

export async function refresh(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().post(
    '/refresh',
    {
      config: { rateLimit: authRateLimit },
      schema: {
        tags: ['auth'],
        summary: 'Exchange a refresh token for a new token pair (rotation)',
        description:
          'Call it once when a request fails with `ACCESS_TOKEN_EXPIRED`, then repeat the request. ' +
          'Each refresh token works once: always save the new pair. Reusing an old one ends the whole session, ' +
          'so never send two refresh requests in parallel. On `INVALID_REFRESH_TOKEN`, go back to the login screen.',
        body: refreshBodySchema,
        response: {
          200: z.object({ session: sessionResponseSchema }).meta({ description: 'New token pair' }),
          ...errorResponses(VALIDATION_ERRORS, RATE_LIMIT_ERRORS, {
            401: ['INVALID_REFRESH_TOKEN'],
            403: ['ACCOUNT_BANNED'],
          }),
        },
      },
    },
    refreshController,
  )
}
