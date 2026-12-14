import type { InventoryItem } from '@/generated/prisma/client'
import type { SerumKitView } from '@/repositories/serum-kits-repository'
import type { SerumKits } from '@/use-cases/inventory/get-serum-kits'

export function presentCatalogEntry(entry: { id: string; name: string }) {
  return { id: entry.id, name: entry.name }
}

export function presentInventoryItem(item: InventoryItem) {
  return {
    type: 'serum' as const,
    id: item.itemId,
    quantity: item.quantity,
    source: item.source,
    acquiredAt: item.acquiredAt.toISOString(),
  }
}

export function presentSerumKit(kit: Pick<SerumKitView, 'kit' | 'serumIds'>) {
  return { kit: kit.kit, serumIds: kit.serumIds }
}

export function presentSerumKits({ kits, lastLoadout }: SerumKits) {
  return {
    kits: kits.map(presentSerumKit),
    lastLoadout: lastLoadout && {
      characterId: lastLoadout.characterId,
      serumIds: lastLoadout.serumIds,
      matchId: lastLoadout.matchId,
      playedAt: lastLoadout.playedAt.toISOString(),
    },
  }
}
