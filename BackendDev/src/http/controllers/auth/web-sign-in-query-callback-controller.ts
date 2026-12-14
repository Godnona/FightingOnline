import type { FastifyReply, FastifyRequest } from 'fastify'

import type {
  QueryCallbackProvider,
  WebSignInCallbackQuery,
} from '@/http/routes/auth/web-sign-in-query-callback'
import { makeCompleteWebSignInUseCase } from '@/use-cases/factories/make-web-sign-in-use-cases'

import { sendWebSignInResult } from './web-sign-in-callback'

export function webSignInQueryCallbackController(provider: QueryCallbackProvider) {
  return async (
    request: FastifyRequest<{ Querystring: WebSignInCallbackQuery }>,
    reply: FastifyReply,
  ) => {
    const { state, code, error } = request.query

    const result = await makeCompleteWebSignInUseCase().execute({ provider, state, code, error })

    return sendWebSignInResult(reply, result)
  }
}
