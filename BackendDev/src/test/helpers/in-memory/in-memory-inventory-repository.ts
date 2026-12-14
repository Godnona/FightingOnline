import { randomUUID } from 'node:crypto'

import type { InventoryItem } from '@/generated/prisma/client'
import type { GrantItem, InventoryRepository } from '@/repositories/inventory-repository'

import type { InMemoryDatabase } from './in-memory-database'

// single-threaded, so every method is atomic on its own like the prisma version
export class InMemoryInventoryRepository implements InventoryRepository {
  constructor(private readonly db: InMemoryDatabase) {}

  private owns(userId: string, { itemType, itemId }: GrantItem) {
    return this.db.inventoryItems.some(
      (item) => item.userId === userId && item.itemType === itemType && item.itemId === itemId,
    )
  }

  listOf(userId: string) {
    return Promise.resolve(this.db.inventoryItems.filter((item) => item.userId === userId))
  }

  missingSerums(userId: string, serumIds: string[]) {
    return Promise.resolve(
      serumIds.filter((itemId) => !this.owns(userId, { itemType: 'SERUM', itemId })),
    )
  }

  grant(userId: string, items: GrantItem[], source: string) {
    const created: InventoryItem[] = []
    for (const item of items) {
      if (this.owns(userId, item)) continue
      const row: InventoryItem = {
        id: randomUUID(),
        userId,
        ...item,
        quantity: 1,
        source,
        acquiredAt: new Date(),
      }
      this.db.inventoryItems.push(row)
      created.push(row)
    }
    return Promise.resolve(created)
  }
}
