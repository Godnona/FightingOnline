import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { logoutController } from '@/http/controllers/auth/logout-controller'
import { refreshTokenSchema } from '@/http/schemas/auth-schemas'
import { errorResponses, RATE_LIMIT_ERRORS, VALIDATION_ERRORS } from '@/http/schemas/error-schemas'
import { authRateLimit } from '@/http/utils/rate-limits'

export const logoutBodySchema = z.object({
  refreshToken: refreshTokenSchema,
})

export type LogoutBody = z.infer<typeof logoutBodySchema>

export async function logout(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().post(
    '/logout',
    {
      config: { rateLimit: authRateLimit },
      schema: {
        tags: ['auth'],
        summary: 'End the session of a refresh token',
        description: 'Always 204, even for an unknown token. Delete the saved tokens afterwards.',
        body: logoutBodySchema,
        response: {
          204: z.null().meta({ description: 'Signed out' }),
          ...errorResponses(VALIDATION_ERRORS, RATE_LIMIT_ERRORS),
        },
      },
    },
    logoutController,
  )
}
