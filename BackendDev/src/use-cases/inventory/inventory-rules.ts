import type { CatalogRepository } from '@/repositories/catalog-repository'
import type { GrantItem, InventoryRepository } from '@/repositories/inventory-repository'
import { SerumNotOwnedError } from '@/use-cases/_errors/inventory-errors'
import { UnknownCharacterError, UnknownSerumError } from '@/use-cases/_errors/selection-errors'

/**
 * What every player owns from the start. Provisional: all 5 serums, so alpha players can
 * build any kit, until the client says which serums are earned later.
 */
export const STARTER_ITEMS: GrantItem[] = [
  'serum_pink',
  'serum_blue',
  'serum_red',
  'serum_green',
  'serum_purple',
].map((itemId) => ({ itemType: 'SERUM', itemId }))

/**
 * Gives the starter items if the player is missing any. Granting is idempotent, so this runs
 * before any read or check of the inventory: new accounts and accounts made before the
 * inventory existed get them the first time they need them.
 */
export async function ensureStarterItems(inventory: InventoryRepository, userId: string) {
  await inventory.grant(userId, STARTER_ITEMS, 'starter')
}

/**
 * A pick, complete or not: the character (if any) is active, and every serum is active and
 * owned. A serum may repeat. The server never trusts the client on ownership.
 */
export async function checkPick(
  catalog: CatalogRepository,
  inventory: InventoryRepository,
  {
    userId,
    characterId,
    serumIds,
  }: { userId: string; characterId: string | null; serumIds: string[] },
) {
  if (characterId !== null && !(await catalog.findActiveCharacter(characterId))) {
    throw new UnknownCharacterError(characterId)
  }

  const distinct = [...new Set(serumIds)]
  const active = new Set((await catalog.findActiveSerums(distinct)).map((serum) => serum.id))
  const unknown = distinct.find((id) => !active.has(id))
  if (unknown) throw new UnknownSerumError(unknown)

  await ensureStarterItems(inventory, userId)
  const missing = await inventory.missingSerums(userId, distinct)
  if (missing.length > 0) throw new SerumNotOwnedError(missing)
}
