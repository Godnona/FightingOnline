import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'

import { getLobbyController } from '@/http/controllers/lobby/get-lobby-controller'
import { verifyAuthHook } from '@/http/middlewares/auth'
import { AUTHENTICATED_ERRORS, errorResponses } from '@/http/schemas/error-schemas'
import { lobbySchema } from '@/http/schemas/lobby-schemas'

export async function getLobby(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().get(
    '/lobby',
    {
      preHandler: [verifyAuthHook],
      schema: {
        tags: ['lobby'],
        summary: 'Open rooms and players online',
        description:
          'Public rooms with a free seat and how many players are connected. Join a room with its `code` in the WebSocket `room.join` message. Refresh it while the lobby screen is open (every few seconds is fine).',
        security: [{ bearerAuth: [] }],
        response: {
          200: lobbySchema.meta({ description: 'The lobby' }),
          ...errorResponses(AUTHENTICATED_ERRORS),
        },
      },
    },
    getLobbyController,
  )
}
