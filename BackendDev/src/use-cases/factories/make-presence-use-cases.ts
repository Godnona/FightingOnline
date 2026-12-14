import { presence, realtimeNotifier } from '@/services/websocket-service'
import { GetFriendsPresenceUseCase } from '@/use-cases/presence/get-friends-presence'
import { PublishPresenceUseCase } from '@/use-cases/presence/publish-presence'

import { makeFriendsRepository } from './make-repositories'

export const makePublishPresenceUseCase = () =>
  new PublishPresenceUseCase(makeFriendsRepository(), presence, realtimeNotifier)
export const makeGetFriendsPresenceUseCase = () =>
  new GetFriendsPresenceUseCase(makeFriendsRepository(), presence)
