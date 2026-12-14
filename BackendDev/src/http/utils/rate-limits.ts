import { env } from '@/env'

export const authRateLimit = {
  max: env.AUTH_RATE_LIMIT_MAX,
  timeWindow: env.AUTH_RATE_LIMIT_WINDOW_SECONDS * 1000,
}

// player search and friend requests: enough for a person, not for a script crawling names
export const socialRateLimit = { max: 30, timeWindow: 60 * 1000 }
