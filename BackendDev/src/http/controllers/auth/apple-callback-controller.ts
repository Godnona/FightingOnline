import type { FastifyReply, FastifyRequest } from 'fastify'

import type { AppleCallbackBody } from '@/http/routes/auth/apple-callback'
import { makeCompleteWebSignInUseCase } from '@/use-cases/factories/make-web-sign-in-use-cases'

import { sendWebSignInResult } from './web-sign-in-callback'

export async function appleCallbackController(
  request: FastifyRequest<{ Body: AppleCallbackBody }>,
  reply: FastifyReply,
) {
  const { state, code, error, user } = request.body

  const result = await makeCompleteWebSignInUseCase().execute({
    provider: 'APPLE',
    state,
    code,
    error,
    user,
  })

  return sendWebSignInResult(reply, result)
}
