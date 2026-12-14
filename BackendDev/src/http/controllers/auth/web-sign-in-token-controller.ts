import type { FastifyReply, FastifyRequest } from 'fastify'

import { presentSession, presentUser } from '@/http/presenters/auth-presenters'
import type { WebSignInTokenBody } from '@/http/routes/auth/web-sign-in-token'
import { sessionMetadata } from '@/http/utils/session-metadata'
import type { WebSignInProvider } from '@/lib/oauth/web-sign-in'
import { makeExchangeWebSignInCodeUseCase } from '@/use-cases/factories/make-web-sign-in-use-cases'

export function webSignInTokenController(provider: WebSignInProvider) {
  return async (request: FastifyRequest<{ Body: WebSignInTokenBody }>, reply: FastifyReply) => {
    const { code, codeVerifier, deviceInfo } = request.body

    const { user, session, isNewUser } = await makeExchangeWebSignInCodeUseCase().execute({
      provider,
      code,
      codeVerifier,
      ...sessionMetadata(request, deviceInfo),
    })

    return reply.send({ user: presentUser(user), session: presentSession(session), isNewUser })
  }
}
