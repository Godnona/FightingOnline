import type { ConnectionRegistry } from './connection-registry'

/** in_match is set by the matches (week 7); a player with no connection is offline */
export const PRESENCE_STATUSES = ['online', 'in_match', 'offline'] as const
export type PresenceStatus = (typeof PRESENCE_STATUSES)[number]

/** async so a Redis version (several instances) can take its place */
export interface Presence {
  statusOf(userId: string): Promise<PresenceStatus>
  statusesOf(userIds: string[]): Promise<Map<string, PresenceStatus>>

  /** players online right now (in a match counts) */
  onlineCount(): Promise<number>
}

/** reads the connection registry of this process, plus who is in a match */
export class PresenceTracker implements Presence {
  private readonly inMatch = new Set<string>()

  constructor(private readonly registry: ConnectionRegistry) {}

  private current(userId: string): PresenceStatus {
    if (!this.registry.isOnline(userId)) return 'offline'
    return this.inMatch.has(userId) ? 'in_match' : 'online'
  }

  statusOf(userId: string) {
    return Promise.resolve(this.current(userId))
  }

  statusesOf(userIds: string[]) {
    return Promise.resolve(new Map(userIds.map((id) => [id, this.current(id)] as const)))
  }

  onlineCount() {
    return Promise.resolve(this.registry.onlineUserCount())
  }

  /**
   * the flag outlives a dropped connection, so a player who reconnects mid match is still
   * in_match. Returns whether the status the friends see changed.
   */
  setInMatch(userId: string, inMatch: boolean): boolean {
    const before = this.current(userId)
    if (inMatch) this.inMatch.add(userId)
    else this.inMatch.delete(userId)
    return this.current(userId) !== before
  }
}
