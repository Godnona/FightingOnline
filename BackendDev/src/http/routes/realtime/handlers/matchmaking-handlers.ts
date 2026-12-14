import { z } from 'zod'

import type { MessageRouter } from '@/services/realtime/message-router'
import { NotInQueueError } from '@/use-cases/_errors/matchmaking-errors'
import {
  makeAcceptMatchUseCase,
  makeDeclineMatchUseCase,
  makeJoinQueueUseCase,
  makeLeaveQueueUseCase,
} from '@/use-cases/factories/make-matchmaking-use-cases'

import { reply } from './reply'

export function registerMatchmakingHandlers(router: MessageRouter) {
  router
    .on('matchmaking.join', {
      payload: z.object({ mode: z.string().min(1).max(64).optional() }),
      handle: async (context, { mode }) => {
        const result = await makeJoinQueueUseCase().execute({
          userId: context.userId,
          build: context.connection.build,
          mode,
        })
        reply(context, 'matchmaking.join', result)
      },
    })
    .on('matchmaking.cancel', {
      payload: z.object({}),
      handle: async (context) => {
        const { left } = await makeLeaveQueueUseCase().execute({ userId: context.userId })
        if (!left) throw new NotInQueueError()
        reply(context, 'matchmaking.cancel')
      },
    })
    .on('matchmaking.accept', {
      payload: z.object({}),
      handle: async (context) => {
        const result = await makeAcceptMatchUseCase().execute({ userId: context.userId })
        reply(context, 'matchmaking.accept', result)
      },
    })
    .on('matchmaking.decline', {
      payload: z.object({}),
      handle: async (context) => {
        await makeDeclineMatchUseCase().execute({ userId: context.userId })
        reply(context, 'matchmaking.decline')
      },
    })
}
