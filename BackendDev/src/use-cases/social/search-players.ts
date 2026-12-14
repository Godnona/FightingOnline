import type { PlayerSummary } from '@/repositories/friends-repository'
import type { UsersRepository } from '@/repositories/users-repository'

export const PLAYER_SEARCH_LIMIT = 20

export class SearchPlayersUseCase {
  constructor(private readonly users: UsersRepository) {}

  async execute({ userId, query }: { userId: string; query: string }): Promise<PlayerSummary[]> {
    const users = await this.users.searchByDisplayName(query.trim(), {
      excludeId: userId,
      limit: PLAYER_SEARCH_LIMIT,
    })
    return users.map(({ id, displayName, avatar }) => ({ id, displayName, avatar }))
  }
}
