import type { FastifyReply, FastifyRequest } from 'fastify'

import { presentPendingRequest } from '@/http/presenters/social-presenters'
import { makeListFriendRequestsUseCase } from '@/use-cases/factories/make-social-use-cases'

export async function listFriendRequestsController(request: FastifyRequest, reply: FastifyReply) {
  const { incoming, outgoing } = await makeListFriendRequestsUseCase().execute({
    userId: request.getCurrentUserId(),
  })
  return reply.send({
    incoming: incoming.map(presentPendingRequest),
    outgoing: outgoing.map(presentPendingRequest),
  })
}
