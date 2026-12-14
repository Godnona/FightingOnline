import { logger } from '@/lib/logger'
import { InMemoryInvitesRepository } from '@/repositories/memory/in-memory-invites-repository'
import { InMemoryMatchmakingQueue } from '@/repositories/memory/in-memory-matchmaking-queue'

import { InMemoryConnectionRegistry } from './realtime/connection-registry'
import { TimerDeadlines } from './realtime/deadlines'
import { MessageRouter } from './realtime/message-router'
import { RegistryNotifier } from './realtime/notifier'
import { PresenceTracker } from './realtime/presence'
import type { OutgoingMessage } from './realtime/protocol'

/** one per process: who is connected, and the handlers for each message type */
export const connectionRegistry = new InMemoryConnectionRegistry()
export const realtimeRouter = new MessageRouter()
export const presence = new PresenceTracker(connectionRegistry)
export const realtimeNotifier = new RegistryNotifier(connectionRegistry, logger)

/** friend invites live with the connections: in this process, Redis when there are more */
export const invitesRepository = new InMemoryInvitesRepository()
export const inviteDeadlines = new TimerDeadlines()
/** the 60-second selection timer of each room */
export const roomDeadlines = new TimerDeadlines()
/** players looking for a 1v1 match */
export const matchmakingQueue = new InMemoryMatchmakingQueue()

/** pushes a message to every connection of a player. Returns how many got it (0: offline) */
export function sendMessage(userId: string, message: OutgoingMessage): number {
  return connectionRegistry.sendToUser(userId, message)
}
