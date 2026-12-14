import type { InventoryItem } from '@/generated/prisma/client'
import type { InventoryRepository } from '@/repositories/inventory-repository'

import { ensureStarterItems } from './inventory-rules'

/** what the game loads after login to sync the player's items */
export class ListInventoryUseCase {
  constructor(private readonly inventory: InventoryRepository) {}

  async execute({ userId }: { userId: string }): Promise<InventoryItem[]> {
    await ensureStarterItems(this.inventory, userId)
    return this.inventory.listOf(userId)
  }
}
