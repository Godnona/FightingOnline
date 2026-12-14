import type { BuildVersion, OutgoingMessage } from './protocol'

export interface RealtimeConnection {
  readonly id: string
  readonly userId: string
  /** what the game reported in auth; null when it didn't (older builds) */
  readonly build: BuildVersion | null
  send(message: OutgoingMessage): void
  close(code: number, reason: string): void
}

/**
 * Who is connected right now. In memory while there is one instance; a redis version
 * (upstash) takes its place when the api runs on more than one.
 */
export interface ConnectionRegistry {
  /** firstForUser: the player had no connection before, so they just came online */
  add(connection: RealtimeConnection): { firstForUser: boolean }

  /** lastForUser: it was the player's last connection, so they just went offline */
  remove(connection: RealtimeConnection): { lastForUser: boolean }

  /** sends to every connection of the player, returns how many got it */
  sendToUser(userId: string, message: OutgoingMessage): number

  isOnline(userId: string): boolean

  connectionsOf(userId: string): RealtimeConnection[]

  count(): number

  /** how many different players have at least one connection */
  onlineUserCount(): number
}

export class InMemoryConnectionRegistry implements ConnectionRegistry {
  private readonly byUser = new Map<string, Set<RealtimeConnection>>()

  add(connection: RealtimeConnection) {
    const connections = this.byUser.get(connection.userId) ?? new Set()
    const firstForUser = connections.size === 0
    connections.add(connection)
    this.byUser.set(connection.userId, connections)
    return { firstForUser }
  }

  remove(connection: RealtimeConnection) {
    const connections = this.byUser.get(connection.userId)
    if (!connections?.delete(connection)) return { lastForUser: false }
    if (connections.size > 0) return { lastForUser: false }
    this.byUser.delete(connection.userId)
    return { lastForUser: true }
  }

  sendToUser(userId: string, message: OutgoingMessage) {
    const connections = this.byUser.get(userId)
    if (!connections) return 0
    for (const connection of connections) connection.send(message)
    return connections.size
  }

  isOnline(userId: string) {
    return this.byUser.has(userId)
  }

  connectionsOf(userId: string) {
    return [...(this.byUser.get(userId) ?? [])]
  }

  onlineUserCount() {
    return this.byUser.size
  }

  count() {
    let total = 0
    for (const connections of this.byUser.values()) total += connections.size
    return total
  }
}
