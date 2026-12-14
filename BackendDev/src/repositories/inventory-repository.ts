import type { InventoryItem, ItemType } from '@/generated/prisma/client'

export type GrantItem = { itemType: ItemType; itemId: string }

export interface InventoryRepository {
  /** oldest first */
  listOf(userId: string): Promise<InventoryItem[]>

  /** the serums in `serumIds` the player does not own (empty: owns them all) */
  missingSerums(userId: string, serumIds: string[]): Promise<string[]>

  /**
   * Gives items to a player in one step. An item the player already owns is skipped, so
   * repeating a grant (a retried request, a double click) never duplicates anything.
   * Returns only the items that were new.
   */
  grant(userId: string, items: GrantItem[], source: string): Promise<InventoryItem[]>
}
