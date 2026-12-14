import { z } from 'zod'

import { SERUM_SLOTS } from '@/lib/game-catalog'
import type { MessageRouter } from '@/services/realtime/message-router'
import { NotInRoomError } from '@/use-cases/_errors/room-errors'
import {
  makeConfirmRoomSelectionUseCase,
  makeCreateRoomUseCase,
  makeJoinRoomUseCase,
  makeKickRoomPlayerUseCase,
  makeLeaveRoomUseCase,
  makeSelectRoomLoadoutUseCase,
  makeStartRoomSelectionUseCase,
  makeUpdateRoomSettingsUseCase,
} from '@/use-cases/factories/make-room-use-cases'
import { ROOM_NAME_MAX_LENGTH, ROOM_VISIBILITIES } from '@/use-cases/rooms/room-rules'

import { reply } from './reply'

const id = z.string().min(1).max(64)
const settings = z.object({
  name: z.string().trim().min(1).max(ROOM_NAME_MAX_LENGTH).optional(),
  mode: id.optional(),
  mapId: id.optional(),
  visibility: z.enum(ROOM_VISIBILITIES).optional(),
})

export function registerRoomHandlers(router: MessageRouter) {
  router
    .on('room.create', {
      payload: settings,
      handle: async (context, payload) => {
        const room = await makeCreateRoomUseCase().execute({ userId: context.userId, ...payload })
        reply(context, 'room.create', { room })
      },
    })
    .on('room.join', {
      payload: z.object({ code: z.string().trim().min(1).max(16) }),
      handle: async (context, { code }) => {
        const room = await makeJoinRoomUseCase().execute({ userId: context.userId, code })
        reply(context, 'room.join', { room })
      },
    })
    .on('room.leave', {
      payload: z.object({}),
      handle: async (context) => {
        const { left } = await makeLeaveRoomUseCase().execute({ userId: context.userId })
        if (!left) throw new NotInRoomError()
        reply(context, 'room.leave')
      },
    })
    .on('room.update_settings', {
      payload: settings,
      handle: async (context, payload) => {
        await makeUpdateRoomSettingsUseCase().execute({ userId: context.userId, ...payload })
        reply(context, 'room.update_settings')
      },
    })
    .on('room.start', {
      payload: z.object({}),
      handle: async (context) => {
        await makeStartRoomSelectionUseCase().execute({ userId: context.userId })
        reply(context, 'room.start')
      },
    })
    .on('room.select', {
      payload: z.object({
        characterId: id.nullable(),
        serumIds: z.array(id).max(SERUM_SLOTS),
      }),
      handle: async (context, payload) => {
        await makeSelectRoomLoadoutUseCase().execute({ userId: context.userId, ...payload })
        reply(context, 'room.select')
      },
    })
    .on('room.ready', {
      // `{ "ready": true }` is still accepted; Ready can't be taken back
      payload: z.object({ ready: z.literal(true).optional() }),
      handle: async (context) => {
        const result = await makeConfirmRoomSelectionUseCase().execute({ userId: context.userId })
        reply(context, 'room.ready', result)
      },
    })
    .on('room.kick', {
      payload: z.object({ playerId: z.uuid() }),
      handle: async (context, { playerId }) => {
        await makeKickRoomPlayerUseCase().execute({ userId: context.userId, playerId })
        reply(context, 'room.kick')
      },
    })
}
