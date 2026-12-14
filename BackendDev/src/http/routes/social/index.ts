import type { FastifyInstance } from 'fastify'

import { acceptFriendRequest } from './accept-friend-request'
import { cancelFriendRequest } from './cancel-friend-request'
import { declineFriendRequest } from './decline-friend-request'
import { listFriendRequests } from './list-friend-requests'
import { listFriends } from './list-friends'
import { removeFriend } from './remove-friend'
import { searchPlayers } from './search-players'
import { sendFriendRequest } from './send-friend-request'

export async function socialRoutes(app: FastifyInstance) {
  await app.register(searchPlayers)
  await app.register(listFriends)
  await app.register(listFriendRequests)
  await app.register(sendFriendRequest)
  await app.register(acceptFriendRequest)
  await app.register(declineFriendRequest)
  await app.register(cancelFriendRequest)
  await app.register(removeFriend)
}
