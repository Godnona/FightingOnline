import type { FastifyReply, FastifyRequest } from 'fastify'

import { presentInventoryItem } from '@/http/presenters/inventory-presenters'
import { makeListInventoryUseCase } from '@/use-cases/factories/make-inventory-use-cases'

export async function listInventoryController(request: FastifyRequest, reply: FastifyReply) {
  const items = await makeListInventoryUseCase().execute({ userId: request.getCurrentUserId() })
  return reply.send({ items: items.map(presentInventoryItem) })
}
