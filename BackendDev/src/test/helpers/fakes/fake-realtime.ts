import type { RealtimeNotifier } from '@/services/realtime/notifier'
import type { Presence, PresenceStatus } from '@/services/realtime/presence'
import type { OutgoingMessage } from '@/services/realtime/protocol'

/** records every push, so tests can check who got what */
export class FakeNotifier implements RealtimeNotifier {
  readonly sent: { userId: string; message: OutgoingMessage }[] = []

  notify(userIds: string[], message: OutgoingMessage) {
    for (const userId of userIds) this.sent.push({ userId, message })
    return Promise.resolve()
  }

  to(userId: string) {
    return this.sent.filter((item) => item.userId === userId).map((item) => item.message)
  }
}

/** everyone is offline unless a test says otherwise */
export class FakePresence implements Presence {
  readonly statuses = new Map<string, PresenceStatus>()

  statusOf(userId: string) {
    return Promise.resolve(this.statuses.get(userId) ?? 'offline')
  }

  statusesOf(userIds: string[]) {
    return Promise.resolve(
      new Map(userIds.map((id) => [id, this.statuses.get(id) ?? 'offline'] as const)),
    )
  }

  onlineCount() {
    return Promise.resolve([...this.statuses.values()].filter((s) => s !== 'offline').length)
  }
}
