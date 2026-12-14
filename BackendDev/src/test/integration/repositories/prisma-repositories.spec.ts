import { afterAll, describe } from 'vitest'

import { prisma } from '@/lib/prisma'
import { PrismaCatalogRepository } from '@/repositories/prisma/prisma-catalog-repository'
import { PrismaFriendsRepository } from '@/repositories/prisma/prisma-friends-repository'
import { PrismaInventoryRepository } from '@/repositories/prisma/prisma-inventory-repository'
import { PrismaMatchesRepository } from '@/repositories/prisma/prisma-matches-repository'
import { PrismaPasswordResetTokensRepository } from '@/repositories/prisma/prisma-password-reset-tokens-repository'
import { PrismaRefreshTokensRepository } from '@/repositories/prisma/prisma-refresh-tokens-repository'
import { PrismaRoomsRepository } from '@/repositories/prisma/prisma-rooms-repository'
import { PrismaSerumKitsRepository } from '@/repositories/prisma/prisma-serum-kits-repository'
import { PrismaUserIdentitiesRepository } from '@/repositories/prisma/prisma-user-identities-repository'
import { PrismaUsersRepository } from '@/repositories/prisma/prisma-users-repository'
import { describeRepositoriesContract } from '@/test/contracts/repositories.contract'
import { resetDatabase } from '@/test/helpers/reset-database'

describe('prisma repositories', () => {
  afterAll(async () => {
    await prisma.$disconnect()
  })

  describeRepositoriesContract(async () => {
    await resetDatabase(prisma)
    return {
      users: new PrismaUsersRepository(prisma),
      identities: new PrismaUserIdentitiesRepository(prisma),
      refreshTokens: new PrismaRefreshTokensRepository(prisma),
      passwordResetTokens: new PrismaPasswordResetTokensRepository(prisma),
      friends: new PrismaFriendsRepository(prisma),
      rooms: new PrismaRoomsRepository(prisma),
      catalog: new PrismaCatalogRepository(prisma),
      inventory: new PrismaInventoryRepository(prisma),
      serumKits: new PrismaSerumKitsRepository(prisma),
      matches: new PrismaMatchesRepository(prisma),
    }
  })
})
