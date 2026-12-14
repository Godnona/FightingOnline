import type { FastifyReply, FastifyRequest } from 'fastify'

import { presentSerumKits } from '@/http/presenters/inventory-presenters'
import { makeGetSerumKitsUseCase } from '@/use-cases/factories/make-inventory-use-cases'

export async function getSerumKitsController(request: FastifyRequest, reply: FastifyReply) {
  const kits = await makeGetSerumKitsUseCase().execute({ userId: request.getCurrentUserId() })
  return reply.send(presentSerumKits(kits))
}
