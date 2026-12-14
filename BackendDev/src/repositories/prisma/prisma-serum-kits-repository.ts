import type { PrismaClient, SerumKit } from '@/generated/prisma/client'
import type { SerumKitsRepository, SerumKitView } from '@/repositories/serum-kits-repository'

const toView = ({ kit, serumIds, updatedAt }: SerumKit): SerumKitView => ({
  kit,
  serumIds,
  updatedAt,
})

export class PrismaSerumKitsRepository implements SerumKitsRepository {
  constructor(private readonly db: PrismaClient) {}

  async listOf(userId: string) {
    const kits = await this.db.serumKit.findMany({ where: { userId }, orderBy: { kit: 'asc' } })
    return kits.map(toView)
  }

  async save(userId: string, kit: number, serumIds: string[]) {
    const saved = await this.db.serumKit.upsert({
      where: { userId_kit: { userId, kit } },
      create: { userId, kit, serumIds },
      update: { serumIds },
    })
    return toView(saved)
  }
}
