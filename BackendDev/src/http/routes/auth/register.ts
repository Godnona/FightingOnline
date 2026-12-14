import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { registerController } from '@/http/controllers/auth/register-controller'
import {
  authResponseSchema,
  deviceInfoSchema,
  displayNameSchema,
  emailSchema,
  newPasswordSchema,
} from '@/http/schemas/auth-schemas'
import { errorResponses, RATE_LIMIT_ERRORS, VALIDATION_ERRORS } from '@/http/schemas/error-schemas'
import { authRateLimit } from '@/http/utils/rate-limits'

export const registerBodySchema = z.object({
  email: emailSchema,
  password: newPasswordSchema,
  displayName: displayNameSchema.optional(),
  deviceInfo: deviceInfoSchema,
})

export type RegisterBody = z.infer<typeof registerBodySchema>

export async function register(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().post(
    '/register',
    {
      config: { rateLimit: authRateLimit },
      schema: {
        tags: ['auth'],
        summary: 'Create an account with email and password',
        description:
          'Signs the player in right away. Without `displayName`, a name like `Player482913` is generated.',
        body: registerBodySchema,
        response: {
          201: authResponseSchema,
          ...errorResponses(VALIDATION_ERRORS, RATE_LIMIT_ERRORS, {
            409: ['EMAIL_ALREADY_IN_USE', 'DISPLAY_NAME_TAKEN'],
          }),
        },
      },
    },
    registerController,
  )
}
