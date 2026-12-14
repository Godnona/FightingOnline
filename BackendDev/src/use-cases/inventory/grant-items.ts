import type { InventoryItem } from '@/generated/prisma/client'
import type { CatalogRepository } from '@/repositories/catalog-repository'
import type { InventoryRepository } from '@/repositories/inventory-repository'
import type { UsersRepository } from '@/repositories/users-repository'
import { PlayerNotFoundError } from '@/use-cases/_errors/profile-errors'
import { UnknownSerumError } from '@/use-cases/_errors/selection-errors'

export type GrantItemsResponse = {
  /** only the items that were new; already owned ones are skipped */
  granted: InventoryItem[]
  inventory: InventoryItem[]
}

/** admin only: gives catalog items to a player. Repeating it never duplicates */
export class GrantItemsUseCase {
  constructor(
    private readonly users: UsersRepository,
    private readonly catalog: CatalogRepository,
    private readonly inventory: InventoryRepository,
  ) {}

  async execute({
    playerId,
    serumIds,
  }: {
    playerId: string
    serumIds: string[]
  }): Promise<GrantItemsResponse> {
    if (!(await this.users.findById(playerId))) throw new PlayerNotFoundError()

    const unique = [...new Set(serumIds)]
    const active = new Set((await this.catalog.findActiveSerums(unique)).map((serum) => serum.id))
    const unknown = unique.find((id) => !active.has(id))
    if (unknown) throw new UnknownSerumError(unknown)

    const granted = await this.inventory.grant(
      playerId,
      unique.map((itemId) => ({ itemType: 'SERUM', itemId })),
      'admin',
    )
    return { granted, inventory: await this.inventory.listOf(playerId) }
  }
}
