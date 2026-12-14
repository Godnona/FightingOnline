import type { CatalogRepository } from '@/repositories/catalog-repository'

import type { InMemoryDatabase } from './in-memory-database'

const byId = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id)

export class InMemoryCatalogRepository implements CatalogRepository {
  constructor(private readonly db: InMemoryDatabase) {}

  listCharacters() {
    return Promise.resolve(this.db.characters.filter((item) => item.active).sort(byId))
  }

  listSerums() {
    return Promise.resolve(this.db.serums.filter((item) => item.active).sort(byId))
  }

  findActiveCharacter(id: string) {
    return Promise.resolve(this.db.characters.find((item) => item.id === id && item.active) ?? null)
  }

  findActiveSerums(ids: string[]) {
    return Promise.resolve(this.db.serums.filter((item) => item.active && ids.includes(item.id)))
  }
}
