import { z } from 'zod'

type ErrorStatus = 400 | 401 | 403 | 404 | 409 | 429 | 503

export type ErrorCodes = Partial<Record<ErrorStatus, readonly string[]>>

// code stays a plain string so an unexpected code can never break the response serializer
const errorBody = () =>
  z.object({
    code: z.string(),
    message: z.string().meta({ description: 'For debugging only, it can change' }),
    details: z.unknown().optional(),
  })

/** documents the error codes of a route, one response per status */
export function errorResponses(...groups: ErrorCodes[]) {
  const merged = new Map<ErrorStatus, Set<string>>()
  for (const group of groups) {
    for (const [status, codes] of Object.entries(group) as [`${ErrorStatus}`, string[]][]) {
      const key = Number(status) as ErrorStatus
      const set = merged.get(key) ?? new Set<string>()
      codes.forEach((code) => set.add(code))
      merged.set(key, set)
    }
  }

  return Object.fromEntries(
    [...merged].map(([status, codes]) => {
      const list = [...codes]
      const schema = errorBody()
        .extend({ code: z.string().meta({ examples: list }) })
        .meta({ description: list.map((code) => `\`${code}\``).join(', ') })
      return [status, schema]
    }),
  )
}

export const VALIDATION_ERRORS: ErrorCodes = { 400: ['VALIDATION_ERROR'] }

export const RATE_LIMIT_ERRORS: ErrorCodes = { 429: ['RATE_LIMITED'] }

export const AUTHENTICATED_ERRORS: ErrorCodes = {
  401: ['AUTHENTICATION_REQUIRED', 'INVALID_ACCESS_TOKEN', 'ACCESS_TOKEN_EXPIRED'],
  403: ['ACCOUNT_BANNED'],
}

export const PROVIDER_ERRORS: ErrorCodes = {
  401: ['INVALID_PROVIDER_TOKEN'],
  503: ['PROVIDER_NOT_CONFIGURED', 'PROVIDER_UNAVAILABLE'],
}
