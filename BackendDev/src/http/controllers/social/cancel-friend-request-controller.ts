import type { FastifyReply, FastifyRequest } from 'fastify'

import type { PlayerIdParams } from '@/http/schemas/social-schemas'
import { makeCancelFriendRequestUseCase } from '@/use-cases/factories/make-social-use-cases'

export async function cancelFriendRequestController(
  request: FastifyRequest<{ Params: PlayerIdParams }>,
  reply: FastifyReply,
) {
  await makeCancelFriendRequestUseCase().execute({
    userId: request.getCurrentUserId(),
    playerId: request.params.playerId,
  })
  return reply.status(204).send(null)
}
