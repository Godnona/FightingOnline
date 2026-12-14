import type { FastifyReply, FastifyRequest } from 'fastify'

import { presentFriend } from '@/http/presenters/social-presenters'
import { makeListFriendsUseCase } from '@/use-cases/factories/make-social-use-cases'

export async function listFriendsController(request: FastifyRequest, reply: FastifyReply) {
  const friends = await makeListFriendsUseCase().execute({ userId: request.getCurrentUserId() })
  return reply.send({ friends: friends.map(presentFriend) })
}
