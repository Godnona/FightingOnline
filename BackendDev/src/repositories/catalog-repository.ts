import type { Character, Serum } from '@/generated/prisma/client'

/** characters and serums: reference data, written by migrations and admins */
export interface CatalogRepository {
  /** active ones, by id */
  listCharacters(): Promise<Character[]>

  /** active ones, by id */
  listSerums(): Promise<Serum[]>

  findActiveCharacter(id: string): Promise<Character | null>

  /** the active serums among `ids` (unknown or inactive ones are left out) */
  findActiveSerums(ids: string[]): Promise<Serum[]>
}
