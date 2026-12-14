import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { socialLoginController } from '@/http/controllers/auth/social-login-controller'
import {
  deviceInfoSchema,
  providerNameSchema,
  providerTokenSchema,
  socialAuthResponseSchema,
} from '@/http/schemas/auth-schemas'
import {
  errorResponses,
  PROVIDER_ERRORS,
  RATE_LIMIT_ERRORS,
  VALIDATION_ERRORS,
} from '@/http/schemas/error-schemas'
import { authRateLimit } from '@/http/utils/rate-limits'
import type { SocialProvider } from '@/lib/oauth/social-token-verifier'

export const socialLoginBodySchema = z.object({
  token: providerTokenSchema,
  deviceInfo: deviceInfoSchema,
})

export const appleLoginBodySchema = socialLoginBodySchema.extend({
  fullName: providerNameSchema.optional(),
})

// the apple body is a superset, so one type serves the three routes
export type SocialLoginBody = z.infer<typeof appleLoginBodySchema>

const routes: ReadonlyArray<{
  path: string
  provider: SocialProvider
  summary: string
  body: typeof socialLoginBodySchema | typeof appleLoginBodySchema
}> = [
  {
    path: '/google',
    provider: 'GOOGLE',
    summary: 'Sign in with a Google ID token',
    body: socialLoginBodySchema,
  },
  {
    path: '/facebook',
    provider: 'FACEBOOK',
    summary: 'Sign in with a Facebook access token or Limited Login token',
    body: socialLoginBodySchema,
  },
  {
    path: '/apple',
    provider: 'APPLE',
    summary: 'Sign in with an Apple identity token (iOS)',
    body: appleLoginBodySchema,
  },
]

export async function socialLogin(app: FastifyInstance) {
  for (const { path, provider, summary, body } of routes) {
    app.withTypeProvider<ZodTypeProvider>().post(
      path,
      {
        config: { rateLimit: authRateLimit },
        schema: {
          tags: ['auth'],
          summary,
          description:
            'Creates the account on the first sign-in (`isNewUser: true`) and returns the same player afterwards. ' +
            'Accounts are never merged by email: `EMAIL_ALREADY_IN_USE` means the email belongs to another account, ' +
            'so the player signs in to it and links this provider from `/auth/identities/{provider}`.',
          body,
          response: {
            200: socialAuthResponseSchema,
            ...errorResponses(VALIDATION_ERRORS, RATE_LIMIT_ERRORS, PROVIDER_ERRORS, {
              401: ['INVALID_CREDENTIALS'],
              403: ['ACCOUNT_BANNED'],
              409: ['EMAIL_ALREADY_IN_USE'],
            }),
          },
        },
      },
      socialLoginController(provider),
    )
  }
}
