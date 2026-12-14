import type { FastifyReply, FastifyRequest } from 'fastify'

import { presentCatalogEntry } from '@/http/presenters/inventory-presenters'
import { makeGetCatalogUseCase } from '@/use-cases/factories/make-inventory-use-cases'

export async function getCatalogController(_request: FastifyRequest, reply: FastifyReply) {
  const { characters, serums } = await makeGetCatalogUseCase().execute()
  return reply.send({
    characters: characters.map(presentCatalogEntry),
    serums: serums.map(presentCatalogEntry),
  })
}
