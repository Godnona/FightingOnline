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

export const makeUsersRepository = () => new PrismaUsersRepository(prisma)
export const makeUserIdentitiesRepository = () => new PrismaUserIdentitiesRepository(prisma)
export const makeRefreshTokensRepository = () => new PrismaRefreshTokensRepository(prisma)
export const makeFriendsRepository = () => new PrismaFriendsRepository(prisma)
export const makePasswordResetTokensRepository = () =>
  new PrismaPasswordResetTokensRepository(prisma)
export const makeRoomsRepository = () => new PrismaRoomsRepository(prisma)
export const makeCatalogRepository = () => new PrismaCatalogRepository(prisma)
export const makeInventoryRepository = () => new PrismaInventoryRepository(prisma)
export const makeSerumKitsRepository = () => new PrismaSerumKitsRepository(prisma)
export const makeMatchesRepository = () => new PrismaMatchesRepository(prisma)
