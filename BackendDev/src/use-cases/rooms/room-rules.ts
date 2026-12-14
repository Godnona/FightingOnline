import { randomInt } from 'node:crypto'

import type { RoomVisibility } from '@/generated/prisma/client'
import { GAME_MODES, isGameMode, isMapId } from '@/lib/game-catalog'
import { UniqueConstraintError } from '@/repositories/_errors/unique-constraint-error'
import type { CreateRoomData, RoomsRepository } from '@/repositories/rooms-repository'
import {
  AlreadyInRoomError,
  UnknownMapError,
  UnknownModeError,
} from '@/use-cases/_errors/room-errors'

/** from the host pressing Start until the picks lock */
export const ROOM_SELECTION_TIMEOUT_MS = 60_000

export const ROOM_NAME_MAX_LENGTH = 32

/** "Rx9_Runner's room", unless the host names it */
export const defaultRoomName = (hostDisplayName: string) => `${hostDisplayName}'s room`

/** no 0/O, 1/I/L: the code is read aloud and typed by hand */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export const ROOM_CODE_LENGTH = 6

export function generateRoomCode() {
  let code = ''
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]
  return code
}

/** what the game sends; the database keeps the enum */
export const ROOM_VISIBILITIES = ['private', 'public'] as const
export type RoomVisibilityInput = (typeof ROOM_VISIBILITIES)[number]
export const toVisibility = (value: RoomVisibilityInput): RoomVisibility =>
  value === 'public' ? 'PUBLIC' : 'PRIVATE'

export function checkSettings({ mode, mapId }: { mode: string; mapId: string }) {
  if (!isGameMode(mode)) throw new UnknownModeError(mode)
  if (!isMapId(mapId)) throw new UnknownMapError(mapId)
  return { mode, mapId, maxPlayers: GAME_MODES[mode].maxPlayers }
}

/** a fresh code each try: a clash on 31^6 codes is rare, five in a row means something else */
export async function createWithFreshCode(
  rooms: RoomsRepository,
  data: Omit<CreateRoomData, 'code'>,
) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await rooms.create({ ...data, code: generateRoomCode() })
    } catch (error) {
      if (!(error instanceof UniqueConstraintError)) throw error
      if (error.involves('userId')) throw new AlreadyInRoomError()
    }
  }
  throw new Error('could not find a free room code')
}
