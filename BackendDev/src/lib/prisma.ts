import { PrismaPg } from '@prisma/adapter-pg'

import { env } from '@/env'
import { PrismaClient } from '@/generated/prisma/client'
import { logger } from '@/lib/logger'

const log = logger.child({ module: 'database' })

// neon suspends an idle database and drops its connections. the adapter already keeps those
// errors from crashing the process, here they get logged and a slow wake-up can't hang a request
const adapter = new PrismaPg(
  {
    connectionString: env.DATABASE_URL,
    max: env.DATABASE_POOL_MAX,
    connectionTimeoutMillis: 15_000,
    idleTimeoutMillis: 30_000,
  },
  {
    onPoolError: (err) => log.warn({ err }, 'idle database connection dropped'),
    onConnectionError: (err) => log.warn({ err }, 'database connection error'),
  },
)

export const prisma = new PrismaClient({ adapter })
