export type SerumKitView = {
  /** 1 or 2 */
  kit: number
  /** 0 to 3, in slot order; a serum may repeat */
  serumIds: string[]
  updatedAt: Date
}

/** the serum presets of an account (Kit 1, Kit 2), for any character */
export interface SerumKitsRepository {
  /** the kits the player has saved, by number */
  listOf(userId: string): Promise<SerumKitView[]>

  /** creates or replaces the kit in one step */
  save(userId: string, kit: number, serumIds: string[]): Promise<SerumKitView>
}
