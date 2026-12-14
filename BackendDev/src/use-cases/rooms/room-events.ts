import type { RoomWithMembers } from '@/repositories/rooms-repository'
import type { RealtimeNotifier } from '@/services/realtime/notifier'

export type RoomView = ReturnType<typeof presentRoom>

export type SelectionCancelReason = 'player_left' | 'player_offline' | 'player_kicked'

const PHASES = {
  WAITING: 'waiting',
  CONFIRMING: 'confirming',
  SELECTING: 'selecting',
  LOCKED: 'locked',
} as const

const SOURCES = { CUSTOM: 'custom', INVITE: 'invite', MATCHMAKING: 'matchmaking' } as const

/** a room as the game sees it */
export function presentRoom(room: RoomWithMembers) {
  return {
    id: room.id,
    name: room.name,
    code: room.code,
    hostId: room.hostId,
    mode: room.mode,
    mapId: room.mapId,
    maxPlayers: room.maxPlayers,
    visibility: room.visibility === 'PUBLIC' ? 'public' : 'private',
    /** custom (made by a player), invite or matchmaking */
    source: SOURCES[room.source],
    /**
     * waiting: gather (a matchmaking room waiting is looking for an opponent). confirming: both
     * accept the match. selecting: pick. locked: picks are final
     */
    phase: PHASES[room.phase],
    acceptDeadline: room.acceptDeadline?.toISOString() ?? null,
    selectionDeadline: room.selectionDeadline?.toISOString() ?? null,
    players: room.members.map((member) => ({
      ...member.player,
      characterId: member.characterId,
      serumIds: member.serumIds,
      ready: member.ready,
      isHost: member.player.id === room.hostId,
    })),
  }
}

const memberIds = (room: RoomWithMembers) => room.members.map((member) => member.player.id)

/** what the players of a room get. Contract: docs/websocket-protocol.md */
export class RoomEvents {
  constructor(private readonly notifier: RealtimeNotifier) {}

  /** the whole room, after any change */
  state(room: RoomWithMembers) {
    return this.notifier.notify(memberIds(room), {
      type: 'room.state',
      payload: { room: presentRoom(room) },
    })
  }

  kicked(userId: string, roomId: string) {
    return this.notifier.notify([userId], { type: 'room.kicked', payload: { roomId } })
  }

  /** the host pressed Start: open the selection screen, the timer runs on the server */
  selectionStarted(room: RoomWithMembers) {
    return this.notifier.notify(memberIds(room), {
      type: 'room.selection.started',
      payload: {
        roomId: room.id,
        selectionDeadline: room.selectionDeadline?.toISOString() ?? null,
      },
    })
  }

  /**
   * picks are final: go to the loading scene. autoFilled: who had no character when the time
   * ran out and got a random one (serums are never filled)
   */
  selectionLocked(room: RoomWithMembers, autoFilled: string[] = []) {
    return this.notifier.notify(memberIds(room), {
      type: 'room.selection.locked',
      payload: {
        roomId: room.id,
        players: room.members.map((member) => ({
          id: member.player.id,
          characterId: member.characterId,
          serumIds: member.serumIds,
          autoFilled: autoFilled.includes(member.player.id),
        })),
      },
    })
  }

  /** a player left during the selection: back to the waiting room */
  selectionCancelled(room: RoomWithMembers, reason: SelectionCancelReason) {
    return this.notifier.notify(memberIds(room), {
      type: 'room.selection.cancelled',
      payload: { roomId: room.id, reason },
    })
  }
}
