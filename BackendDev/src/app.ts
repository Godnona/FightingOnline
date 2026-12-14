import { randomUUID } from 'node:crypto'

import cors from '@fastify/cors'
import helmet from '@fastify/helmet'
import rateLimit from '@fastify/rate-limit'
import websocket from '@fastify/websocket'
import fastify, { LogController } from 'fastify'
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod'

import { env } from '@/env'
import { docsPlugin, type DocsOptions } from '@/http/docs'
import { errorHandler, notFoundHandler } from '@/http/error-handler'
import { AuthenticationRequiredError } from '@/http/routes/_errors/authentication-required-error'
import { RateLimitedError } from '@/http/routes/_errors/rate-limited-error'
import { registerRoutes } from '@/http/routes'
import { websocketRoute } from '@/http/routes/realtime/websocket'
import { logger } from '@/lib/logger'
import { prisma } from '@/lib/prisma'
import { CloseCode } from '@/services/realtime/protocol'
import type { GatewayOptions } from '@/services/realtime/gateway'

function corsOrigin() {
  if (env.CORS_ORIGINS.includes('*')) return true
  return env.CORS_ORIGINS.length > 0 ? env.CORS_ORIGINS : false
}

export type BuildAppOptions = {
  /** false turns the docs off, otherwise they follow DOCS_ENABLED */
  docs?: false | DocsOptions
  /** tests shorten the websocket timers */
  realtime?: Partial<GatewayOptions>
}

function docsFromEnv(): false | DocsOptions {
  if (!env.DOCS_ENABLED) return false
  return env.DOCS_USERNAME && env.DOCS_PASSWORD
    ? { auth: { username: env.DOCS_USERNAME, password: env.DOCS_PASSWORD } }
    : {}
}

export function buildApp({ docs = docsFromEnv(), realtime = {} }: BuildAppOptions = {}) {
  const app = fastify({
    loggerInstance: logger,
    genReqId: () => randomUUID(),
    logController: new LogController({ requestIdLogLabel: 'requestId' }),
    trustProxy: env.TRUST_PROXY,
  }).withTypeProvider<ZodTypeProvider>()

  app.setValidatorCompiler(validatorCompiler)
  app.setSerializerCompiler(serializerCompiler)
  app.setErrorHandler(errorHandler)
  app.setNotFoundHandler(notFoundHandler)

  app.decorateRequest('authUser', null)
  app.decorateRequest('getCurrentUser', function () {
    if (!this.authUser) throw new AuthenticationRequiredError()
    return this.authUser
  })
  app.decorateRequest('getCurrentUserId', function () {
    return this.getCurrentUser().id
  })

  app.addHook('onRequest', async (request, reply) => {
    reply.header('x-request-id', request.id)
  })

  app.addHook('onClose', async () => {
    await prisma.$disconnect()
  })

  void app.register(helmet)
  void app.register(cors, { origin: corsOrigin() })
  void app.register(rateLimit, {
    global: false,
    errorResponseBuilder: (_request, context) => new RateLimitedError(context.ttl),
  })
  if (docs) void app.register(docsPlugin, docs)
  // 16 kB per message is plenty for json events and caps memory per socket
  void app.register(websocket, {
    options: { maxPayload: 16 * 1024 },
    // on deploys and restarts the game sees 1001 and reconnects
    preClose(done) {
      for (const client of this.websocketServer.clients) {
        client.close(CloseCode.SERVER_SHUTDOWN, 'server restarting')
      }
      done()
    },
  })
  void app.register(registerRoutes)
  void app.register(websocketRoute, { gateway: realtime })

  return app
}

export type App = ReturnType<typeof buildApp>
