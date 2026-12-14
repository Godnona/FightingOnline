import type { Character, Serum } from '@/generated/prisma/client'
import type { CatalogRepository } from '@/repositories/catalog-repository'

export class GetCatalogUseCase {
  constructor(private readonly catalog: CatalogRepository) {}

  async execute(): Promise<{ characters: Character[]; serums: Serum[] }> {
    const [characters, serums] = await Promise.all([
      this.catalog.listCharacters(),
      this.catalog.listSerums(),
    ])
    return { characters, serums }
  }
}
