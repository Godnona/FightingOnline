import type { PrismaClient } from '@/generated/prisma/client'
import type { GrantItem, InventoryRepository } from '@/repositories/inventory-repository'

export class PrismaInventoryRepository implements InventoryRepository {
  constructor(private readonly db: PrismaClient) {}

  listOf(userId: string) {
    return this.db.inventoryItem.findMany({
      where: { userId },
      orderBy: [{ acquiredAt: 'asc' }, { id: 'asc' }],
    })
  }

  async missingSerums(userId: string, serumIds: string[]) {
    if (serumIds.length === 0) return []
    const owned = await this.db.inventoryItem.findMany({
      where: { userId, itemType: 'SERUM', itemId: { in: serumIds } },
      select: { itemId: true },
    })
    const ownedIds = new Set(owned.map((item) => item.itemId))
    return serumIds.filter((id) => !ownedIds.has(id))
  }

  grant(userId: string, items: GrantItem[], source: string) {
    if (items.length === 0) return Promise.resolve([])
    // one INSERT ... ON CONFLICT DO NOTHING: only the rows really inserted come back, even
    // when two grants of the same item run at the same time
    return this.db.inventoryItem.createManyAndReturn({
      data: items.map(({ itemType, itemId }) => ({ userId, itemType, itemId, source })),
      skipDuplicates: true,
    })
  }
}
