import type { FastifyBaseLogger } from 'fastify'

import type { ConnectionRegistry } from './connection-registry'
import type { OutgoingMessage } from './protocol'

/**
 * pushes server events to players. Players with no connection just miss them: whatever
 * matters is also in the REST answers, so the game catches up when it opens.
 */
export interface RealtimeNotifier {
  notify(userIds: string[], message: OutgoingMessage): Promise<void>
}

/** this process only; becomes Redis pub/sub when there is more than one instance */
export class RegistryNotifier implements RealtimeNotifier {
  constructor(
    private readonly registry: ConnectionRegistry,
    private readonly log?: Pick<FastifyBaseLogger, 'warn'>,
  ) {}

  notify(userIds: string[], message: OutgoingMessage) {
    for (const userId of userIds) {
      try {
        this.registry.sendToUser(userId, message)
      } catch (error) {
        // a broken socket must never fail the request that caused the event
        this.log?.warn({ err: error, userId, type: message.type }, 'realtime notify failed')
      }
    }
    return Promise.resolve()
  }
}
