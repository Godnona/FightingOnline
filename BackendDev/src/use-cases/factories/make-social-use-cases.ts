import { presence, realtimeNotifier } from '@/services/websocket-service'
import { AcceptFriendRequestUseCase } from '@/use-cases/social/accept-friend-request'
import { CancelFriendRequestUseCase } from '@/use-cases/social/cancel-friend-request'
import { DeclineFriendRequestUseCase } from '@/use-cases/social/decline-friend-request'
import { FriendEvents } from '@/use-cases/social/friend-events'
import { ListFriendRequestsUseCase } from '@/use-cases/social/list-friend-requests'
import { ListFriendsUseCase } from '@/use-cases/social/list-friends'
import { RemoveFriendUseCase } from '@/use-cases/social/remove-friend'
import { SearchPlayersUseCase } from '@/use-cases/social/search-players'
import { SendFriendRequestUseCase } from '@/use-cases/social/send-friend-request'

import { makeFriendsRepository, makeUsersRepository } from './make-repositories'

const makeFriendEvents = () => new FriendEvents(makeFriendsRepository(), presence, realtimeNotifier)

export const makeSearchPlayersUseCase = () => new SearchPlayersUseCase(makeUsersRepository())
export const makeListFriendsUseCase = () =>
  new ListFriendsUseCase(makeFriendsRepository(), makeFriendEvents())
export const makeListFriendRequestsUseCase = () =>
  new ListFriendRequestsUseCase(makeFriendsRepository())
export const makeSendFriendRequestUseCase = () =>
  new SendFriendRequestUseCase(makeUsersRepository(), makeFriendsRepository(), makeFriendEvents())
export const makeAcceptFriendRequestUseCase = () =>
  new AcceptFriendRequestUseCase(makeFriendsRepository(), makeFriendEvents())
export const makeDeclineFriendRequestUseCase = () =>
  new DeclineFriendRequestUseCase(makeFriendsRepository())
export const makeCancelFriendRequestUseCase = () =>
  new CancelFriendRequestUseCase(makeFriendsRepository(), makeFriendEvents())
export const makeRemoveFriendUseCase = () =>
  new RemoveFriendUseCase(makeFriendsRepository(), makeFriendEvents())
