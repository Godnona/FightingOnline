import type { FastifyReply, FastifyRequest } from 'fastify'

import { presentFriend } from '@/http/presenters/social-presenters'
import type { PlayerIdParams } from '@/http/schemas/social-schemas'
import { makeAcceptFriendRequestUseCase } from '@/use-cases/factories/make-social-use-cases'

export async function acceptFriendRequestController(
  request: FastifyRequest<{ Params: PlayerIdParams }>,
  reply: FastifyReply,
) {
  const friend = await makeAcceptFriendRequestUseCase().execute({
    userId: request.getCurrentUserId(),
    playerId: request.params.playerId,
  })
  return reply.send({ friend: presentFriend(friend) })
}
