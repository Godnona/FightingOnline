import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { webSignInTokenController } from '@/http/controllers/auth/web-sign-in-token-controller'
import { deviceInfoSchema, socialAuthResponseSchema } from '@/http/schemas/auth-schemas'
import { errorResponses, RATE_LIMIT_ERRORS, VALIDATION_ERRORS } from '@/http/schemas/error-schemas'
import { authRateLimit } from '@/http/utils/rate-limits'
import type { WebSignInProvider } from '@/lib/oauth/web-sign-in'
import {
  CODE_VERIFIER_PATTERN,
  providerNames,
} from '@/use-cases/auth/web-sign-in/web-sign-in-shared'

export const webSignInTokenBodySchema = z.object({
  code: z
    .string()
    .min(1)
    .max(4096)
    .meta({ description: 'The `code` from the return url. It expires in 2 minutes' }),
  codeVerifier: z
    .string()
    .regex(CODE_VERIFIER_PATTERN, '43 to 128 characters: letters, digits, "-", ".", "_", "~"')
    .meta({ description: 'The PKCE secret the game generated before opening the browser' }),
  deviceInfo: deviceInfoSchema,
})

export type WebSignInTokenBody = z.infer<typeof webSignInTokenBodySchema>

/** POST /auth/apple/web/token and /auth/facebook/web/token */
export function webSignInToken(provider: WebSignInProvider) {
  const path = provider.toLowerCase()

  return async function routes(app: FastifyInstance) {
    app.withTypeProvider<ZodTypeProvider>().post(
      `/${path}/web/token`,
      {
        config: { rateLimit: authRateLimit },
        schema: {
          tags: ['auth'],
          summary: `Finish ${providerNames[provider]} sign-in in the browser: trade the code for a session`,
          description: `Same answer and same rules as \`POST /auth/${path}\`: the first sign-in creates the account, and accounts are never merged by email.`,
          body: webSignInTokenBodySchema,
          response: {
            200: socialAuthResponseSchema,
            ...errorResponses(VALIDATION_ERRORS, RATE_LIMIT_ERRORS, {
              401: ['INVALID_SIGN_IN_CODE', 'INVALID_CREDENTIALS'],
              403: ['ACCOUNT_BANNED'],
              409: ['EMAIL_ALREADY_IN_USE'],
            }),
          },
        },
      },
      webSignInTokenController(provider),
    )
  }
}
