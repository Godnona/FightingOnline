import { z } from 'zod'

import { userResponseSchema } from './auth-schemas'

export const avatarIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .meta({ description: 'One id from the avatar list', examples: ['avatar_03'] })

export const profileResponseSchema = userResponseSchema.extend({
  createdAt: z.iso.datetime(),
  nextDisplayNameChangeAt: z.iso.datetime().nullable().meta({
    description: 'null when the player can rename now, otherwise when it becomes possible',
  }),
})

export const publicProfileResponseSchema = z.object({
  id: z.uuid(),
  displayName: z.string().meta({ examples: ['Player482913'] }),
  avatar: z
    .string()
    .nullable()
    .meta({ examples: ['avatar_03'] }),
})
