import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { forgotPasswordController } from '@/http/controllers/auth/forgot-password-controller'
import { emailSchema } from '@/http/schemas/auth-schemas'
import { errorResponses, RATE_LIMIT_ERRORS, VALIDATION_ERRORS } from '@/http/schemas/error-schemas'
import { authRateLimit } from '@/http/utils/rate-limits'

export const forgotPasswordBodySchema = z.object({
  email: emailSchema,
})

export type ForgotPasswordBody = z.infer<typeof forgotPasswordBodySchema>

export async function forgotPassword(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().post(
    '/password/forgot',
    {
      config: { rateLimit: authRateLimit },
      schema: {
        tags: ['auth'],
        summary: 'Email a password reset code',
        description:
          'Always 202, so the game cannot tell whether the account exists. The email has a 6 digit code that expires in 30 minutes. ' +
          'Asking again kills the previous code, and at most 5 codes per hour are sent to the same account.',
        body: forgotPasswordBodySchema,
        response: {
          202: z.object({ message: z.string() }).meta({ description: 'Request accepted' }),
          ...errorResponses(VALIDATION_ERRORS, RATE_LIMIT_ERRORS),
        },
      },
    },
    forgotPasswordController,
  )
}
