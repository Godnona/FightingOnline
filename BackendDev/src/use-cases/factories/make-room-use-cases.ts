import { presence, realtimeNotifier, roomDeadlines } from '@/services/websocket-service'
import { ConfirmRoomSelectionUseCase } from '@/use-cases/rooms/confirm-room-selection'
import { CreateInviteRoomUseCase } from '@/use-cases/rooms/create-invite-room'
import { CreateRoomUseCase } from '@/use-cases/rooms/create-room'
import { FinalizeRoomSelectionUseCase } from '@/use-cases/rooms/finalize-room-selection'
import { GetLobbyUseCase } from '@/use-cases/rooms/get-lobby'
import { JoinRoomUseCase } from '@/use-cases/rooms/join-room'
import { KickRoomPlayerUseCase } from '@/use-cases/rooms/kick-room-player'
import { LeaveRoomUseCase } from '@/use-cases/rooms/leave-room'
import { RoomEvents } from '@/use-cases/rooms/room-events'
import { SelectRoomLoadoutUseCase } from '@/use-cases/rooms/select-room-loadout'
import { StartRoomSelectionUseCase } from '@/use-cases/rooms/start-room-selection'
import { UpdateRoomSettingsUseCase } from '@/use-cases/rooms/update-room-settings'

import {
  makeCatalogRepository,
  makeInventoryRepository,
  makeRoomsRepository,
  makeUsersRepository,
} from './make-repositories'
import { leaveMatchRoom } from './make-matchmaking-use-cases'

const makeRoomEvents = () => new RoomEvents(realtimeNotifier)

export const makeCreateRoomUseCase = () =>
  new CreateRoomUseCase(makeRoomsRepository(), makeUsersRepository(), makeRoomEvents())
export const makeJoinRoomUseCase = () =>
  new JoinRoomUseCase(makeRoomsRepository(), makeRoomEvents())
export const makeLeaveRoomUseCase = () =>
  new LeaveRoomUseCase(makeRoomsRepository(), roomDeadlines, makeRoomEvents(), leaveMatchRoom)
export const makeUpdateRoomSettingsUseCase = () =>
  new UpdateRoomSettingsUseCase(makeRoomsRepository(), makeRoomEvents())
export const makeKickRoomPlayerUseCase = () =>
  new KickRoomPlayerUseCase(makeRoomsRepository(), roomDeadlines, makeRoomEvents())
export const makeStartRoomSelectionUseCase = () =>
  new StartRoomSelectionUseCase(makeRoomsRepository(), roomDeadlines, makeRoomEvents())
export const makeSelectRoomLoadoutUseCase = () =>
  new SelectRoomLoadoutUseCase(
    makeCatalogRepository(),
    makeInventoryRepository(),
    makeRoomsRepository(),
    makeRoomEvents(),
  )
export const makeConfirmRoomSelectionUseCase = () =>
  new ConfirmRoomSelectionUseCase(makeRoomsRepository(), roomDeadlines, makeRoomEvents())
export const makeFinalizeRoomSelectionUseCase = () =>
  new FinalizeRoomSelectionUseCase(makeRoomsRepository(), makeCatalogRepository(), makeRoomEvents())
export const makeCreateInviteRoomUseCase = () =>
  new CreateInviteRoomUseCase(makeRoomsRepository(), makeUsersRepository(), makeRoomEvents())
export const makeGetLobbyUseCase = () => new GetLobbyUseCase(makeRoomsRepository(), presence)
