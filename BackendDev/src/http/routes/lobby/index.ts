import type { FastifyInstance } from 'fastify'

import { getLobby } from './get-lobby'

export async function lobbyRoutes(app: FastifyInstance) {
  await app.register(getLobby)
}
