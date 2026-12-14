import { z } from 'zod'

import type { MessageRouter } from '@/services/realtime/message-router'
import {
  makeAcceptInviteUseCase,
  makeCancelInviteUseCase,
  makeDeclineInviteUseCase,
  makeSendInviteUseCase,
} from '@/use-cases/factories/make-invite-use-cases'

import { reply } from './reply'

const inviteIdSchema = z.object({ inviteId: z.uuid() })

export function registerInviteHandlers(router: MessageRouter) {
  router
    .on('invite.send', {
      payload: z.object({ playerId: z.uuid() }),
      handle: async (context, { playerId }) => {
        const result = await makeSendInviteUseCase().execute({ userId: context.userId, playerId })
        reply(context, 'invite.send', result)
      },
    })
    .on('invite.accept', {
      payload: inviteIdSchema,
      handle: async (context, { inviteId }) => {
        const result = await makeAcceptInviteUseCase().execute({
          userId: context.userId,
          inviteId,
        })
        reply(context, 'invite.accept', result)
      },
    })
    .on('invite.decline', {
      payload: inviteIdSchema,
      handle: async (context, { inviteId }) => {
        await makeDeclineInviteUseCase().execute({ userId: context.userId, inviteId })
        reply(context, 'invite.decline')
      },
    })
    .on('invite.cancel', {
      payload: inviteIdSchema,
      handle: async (context, { inviteId }) => {
        await makeCancelInviteUseCase().execute({ userId: context.userId, inviteId })
        reply(context, 'invite.cancel')
      },
    })
}
