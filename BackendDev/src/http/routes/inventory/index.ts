import type { FastifyInstance } from 'fastify'

import { getCatalog } from './get-catalog'
import { getSerumKits } from './get-serum-kits'
import { listInventory } from './list-inventory'
import { saveSerumKit } from './save-serum-kit'

export async function inventoryRoutes(app: FastifyInstance) {
  await app.register(getCatalog)
  await app.register(listInventory)
  await app.register(getSerumKits)
  await app.register(saveSerumKit)
}
