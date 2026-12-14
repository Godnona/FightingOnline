import type { InvitesRepository } from '@/repositories/invites-repository'
import type { RoomsRepository } from '@/repositories/rooms-repository'
import type { Deadlines } from '@/services/realtime/deadlines'
import { InviteNotFoundError } from '@/use-cases/_errors/invite-errors'
import type { CreateInviteRoomUseCase } from '@/use-cases/rooms/create-invite-room'
import { presentRoom, type RoomView } from '@/use-cases/rooms/room-events'

import type { InviteEvents, InviteView } from './invite-events'
import { ensureNotInRoom, type InviteAction } from './invite-rules'

export type AcceptInviteResponse = { invite: InviteView; room: RoomView }

/** the invited friend says yes: a room is created with both of them, waiting for the host */
export class AcceptInviteUseCase {
  constructor(
    private readonly invites: InvitesRepository,
    private readonly rooms: RoomsRepository,
    private readonly deadlines: Deadlines,
    private readonly events: InviteEvents,
    private readonly createRoom: CreateInviteRoomUseCase,
  ) {}

  async execute({ userId, inviteId }: InviteAction): Promise<AcceptInviteResponse> {
    const invite = await this.invites.findById(inviteId)
    if (invite?.inviteeId !== userId) throw new InviteNotFoundError()
    // either one may have joined a room since the invite was sent
    await ensureNotInRoom(this.rooms, [invite.inviterId, invite.inviteeId])

    const result = await this.invites.accept(inviteId)
    if (result.status === 'not_pending') throw new InviteNotFoundError()

    this.deadlines.clear(inviteId)
    for (const other of result.cancelled) {
      this.deadlines.clear(other.id)
      await this.events.ended(other)
    }

    const room = await this.createRoom.execute({ invite: result.invite })
    await this.events.ended(result.invite, room.id)
    return { invite: await this.events.present(result.invite), room: presentRoom(room) }
  }
}
