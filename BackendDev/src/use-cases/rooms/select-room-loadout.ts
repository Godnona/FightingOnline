import type { CatalogRepository } from '@/repositories/catalog-repository'
import type { InventoryRepository } from '@/repositories/inventory-repository'
import type { RoomsRepository } from '@/repositories/rooms-repository'
import { NotInRoomError } from '@/use-cases/_errors/room-errors'
import {
  SelectionConfirmedError,
  SelectionNotOpenError,
} from '@/use-cases/_errors/selection-errors'
import { checkPick } from '@/use-cases/inventory/inventory-rules'

import type { RoomEvents } from './room-events'

/**
 * The player's whole current pick during the selection: a character (or null) and 0 to 3
 * serums they own, repeats allowed. Both players see it live.
 */
export class SelectRoomLoadoutUseCase {
  constructor(
    private readonly catalog: CatalogRepository,
    private readonly inventory: InventoryRepository,
    private readonly rooms: RoomsRepository,
    private readonly events: RoomEvents,
  ) {}

  async execute(request: {
    userId: string
    characterId: string | null
    serumIds: string[]
  }): Promise<void> {
    const room = await this.rooms.findOpenOf(request.userId)
    if (!room) throw new NotInRoomError()
    await checkPick(this.catalog, this.inventory, request)

    const result = await this.rooms.updatePick(room.id, request.userId, {
      characterId: request.characterId,
      serumIds: request.serumIds,
    })
    if (result.status === 'not_selecting') throw new SelectionNotOpenError()
    if (result.status === 'already_ready') throw new SelectionConfirmedError()
    await this.events.state(result.room)
  }
}
