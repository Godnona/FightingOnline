import {
  inviteDeadlines,
  invitesRepository,
  presence,
  realtimeNotifier,
} from '@/services/websocket-service'
import { AcceptInviteUseCase } from '@/use-cases/invites/accept-invite'
import { CancelInviteUseCase } from '@/use-cases/invites/cancel-invite'
import { DeclineInviteUseCase } from '@/use-cases/invites/decline-invite'
import { EndPlayerInvitesUseCase } from '@/use-cases/invites/end-player-invites'
import { ExpireInviteUseCase } from '@/use-cases/invites/expire-invite'
import { InviteEvents } from '@/use-cases/invites/invite-events'
import { SendInviteUseCase } from '@/use-cases/invites/send-invite'

import {
  makeFriendsRepository,
  makeRoomsRepository,
  makeUsersRepository,
} from './make-repositories'
import { makeCreateInviteRoomUseCase } from './make-room-use-cases'

const makeInviteEvents = () => new InviteEvents(makeUsersRepository(), realtimeNotifier)

export const makeAcceptInviteUseCase = () =>
  new AcceptInviteUseCase(
    invitesRepository,
    makeRoomsRepository(),
    inviteDeadlines,
    makeInviteEvents(),
    makeCreateInviteRoomUseCase(),
  )
export const makeSendInviteUseCase = () =>
  new SendInviteUseCase(
    makeUsersRepository(),
    makeFriendsRepository(),
    presence,
    invitesRepository,
    makeRoomsRepository(),
    inviteDeadlines,
    makeInviteEvents(),
    makeAcceptInviteUseCase(),
  )
export const makeDeclineInviteUseCase = () =>
  new DeclineInviteUseCase(invitesRepository, inviteDeadlines, makeInviteEvents())
export const makeCancelInviteUseCase = () =>
  new CancelInviteUseCase(invitesRepository, inviteDeadlines, makeInviteEvents())
export const makeExpireInviteUseCase = () =>
  new ExpireInviteUseCase(invitesRepository, makeInviteEvents())
export const makeEndPlayerInvitesUseCase = () =>
  new EndPlayerInvitesUseCase(invitesRepository, inviteDeadlines, makeInviteEvents())
