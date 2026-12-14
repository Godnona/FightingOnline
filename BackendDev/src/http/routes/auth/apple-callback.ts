import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { appleCallbackController } from '@/http/controllers/auth/apple-callback-controller'

// apple's id_token in the form is ignored on purpose: the trusted one comes from the code exchange
export const appleCallbackBodySchema = z.object({
  state: z.string().max(4096).optional(),
  code: z.string().max(2048).optional(),
  error: z.string().max(200).optional(),
  // json with the name, only on the first authorization
  user: z.string().max(2048).optional(),
})

export type AppleCallbackBody = z.infer<typeof appleCallbackBodySchema>

export async function appleCallback(app: FastifyInstance) {
  // apple posts an html form. only this route understands that content type
  app.addContentTypeParser(
    'application/x-www-form-urlencoded',
    { parseAs: 'string', bodyLimit: 16 * 1024 },
    (_request, body, done) => {
      done(null, Object.fromEntries(new URLSearchParams(body as string)))
    },
  )

  app.withTypeProvider<ZodTypeProvider>().post(
    '/apple/callback',
    {
      schema: {
        tags: ['auth'],
        summary: 'Apple sends the browser here (not called by the game)',
        description:
          'Redirect URI registered on the Apple Services ID. It finishes the Apple sign-in and sends the browser back to the game. ' +
          'When the sign-in expired (more than 10 minutes) or is invalid, it answers 400 with a small html page.',
        consumes: ['application/x-www-form-urlencoded'],
        body: appleCallbackBodySchema,
        response: {
          303: z.null().meta({ description: 'Back to the return url of the game' }),
        },
      },
    },
    appleCallbackController,
  )
}
