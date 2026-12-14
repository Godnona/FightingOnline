import type { FastifyInstance } from 'fastify'

import type { GatewayOptions } from '@/services/realtime/gateway'
import { makeRealtimeGateway } from '@/use-cases/factories/make-realtime-gateway'

export type WebsocketRouteOptions = { gateway?: Partial<GatewayOptions> }

/** GET /ws: the real-time connection, protocol in docs/websocket-protocol.md */
export async function websocketRoute(app: FastifyInstance, options: WebsocketRouteOptions) {
  const gateway = makeRealtimeGateway(options.gateway)

  app.get('/ws', { websocket: true, schema: { hide: true } }, (socket, request) => {
    gateway.handle(socket, request.log)
  })
}
