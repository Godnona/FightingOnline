/**
 * Game settings that live in code. Characters and serums live in the database (catalog), with
 * the ids confirmed by the Unity dev (char_rx9, serum_pink...).
 */

/**
 * A player takes one character and up to this many serums into a match. Serums are optional:
 * empty slots stay empty, and a serum may repeat (client's decision, 2026-12-10)
 */
export const SERUM_SLOTS = 3

/** every account has this many serum kits (presets), numbered from 1 */
export const SERUM_KITS = 2

/** modes a room can be set to, and how many players each one seats */
export const GAME_MODES = { '1v1': { maxPlayers: 2 } } as const satisfies Record<
  string,
  { maxPlayers: number }
>
export type GameMode = keyof typeof GAME_MODES
export const DEFAULT_MODE: GameMode = '1v1'

/** provisional: waiting for the map ids from the Unity dev */
export const MAP_IDS = ['map_arena'] as const
export const DEFAULT_MAP_ID = MAP_IDS[0]

export const isGameMode = (mode: string): mode is GameMode => Object.hasOwn(GAME_MODES, mode)
export const isMapId = (id: string) => (MAP_IDS as readonly string[]).includes(id)
