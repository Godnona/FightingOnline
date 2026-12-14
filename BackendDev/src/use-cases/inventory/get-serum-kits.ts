import { SERUM_KITS } from '@/lib/game-catalog'
import type { MatchesRepository } from '@/repositories/matches-repository'
import type { SerumKitsRepository } from '@/repositories/serum-kits-repository'

export type SerumKits = {
  /** Kit 1 and Kit 2, always both: a kit never saved has no serums */
  kits: { kit: number; serumIds: string[] }[]
  /** what the player took into their last match, any character. Null before the first one */
  lastLoadout: { characterId: string; serumIds: string[]; matchId: string; playedAt: Date } | null
}

/** the quick-select boxes of the selection screen: Last Loadout, Kit 1 and Kit 2 */
export class GetSerumKitsUseCase {
  constructor(
    private readonly kits: SerumKitsRepository,
    private readonly matches: MatchesRepository,
  ) {}

  async execute({ userId }: { userId: string }): Promise<SerumKits> {
    const saved = await this.kits.listOf(userId)
    const kits = Array.from({ length: SERUM_KITS }, (_, index) => ({
      kit: index + 1,
      serumIds: saved.find((item) => item.kit === index + 1)?.serumIds ?? [],
    }))

    const match = await this.matches.findLatestOf(userId)
    const me = match?.players.find((player) => player.player.id === userId)
    const lastLoadout =
      match && me
        ? {
            characterId: me.characterId,
            serumIds: me.serumIds,
            matchId: match.id,
            playedAt: match.createdAt,
          }
        : null

    return { kits, lastLoadout }
  }
}
