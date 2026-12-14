import type { PrismaClient } from '@/generated/prisma/client'
import type { CatalogRepository } from '@/repositories/catalog-repository'

export class PrismaCatalogRepository implements CatalogRepository {
  constructor(private readonly db: PrismaClient) {}

  listCharacters() {
    return this.db.character.findMany({ where: { active: true }, orderBy: { id: 'asc' } })
  }

  listSerums() {
    return this.db.serum.findMany({ where: { active: true }, orderBy: { id: 'asc' } })
  }

  findActiveCharacter(id: string) {
    return this.db.character.findFirst({ where: { id, active: true } })
  }

  findActiveSerums(ids: string[]) {
    if (ids.length === 0) return Promise.resolve([])
    return this.db.serum.findMany({ where: { id: { in: ids }, active: true } })
  }
}
