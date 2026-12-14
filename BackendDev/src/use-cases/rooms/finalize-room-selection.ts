import { randomInt } from 'node:crypto'

import type { CatalogRepository } from '@/repositories/catalog-repository'
import type { Pick, RoomsRepository } from '@/repositories/rooms-repository'

import type { RoomEvents } from './room-events'

/** a number from 0 to `max` - 1 */
export type RandomIndex = (max: number) => number

/**
 * Runs when the 60 seconds of a selection are up, and the picks lock as they are. A player
 * without a character gets a random active one. Serums are never filled: empty slots stay
 * empty (client's decision, 2026-12-10). Does nothing if the selection already ended
 * (everyone ready, or cancelled) or isn't due yet.
 */
export class FinalizeRoomSelectionUseCase {
  constructor(
    private readonly rooms: RoomsRepository,
    private readonly catalog: CatalogRepository,
    private readonly events: RoomEvents,
    private readonly randomIndex: RandomIndex = randomInt,
  ) {}

  async execute({ roomId }: { roomId: string }): Promise<void> {
    const room = await this.rooms.findOpenById(roomId)
    if (room?.phase !== 'SELECTING' || !room.selectionDeadline) return
    if (room.selectionDeadline.getTime() > Date.now()) return

    const picks: Record<string, Pick> = {}
    const randomCharacter: string[] = []
    for (const member of room.members) {
      if (member.ready || member.characterId) continue
      picks[member.player.id] = {
        characterId: await this.drawCharacter(),
        serumIds: member.serumIds,
      }
      randomCharacter.push(member.player.id)
    }

    const locked = await this.rooms.lockSelection(roomId, picks)
    if (!locked) return
    await this.events.selectionLocked(locked, randomCharacter)
    await this.events.state(locked)
  }

  private async drawCharacter() {
    const characters = await this.catalog.listCharacters()
    const character =
      characters.length > 0 ? characters[this.randomIndex(characters.length)] : undefined
    if (!character) throw new Error('there is no active character to draw')
    return character.id
  }
}
