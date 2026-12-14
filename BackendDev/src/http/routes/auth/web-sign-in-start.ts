import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { webSignInStartController } from '@/http/controllers/auth/web-sign-in-start-controller'
import { errorResponses, RATE_LIMIT_ERRORS, VALIDATION_ERRORS } from '@/http/schemas/error-schemas'
import { authRateLimit } from '@/http/utils/rate-limits'
import type { WebSignInProvider } from '@/lib/oauth/web-sign-in'
import {
  CODE_CHALLENGE_PATTERN,
  providerNames,
} from '@/use-cases/auth/web-sign-in/web-sign-in-shared'

export const webSignInStartQuerySchema = z.object({
  returnUrl: z
    .string()
    .max(512)
    .meta({
      description:
        'Where the player comes back: `http://127.0.0.1:<port>/<path>` on PC, or an allowed app scheme on Android',
      examples: ['http://127.0.0.1:53682/callback'],
    }),
  codeChallenge: z
    .string()
    .regex(CODE_CHALLENGE_PATTERN, 'base64url of the SHA-256 of the code verifier (43 characters)')
    .meta({ description: 'PKCE S256: base64url(sha256(codeVerifier)), no padding' }),
  state: z
    .string()
    .max(256)
    .optional()
    .meta({ description: 'Any value of the game, sent back untouched on the return url' }),
  mockUser: z
    .string()
    .regex(/^[\w.-]{1,64}$/)
    .optional()
    .meta({ description: 'Test mode only (no provider settings yet): who signs in' }),
  mockEmail: z
    .email()
    .max(254)
    .optional()
    .meta({ description: 'Test mode only: the email of that player' }),
  mockGivenName: z
    .string()
    .max(100)
    .optional()
    .meta({ description: 'Test mode, Apple only: the first name Apple would send the first time' }),
  mockFamilyName: z
    .string()
    .max(100)
    .optional()
    .meta({ description: 'Test mode, Apple only: the last name Apple would send the first time' }),
})

export type WebSignInStartQuery = z.infer<typeof webSignInStartQuerySchema>

/** GET /auth/apple/web and /auth/facebook/web */
export function webSignInStart(provider: WebSignInProvider) {
  const path = provider.toLowerCase()
  const name = providerNames[provider]

  return async function routes(app: FastifyInstance) {
    app.withTypeProvider<ZodTypeProvider>().get(
      `/${path}/web`,
      {
        config: { rateLimit: authRateLimit },
        schema: {
          tags: ['auth'],
          summary: `Start ${name} sign-in in the browser`,
          description:
            `For the platforms without a ${name} SDK in the game. Open this url in the system browser (PC) or a Custom Tab (Android). ` +
            `It redirects to ${name}, and at the end the browser goes to \`returnUrl?code=...&state=...\`, ` +
            `or \`returnUrl?error=cancelled|${path}_error|${path}_unavailable&state=...\`. ` +
            `Then send \`code\` and the code verifier to \`POST /auth/${path}/web/token\`. ` +
            `Until the ${name} settings exist on the server, it skips ${name} and returns a test code right away.`,
          querystring: webSignInStartQuerySchema,
          response: {
            302: z.null().meta({
              description: `Redirect to ${name} (or straight to returnUrl in test mode)`,
            }),
            ...errorResponses(VALIDATION_ERRORS, RATE_LIMIT_ERRORS, {
              400: ['INVALID_RETURN_URL'],
              503: ['PROVIDER_NOT_CONFIGURED'],
            }),
          },
        },
      },
      webSignInStartController(provider),
    )
  }
}
