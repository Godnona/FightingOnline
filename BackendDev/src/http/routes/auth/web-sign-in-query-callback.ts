import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { webSignInQueryCallbackController } from '@/http/controllers/auth/web-sign-in-query-callback-controller'
import { providerNames } from '@/use-cases/auth/web-sign-in/web-sign-in-shared'

/** google and facebook send the browser back with a GET (apple posts a form instead) */
export type QueryCallbackProvider = 'GOOGLE' | 'FACEBOOK'

// the providers also send extras (scope, error_reason, a "#_=_" fragment...): not needed
export const webSignInCallbackQuerySchema = z.object({
  state: z.string().max(4096).optional(),
  code: z.string().max(2048).optional(),
  error: z.string().max(200).optional(),
})

export type WebSignInCallbackQuery = z.infer<typeof webSignInCallbackQuerySchema>

const registeredIn: Record<QueryCallbackProvider, string> = {
  GOOGLE: '"Authorized redirect URIs" of the Google web client',
  FACEBOOK: '"Valid OAuth Redirect URIs" of the Facebook app',
}

/** GET /auth/google/callback and /auth/facebook/callback */
export function webSignInQueryCallback(provider: QueryCallbackProvider) {
  const name = providerNames[provider]

  return async function routes(app: FastifyInstance) {
    app.withTypeProvider<ZodTypeProvider>().get(
      `/${provider.toLowerCase()}/callback`,
      {
        schema: {
          tags: ['auth'],
          summary: `${name} sends the browser here (not called by the game)`,
          description:
            `Listed in ${registeredIn[provider]}. It finishes the ${name} sign-in and sends the browser back to the game. ` +
            'When the sign-in expired (more than 10 minutes) or is invalid, it answers 400 with a small html page.',
          querystring: webSignInCallbackQuerySchema,
          response: {
            303: z.null().meta({ description: 'Back to the return url of the game' }),
          },
        },
      },
      webSignInQueryCallbackController(provider),
    )
  }
}
