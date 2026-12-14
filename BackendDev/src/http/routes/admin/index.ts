import type { FastifyInstance } from 'fastify'

import { grantItems } from './grant-items'
import { setUserRole } from './set-user-role'

export async function adminRoutes(app: FastifyInstance) {
  await app.register(setUserRole)
  await app.register(grantItems)
}
