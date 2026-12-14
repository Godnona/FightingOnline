import type { CatalogRepository } from '@/repositories/catalog-repository'
import type { InventoryRepository } from '@/repositories/inventory-repository'
import type { SerumKitsRepository, SerumKitView } from '@/repositories/serum-kits-repository'

import { checkPick } from './inventory-rules'

/**
 * Saves Kit 1 or Kit 2 of the account: 0 to 3 active serums the player owns, repeats allowed.
 * The kit number and the count are checked by the route.
 */
export class SaveSerumKitUseCase {
  constructor(
    private readonly catalog: CatalogRepository,
    private readonly inventory: InventoryRepository,
    private readonly kits: SerumKitsRepository,
  ) {}

  async execute(request: {
    userId: string
    kit: number
    serumIds: string[]
  }): Promise<SerumKitView> {
    await checkPick(this.catalog, this.inventory, { ...request, characterId: null })
    return this.kits.save(request.userId, request.kit, request.serumIds)
  }
}
