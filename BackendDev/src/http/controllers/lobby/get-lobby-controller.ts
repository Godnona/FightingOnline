import type { FastifyReply, FastifyRequest } from 'fastify'

import { presentLobbyRoom } from '@/http/presenters/lobby-presenters'
import { makeGetLobbyUseCase } from '@/use-cases/factories/make-room-use-cases'

export async function getLobbyController(_request: FastifyRequest, reply: FastifyReply) {
  const { onlinePlayers, rooms } = await makeGetLobbyUseCase().execute()
  return reply.send({ onlinePlayers, rooms: rooms.map(presentLobbyRoom) })
}
