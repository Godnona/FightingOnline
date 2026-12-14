import type { FastifyReply, FastifyRequest } from 'fastify'

import type { WebSignInStartQuery } from '@/http/routes/auth/web-sign-in-start'
import type { WebSignInProvider } from '@/lib/oauth/web-sign-in'
import { makeStartWebSignInUseCase } from '@/use-cases/factories/make-web-sign-in-use-cases'

export function webSignInStartController(provider: WebSignInProvider) {
  return async (
    request: FastifyRequest<{ Querystring: WebSignInStartQuery }>,
    reply: FastifyReply,
  ) => {
    const { state, ...query } = request.query

    const url = await makeStartWebSignInUseCase().execute({
      provider,
      ...query,
      clientState: state,
    })

    return reply.redirect(url, 302)
  }
}
