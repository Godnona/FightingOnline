import { z } from 'zod'

/** every message, both ways: { type, id?, payload? } */
export const incomingMessageSchema = z.object({
  type: z.string().min(1).max(64),
  // echoed back on the answer, so the game can match request and response
  id: z.string().min(1).max(64).optional(),
  payload: z.unknown().optional(),
})

export type IncomingMessage = z.infer<typeof incomingMessageSchema>

export type OutgoingMessage = {
  type: string
  id?: string
  payload?: unknown
}

/**
 * The build's version values (docs/match-contract.md, "Build version"). Optional in auth, but
 * matchmaking needs them: it only pairs players running the same simulation and configuration.
 */
export const buildVersionSchema = z.object({
  simulationVersion: z.string().trim().min(1).max(32),
  configurationHash: z
    .string()
    .regex(/^[a-f0-9]{64}$/i, 'a SHA-256 in hex: 64 characters')
    .transform((hash) => hash.toLowerCase()),
})

export type BuildVersion = z.output<typeof buildVersionSchema>

export const authPayloadSchema = z
  .object({
    accessToken: z.string().min(1).max(4096),
    simulationVersion: buildVersionSchema.shape.simulationVersion.optional(),
    configurationHash: buildVersionSchema.shape.configurationHash.optional(),
  })
  .refine(
    (payload) =>
      (payload.simulationVersion === undefined) === (payload.configurationHash === undefined),
    {
      message: 'send simulationVersion and configurationHash together',
      path: ['configurationHash'],
    },
  )

/**
 * Close codes the game can act on (4000-4999 is the range for applications).
 * 1001 is the standard "going away", used when the server shuts down.
 */
export const CloseCode = {
  /** no, wrong or expired access token: refresh it and connect again */
  AUTH_FAILED: 4001,
  BANNED: 4003,
  /** no auth message within the time limit */
  AUTH_TIMEOUT: 4008,
  TOO_MANY_MESSAGES: 4029,
  TOO_MANY_CONNECTIONS: 4030,
  SERVER_SHUTDOWN: 1001,
} as const

export const errorMessage = (code: string, message: string, id?: string): OutgoingMessage => ({
  type: 'error',
  ...(id && { id }),
  payload: { code, message },
})
