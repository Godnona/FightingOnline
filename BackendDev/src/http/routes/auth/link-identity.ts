import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { linkIdentityController } from '@/http/controllers/auth/link-identity-controller'
import { verifyAuthHook } from '@/http/middlewares/auth'
import {
  identityResponseSchema,
  providerNameSchema,
  providerTokenSchema,
  socialProviderParamSchema,
} from '@/http/schemas/auth-schemas'
import {
  AUTHENTICATED_ERRORS,
  errorResponses,
  PROVIDER_ERRORS,
  RATE_LIMIT_ERRORS,
  VALIDATION_ERRORS,
} from '@/http/schemas/error-schemas'
import { authRateLimit } from '@/http/utils/rate-limits'

export const linkIdentityParamsSchema = z.object({ provider: socialProviderParamSchema })
export const linkIdentityBodySchema = z.object({
  token: providerTokenSchema,
  fullName: providerNameSchema.optional(),
})

export type LinkIdentityParams = z.infer<typeof linkIdentityParamsSchema>
export type LinkIdentityBody = z.infer<typeof linkIdentityBodySchema>

export async function linkIdentity(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().post(
    '/identities/:provider',
    {
      preHandler: [verifyAuthHook],
      config: { rateLimit: authRateLimit },
      schema: {
        tags: ['auth'],
        summary: 'Link a Google, Facebook or Apple account to the signed-in player',
        description:
          'Use it after `EMAIL_ALREADY_IN_USE` on a social sign-in, or from the settings screen. ' +
          'Linking the same provider account again is a no-op. One identity per provider.',
        security: [{ bearerAuth: [] }],
        params: linkIdentityParamsSchema,
        body: linkIdentityBodySchema,
        response: {
          200: z.object({ identity: identityResponseSchema }).meta({ description: 'Linked' }),
          ...errorResponses(
            AUTHENTICATED_ERRORS,
            VALIDATION_ERRORS,
            RATE_LIMIT_ERRORS,
            PROVIDER_ERRORS,
            {
              409: ['IDENTITY_ALREADY_LINKED', 'PROVIDER_ALREADY_LINKED', 'EMAIL_ALREADY_IN_USE'],
            },
          ),
        },
      },
    },
    linkIdentityController,
  )
}
