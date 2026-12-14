import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { loginController } from '@/http/controllers/auth/login-controller'
import {
  authResponseSchema,
  currentPasswordSchema,
  deviceInfoSchema,
  emailSchema,
} from '@/http/schemas/auth-schemas'
import { errorResponses, RATE_LIMIT_ERRORS, VALIDATION_ERRORS } from '@/http/schemas/error-schemas'
import { authRateLimit } from '@/http/utils/rate-limits'

export const loginBodySchema = z.object({
  email: emailSchema,
  password: currentPasswordSchema,
  deviceInfo: deviceInfoSchema,
})

export type LoginBody = z.infer<typeof loginBodySchema>

export async function login(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().post(
    '/login',
    {
      config: { rateLimit: authRateLimit },
      schema: {
        tags: ['auth'],
        summary: 'Sign in with email and password',
        description: 'Wrong email and wrong password give the same error on purpose.',
        body: loginBodySchema,
        response: {
          200: authResponseSchema,
          ...errorResponses(VALIDATION_ERRORS, RATE_LIMIT_ERRORS, {
            401: ['INVALID_CREDENTIALS'],
            403: ['ACCOUNT_BANNED'],
          }),
        },
      },
    },
    loginController,
  )
}
