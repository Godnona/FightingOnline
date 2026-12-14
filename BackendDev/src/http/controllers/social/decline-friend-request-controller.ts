import type { FastifyReply, FastifyRequest } from 'fastify'

import type { PlayerIdParams } from '@/http/schemas/social-schemas'
import { makeDeclineFriendRequestUseCase } from '@/use-cases/factories/make-social-use-cases'

export async function declineFriendRequestController(
  request: FastifyRequest<{ Params: PlayerIdParams }>,
  reply: FastifyReply,
) {
  await makeDeclineFriendRequestUseCase().execute({
    userId: request.getCurrentUserId(),
    playerId: request.params.playerId,
  })
  return reply.status(204).send(null)
}
