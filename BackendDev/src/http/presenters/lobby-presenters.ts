import type { RoomWithMembers } from '@/repositories/rooms-repository'

import { presentPlayer } from './social-presenters'

/** a room in the lobby list: enough to show it and join it by code */
export function presentLobbyRoom(room: RoomWithMembers) {
  const host = room.members.find((member) => member.player.id === room.hostId)
  return {
    id: room.id,
    code: room.code,
    mode: room.mode,
    mapId: room.mapId,
    players: room.members.length,
    maxPlayers: room.maxPlayers,
    host: host ? presentPlayer(host.player) : null,
  }
}
