import { randomUUID } from 'node:crypto'

import type { SerumKit } from '@/generated/prisma/client'
import type { SerumKitsRepository, SerumKitView } from '@/repositories/serum-kits-repository'

import type { InMemoryDatabase } from './in-memory-database'

const toView = ({ kit, serumIds, updatedAt }: SerumKit): SerumKitView => ({
  kit,
  serumIds: [...serumIds],
  updatedAt,
})

export class InMemorySerumKitsRepository implements SerumKitsRepository {
  constructor(private readonly db: InMemoryDatabase) {}

  listOf(userId: string) {
    return Promise.resolve(
      this.db.serumKits
        .filter((item) => item.userId === userId)
        .sort((a, b) => a.kit - b.kit)
        .map(toView),
    )
  }

  save(userId: string, kit: number, serumIds: string[]) {
    // the database's check constraints
    if (kit < 1 || kit > 2 || serumIds.length > 3) {
      return Promise.reject(new Error(`kit ${kit} with ${serumIds.length} serums breaks a check`))
    }

    let saved = this.db.serumKits.find((item) => item.userId === userId && item.kit === kit)
    if (saved) {
      Object.assign(saved, { serumIds: [...serumIds], updatedAt: new Date() })
    } else {
      saved = { id: randomUUID(), userId, kit, serumIds: [...serumIds], updatedAt: new Date() }
      this.db.serumKits.push(saved)
    }
    return Promise.resolve(toView(saved))
  }
}
