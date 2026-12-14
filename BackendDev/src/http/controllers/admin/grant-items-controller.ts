import type { FastifyReply, FastifyRequest } from 'fastify'

import { presentInventoryItem } from '@/http/presenters/inventory-presenters'
import type { GrantItemsBody, GrantItemsParams } from '@/http/schemas/inventory-schemas'
import { makeGrantItemsUseCase } from '@/use-cases/factories/make-inventory-use-cases'

export async function grantItemsController(
  request: FastifyRequest<{ Params: GrantItemsParams; Body: GrantItemsBody }>,
  reply: FastifyReply,
) {
  const adminId = request.getCurrentUserId()
  const { playerId } = request.params
  const { granted, inventory } = await makeGrantItemsUseCase().execute({
    playerId,
    serumIds: request.body.serumIds,
  })

  request.log.info(
    { adminId, playerId, granted: granted.map((item) => item.itemId) },
    'items granted',
  )
  return reply.send({
    granted: granted.map(presentInventoryItem),
    items: inventory.map(presentInventoryItem),
  })
}
