import { z } from 'zod'

import { SERUM_KITS, SERUM_SLOTS } from '@/lib/game-catalog'

const catalogId = z.string().min(1).max(64)

export const catalogEntrySchema = z.object({
  id: z.string().meta({ examples: ['serum_pink'] }),
  name: z.string().meta({ examples: ['Pink Serum'] }),
})

export const catalogSchema = z.object({
  characters: z.array(catalogEntrySchema),
  serums: z.array(catalogEntrySchema),
})

export const inventoryItemSchema = z.object({
  type: z.enum(['serum']),
  id: z.string().meta({ description: 'The catalog id', examples: ['serum_pink'] }),
  quantity: z.int().meta({ examples: [1] }),
  source: z.string().meta({ description: 'How the player got it', examples: ['starter'] }),
  acquiredAt: z.iso.datetime(),
})

const kitSerumIds = z.array(z.string()).meta({
  description: '0 to 3 serums, in slot order (a serum may repeat)',
  examples: [['serum_pink', 'serum_pink', 'serum_red']],
})

export const serumKitSchema = z.object({
  kit: z.int().meta({ examples: [1] }),
  serumIds: kitSerumIds,
})

export const serumKitsSchema = z.object({
  kits: z.array(serumKitSchema).meta({ description: 'Kit 1 and Kit 2, always both' }),
  lastLoadout: z
    .object({
      characterId: z.string().meta({ examples: ['char_rx9'] }),
      serumIds: kitSerumIds,
      matchId: z.uuid(),
      playedAt: z.iso.datetime(),
    })
    .nullable()
    .meta({ description: 'From the last match, any character. Null before the first match' }),
})

export const serumKitParamsSchema = z.object({
  kit: z.coerce
    .number()
    .int()
    .min(1)
    .max(SERUM_KITS)
    .meta({ description: '1 or 2', examples: [1] }),
})

export const saveSerumKitBodySchema = z.object({
  serumIds: z
    .array(catalogId)
    .max(SERUM_SLOTS)
    .meta({ description: '0 to 3 serums the player owns, in slot order (a serum may repeat)' }),
})

export const grantItemsParamsSchema = z.object({ playerId: z.uuid() })

export const grantItemsBodySchema = z.object({
  serumIds: z
    .array(catalogId)
    .min(1)
    .max(20)
    .meta({ examples: [['serum_pink']] }),
})

export type SerumKitParams = z.infer<typeof serumKitParamsSchema>
export type SaveSerumKitBody = z.infer<typeof saveSerumKitBodySchema>
export type GrantItemsParams = z.infer<typeof grantItemsParamsSchema>
export type GrantItemsBody = z.infer<typeof grantItemsBodySchema>
