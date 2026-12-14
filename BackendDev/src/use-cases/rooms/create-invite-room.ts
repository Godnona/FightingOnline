import { DEFAULT_MAP_ID, DEFAULT_MODE, GAME_MODES } from '@/lib/game-catalog'
import type { Invite } from '@/repositories/invites-repository'
import type { RoomsRepository, RoomWithMembers } from '@/repositories/rooms-repository'
import type { UsersRepository } from '@/repositories/users-repository'

import type { RoomEvents } from './room-events'
import { createWithFreshCode, defaultRoomName } from './room-rules'

/**
 * A friend accepted an invite: the room exists right away, waiting, with both players in it.
 * The inviter is the host and starts the selection when ready.
 */
export class CreateInviteRoomUseCase {
  constructor(
    private readonly rooms: RoomsRepository,
    private readonly users: UsersRepository,
    private readonly events: RoomEvents,
  ) {}

  async execute({ invite }: { invite: Invite }): Promise<RoomWithMembers> {
    const inviter = await this.users.findById(invite.inviterId)
    const room = await createWithFreshCode(this.rooms, {
      name: defaultRoomName(inviter?.displayName ?? 'Player'),
      hostId: invite.inviterId,
      mode: DEFAULT_MODE,
      mapId: DEFAULT_MAP_ID,
      maxPlayers: GAME_MODES[DEFAULT_MODE].maxPlayers,
      visibility: 'PRIVATE',
      inviteId: invite.id,
      source: 'INVITE',
      members: [{ userId: invite.inviterId }, { userId: invite.inviteeId }],
    })
    await this.events.state(room)
    return room
  }
}
