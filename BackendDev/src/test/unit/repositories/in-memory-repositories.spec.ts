import { describe } from 'vitest'

import { describeRepositoriesContract } from '@/test/contracts/repositories.contract'
import { InMemoryCatalogRepository } from '@/test/helpers/in-memory/in-memory-catalog-repository'
import { InMemoryDatabase } from '@/test/helpers/in-memory/in-memory-database'
import { InMemoryFriendsRepository } from '@/test/helpers/in-memory/in-memory-friends-repository'
import { InMemoryInventoryRepository } from '@/test/helpers/in-memory/in-memory-inventory-repository'
import { InMemoryMatchesRepository } from '@/test/helpers/in-memory/in-memory-matches-repository'
import { InMemoryPasswordResetTokensRepository } from '@/test/helpers/in-memory/in-memory-password-reset-tokens-repository'
import { InMemoryRefreshTokensRepository } from '@/test/helpers/in-memory/in-memory-refresh-tokens-repository'
import { InMemoryRoomsRepository } from '@/test/helpers/in-memory/in-memory-rooms-repository'
import { InMemorySerumKitsRepository } from '@/test/helpers/in-memory/in-memory-serum-kits-repository'
import { InMemoryUserIdentitiesRepository } from '@/test/helpers/in-memory/in-memory-user-identities-repository'
import { InMemoryUsersRepository } from '@/test/helpers/in-memory/in-memory-users-repository'

describe('in-memory repositories', () => {
  describeRepositoriesContract(async () => {
    const db = new InMemoryDatabase()
    return {
      users: new InMemoryUsersRepository(db),
      identities: new InMemoryUserIdentitiesRepository(db),
      refreshTokens: new InMemoryRefreshTokensRepository(db),
      passwordResetTokens: new InMemoryPasswordResetTokensRepository(db),
      friends: new InMemoryFriendsRepository(db),
      rooms: new InMemoryRoomsRepository(db),
      catalog: new InMemoryCatalogRepository(db),
      inventory: new InMemoryInventoryRepository(db),
      serumKits: new InMemorySerumKitsRepository(db),
      matches: new InMemoryMatchesRepository(db),
    }
  })
})
