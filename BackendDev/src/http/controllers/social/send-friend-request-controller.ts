import type { FastifyReply, FastifyRequest } from 'fastify'

import { presentPlayer } from '@/http/presenters/social-presenters'
import type { SendFriendRequestBody } from '@/http/routes/social/send-friend-request'
import { makeSendFriendRequestUseCase } from '@/use-cases/factories/make-social-use-cases'

export async function sendFriendRequestController(
  request: FastifyRequest<{ Body: SendFriendRequestBody }>,
  reply: FastifyReply,
) {
  const { status, player } = await makeSendFriendRequestUseCase().execute({
    userId: request.getCurrentUserId(),
    playerId: request.body.playerId,
  })
  return reply.send({ status, player: presentPlayer(player) })
}
