import type { FastifyReply, FastifyRequest } from 'fastify'

import { presentPlayer } from '@/http/presenters/social-presenters'
import type { SearchPlayersQuery } from '@/http/routes/social/search-players'
import { makeSearchPlayersUseCase } from '@/use-cases/factories/make-social-use-cases'

export async function searchPlayersController(
  request: FastifyRequest<{ Querystring: SearchPlayersQuery }>,
  reply: FastifyReply,
) {
  const players = await makeSearchPlayersUseCase().execute({
    userId: request.getCurrentUserId(),
    query: request.query.q,
  })
  return reply.send({ players: players.map(presentPlayer) })
}
