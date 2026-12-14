import type { FastifyInstance } from 'fastify'

import { adminRoutes } from './routes/admin'
import { authRoutes } from './routes/auth'
import { health } from './routes/health'
import { inventoryRoutes } from './routes/inventory'
import { lobbyRoutes } from './routes/lobby'
import { profileRoutes } from './routes/profile'
import { socialRoutes } from './routes/social'

export async function registerRoutes(app: FastifyInstance) {
  await app.register(health)
  await app.register(authRoutes, { prefix: '/auth' })
  await app.register(profileRoutes)
  await app.register(socialRoutes)
  await app.register(lobbyRoutes)
  await app.register(inventoryRoutes)
  await app.register(adminRoutes, { prefix: '/admin' })
}
