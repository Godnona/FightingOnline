import type { FastifyReply, FastifyRequest } from 'fastify'

import { presentSerumKit } from '@/http/presenters/inventory-presenters'
import type { SaveSerumKitBody, SerumKitParams } from '@/http/schemas/inventory-schemas'
import { makeSaveSerumKitUseCase } from '@/use-cases/factories/make-inventory-use-cases'

export async function saveSerumKitController(
  request: FastifyRequest<{ Params: SerumKitParams; Body: SaveSerumKitBody }>,
  reply: FastifyReply,
) {
  const kit = await makeSaveSerumKitUseCase().execute({
    userId: request.getCurrentUserId(),
    kit: request.params.kit,
    serumIds: request.body.serumIds,
  })
  return reply.send({ kit: presentSerumKit(kit) })
}
