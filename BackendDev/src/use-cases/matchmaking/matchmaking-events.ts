import type { RoomWithMembers } from '@/repositories/rooms-repository'
import type { RealtimeNotifier } from '@/services/realtime/notifier'

export type MatchCancelReason = 'declined' | 'timeout' | 'player_left' | 'player_offline'

/** what matched players get. Contract: docs/websocket-protocol.md, "Matchmaking" */
export class MatchmakingEvents {
  constructor(private readonly notifier: RealtimeNotifier) {}

  /** an opponent was found: accept (or decline) before acceptDeadline */
  matched(room: RoomWithMembers) {
    return this.notifier.notify(
      room.members.map((member) => member.player.id),
      {
        type: 'matchmaking.matched',
        payload: { roomId: room.id, acceptDeadline: room.acceptDeadline?.toISOString() ?? null },
      },
    )
  }

  /**
   * the match didn't happen. searching: true for who stays in the room, which is looking for a
   * new opponent; false for who is out (declined, didn't answer, left)
   */
  cancelled(userIds: string[], roomId: string, reason: MatchCancelReason, searching: boolean) {
    return this.notifier.notify(userIds, {
      type: 'matchmaking.cancelled',
      payload: { roomId, reason, searching },
    })
  }
}
