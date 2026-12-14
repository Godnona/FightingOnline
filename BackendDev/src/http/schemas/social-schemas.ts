import { z } from 'zod'

import { PRESENCE_STATUSES } from '@/services/realtime/presence'

export const playerSummarySchema = z.object({
  id: z.uuid(),
  displayName: z.string().meta({ examples: ['Rx9_Runner'] }),
  avatar: z
    .string()
    .nullable()
    .meta({ examples: ['avatar_03'] }),
})

export const presenceStatusSchema = z.enum(PRESENCE_STATUSES).meta({
  description:
    'Status right now. Changes arrive as `presence.update` on the WebSocket; `in_match` comes with matches.',
})

export const friendSchema = playerSummarySchema.extend({
  since: z.iso.datetime().meta({ description: 'When the friendship started' }),
  status: presenceStatusSchema,
})

export const pendingRequestSchema = z.object({
  player: playerSummarySchema,
  sentAt: z.iso.datetime(),
})

export const playerIdParamsSchema = z.object({
  playerId: z.uuid().meta({ description: 'The id of the other player' }),
})

export type PlayerIdParams = z.infer<typeof playerIdParamsSchema>
