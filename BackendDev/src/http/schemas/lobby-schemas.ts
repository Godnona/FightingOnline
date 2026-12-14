import { z } from 'zod'

import { playerSummarySchema } from './social-schemas'

export const lobbyRoomSchema = z.object({
  id: z.uuid(),
  code: z.string().meta({
    description: 'Send it in the WebSocket `room.join` message',
    examples: ['K7MX2Q'],
  }),
  mode: z.string().meta({ examples: ['1v1'] }),
  mapId: z.string().meta({ examples: ['map_arena'] }),
  players: z.int().meta({ description: 'Players in the room now', examples: [1] }),
  maxPlayers: z.int().meta({ examples: [2] }),
  host: playerSummarySchema.nullable(),
})

export const lobbySchema = z.object({
  onlinePlayers: z.int().meta({ description: 'Players connected right now', examples: [42] }),
  rooms: z.array(lobbyRoomSchema).meta({
    description: 'Public rooms with a free seat, newest first, at most 20',
  }),
})
