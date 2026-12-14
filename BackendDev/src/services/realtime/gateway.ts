import { randomUUID } from 'node:crypto'

import type { FastifyBaseLogger } from 'fastify'
import type { RawData, WebSocket } from 'ws'

import { AccountBannedError } from '@/use-cases/_errors/auth-errors'
import { DomainError } from '@/use-cases/_errors/domain-error'

import type { ConnectionRegistry, RealtimeConnection } from './connection-registry'
import type { MessageRouter } from './message-router'
import {
  authPayloadSchema,
  CloseCode,
  errorMessage,
  incomingMessageSchema,
  type OutgoingMessage,
} from './protocol'

export type GatewayOptions = {
  /** the first message must be auth, within this time */
  authTimeoutMs: number
  /** a socket that misses a whole interval without answering a ping is dropped */
  heartbeatIntervalMs: number
  maxMessagesPerSecond: number
  /** pc and phone at the same time is fine, a pile of tabs is not */
  maxConnectionsPerUser: number
}

export const DEFAULT_GATEWAY_OPTIONS: GatewayOptions = {
  authTimeoutMs: 5_000,
  heartbeatIntervalMs: 30_000,
  maxMessagesPerSecond: 20,
  maxConnectionsPerUser: 5,
}

export type GatewayDependencies = {
  registry: ConnectionRegistry
  router: MessageRouter
  /** checks the access token, throws the auth domain errors */
  authenticate(accessToken: string): Promise<{ id: string }>
  /** every connection, right after auth.ok (the presence snapshot goes here) */
  onConnected?: (connection: RealtimeConnection) => void | Promise<void>
  /** the player had no connection and now has one (presence uses it) */
  onOnline?: (userId: string) => void | Promise<void>
  /** the player's last connection closed */
  onOffline?: (userId: string) => void | Promise<void>
}

type Hook<Arg> = ((arg: Arg) => void | Promise<void>) | undefined

/** ws hands text frames as a Buffer, an ArrayBuffer or a list of Buffers */
function rawToText(data: RawData): string {
  if (Array.isArray(data)) return Buffer.concat(data).toString('utf8')
  if (Buffer.isBuffer(data)) return data.toString('utf8')
  return Buffer.from(new Uint8Array(data)).toString('utf8')
}

export class RealtimeGateway {
  private readonly options: GatewayOptions

  constructor(
    private readonly deps: GatewayDependencies,
    options: Partial<GatewayOptions> = {},
  ) {
    this.options = { ...DEFAULT_GATEWAY_OPTIONS, ...options }
  }

  handle(socket: WebSocket, log: FastifyBaseLogger) {
    const { registry, router } = this.deps
    const options = this.options

    let connection: RealtimeConnection | null = null
    let authenticating = false
    let alive = true
    let windowStart = Date.now()
    let windowCount = 0

    const send = (message: OutgoingMessage) => {
      if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message))
    }
    const close = (code: number, reason: string) => {
      if (socket.readyState === socket.OPEN || socket.readyState === socket.CONNECTING) {
        socket.close(code, reason)
      }
    }
    /** hooks run on their own: a failure is logged, never breaks the connection */
    const fireHook = <Arg>(hook: Hook<Arg>, arg: Arg, userId: string) => {
      if (!hook) return
      new Promise<void>((resolve) => resolve(hook(arg))).catch((error: unknown) =>
        log.error({ err: error, userId }, 'realtime hook failed'),
      )
    }

    const authTimer = setTimeout(() => {
      if (connection) return
      send(errorMessage('AUTH_TIMEOUT', 'Send the auth message right after connecting'))
      close(CloseCode.AUTH_TIMEOUT, 'auth timeout')
    }, options.authTimeoutMs)

    const heartbeat = setInterval(() => {
      if (!alive) {
        log.info({ userId: connection?.userId }, 'realtime connection dropped: no pong')
        socket.terminate()
        return
      }
      alive = false
      socket.ping()
    }, options.heartbeatIntervalMs)

    const authenticate = async (type: string, id: string | undefined, payload: unknown) => {
      if (type !== 'auth') {
        send(errorMessage('AUTHENTICATION_REQUIRED', 'The first message must be auth', id))
        close(CloseCode.AUTH_FAILED, 'authentication required')
        return
      }
      // a second auth while the first is checked is ignored
      if (authenticating) return
      authenticating = true

      const parsed = authPayloadSchema.safeParse(payload)
      if (!parsed.success) {
        send({
          type: 'error',
          ...(id && { id }),
          payload: {
            code: 'VALIDATION_ERROR',
            message:
              'auth needs payload.accessToken (and, together, simulationVersion and configurationHash)',
            details: {
              issues: parsed.error.issues.map((issue) => ({
                path: issue.path.join('.'),
                message: issue.message,
              })),
            },
          },
        })
        close(CloseCode.AUTH_FAILED, 'invalid auth message')
        return
      }

      try {
        const user = await this.deps.authenticate(parsed.data.accessToken)
        if (socket.readyState !== socket.OPEN) return

        if (registry.connectionsOf(user.id).length >= options.maxConnectionsPerUser) {
          send(
            errorMessage('TOO_MANY_CONNECTIONS', 'Too many open connections for this player', id),
          )
          close(CloseCode.TOO_MANY_CONNECTIONS, 'too many connections')
          return
        }

        clearTimeout(authTimer)
        const { simulationVersion, configurationHash } = parsed.data
        connection = {
          id: randomUUID(),
          userId: user.id,
          build:
            simulationVersion && configurationHash
              ? { simulationVersion, configurationHash }
              : null,
          send,
          close,
        }
        const { firstForUser } = registry.add(connection)
        log.info({ userId: user.id, connectionId: connection.id }, 'realtime connection opened')

        send({
          type: 'auth.ok',
          ...(id && { id }),
          payload: {
            userId: user.id,
            heartbeatIntervalSeconds: Math.round(options.heartbeatIntervalMs / 1000),
          },
        })
        fireHook(this.deps.onConnected, connection, user.id)
        if (firstForUser) fireHook(this.deps.onOnline, user.id, user.id)
      } catch (error) {
        if (error instanceof AccountBannedError) {
          send(errorMessage(error.code, error.message, id))
          close(CloseCode.BANNED, 'account banned')
        } else if (error instanceof DomainError) {
          // ACCESS_TOKEN_EXPIRED or INVALID_ACCESS_TOKEN: refresh and connect again
          send(errorMessage(error.code, error.message, id))
          close(CloseCode.AUTH_FAILED, 'authentication failed')
        } else {
          log.error({ err: error }, 'realtime authentication failed')
          send(errorMessage('INTERNAL_SERVER_ERROR', 'Internal server error', id))
          close(1011, 'internal error')
        }
      } finally {
        authenticating = false
      }
    }

    const route = async (
      current: RealtimeConnection,
      type: string,
      id: string | undefined,
      payload: unknown,
    ) => {
      if (type === 'auth') {
        send(errorMessage('ALREADY_AUTHENTICATED', 'This connection is already signed in', id))
        return
      }
      // app level keep-alive for clients that can't see protocol pings
      if (type === 'ping') {
        send({ type: 'pong', ...(id && { id }) })
        return
      }

      try {
        const result = await router.dispatch(
          { connection: current, userId: current.userId, messageId: id },
          type,
          payload,
        )
        if (result.status === 'unknown_type') {
          send(errorMessage('UNKNOWN_MESSAGE_TYPE', `Unknown message type: ${type}`, id))
        } else if (result.status === 'invalid_payload') {
          send({
            type: 'error',
            ...(id && { id }),
            payload: {
              code: 'VALIDATION_ERROR',
              message: 'Invalid payload',
              details: { issues: result.issues },
            },
          })
        }
      } catch (error) {
        if (error instanceof DomainError) {
          send({
            type: 'error',
            ...(id && { id }),
            payload: {
              code: error.code,
              message: error.message,
              ...(error.details !== undefined && { details: error.details }),
            },
          })
          return
        }
        log.error({ err: error, type }, 'realtime handler failed')
        send(errorMessage('INTERNAL_SERVER_ERROR', 'Internal server error', id))
      }
    }

    const onMessage = async (data: RawData, isBinary: boolean) => {
      alive = true

      const now = Date.now()
      if (now - windowStart >= 1000) {
        windowStart = now
        windowCount = 0
      }
      if (++windowCount > options.maxMessagesPerSecond) {
        send(errorMessage('RATE_LIMITED', 'Too many messages'))
        close(CloseCode.TOO_MANY_MESSAGES, 'too many messages')
        return
      }

      if (isBinary) {
        send(errorMessage('INVALID_MESSAGE', 'Messages must be JSON text'))
        return
      }

      let json: unknown
      try {
        json = JSON.parse(rawToText(data))
      } catch {
        send(errorMessage('INVALID_MESSAGE', 'Messages must be valid JSON'))
        return
      }

      const parsed = incomingMessageSchema.safeParse(json)
      if (!parsed.success) {
        send(errorMessage('INVALID_MESSAGE', 'Messages look like { "type": "...", "payload": {} }'))
        return
      }

      const { type, id, payload } = parsed.data
      if (connection) await route(connection, type, id, payload)
      else await authenticate(type, id, payload)
    }

    socket.on('pong', () => {
      alive = true
    })
    socket.on('message', (data, isBinary) => void onMessage(data, isBinary))
    socket.on('error', (error) => log.warn({ err: error }, 'realtime socket error'))
    socket.on('close', () => {
      clearTimeout(authTimer)
      clearInterval(heartbeat)
      if (!connection) return

      const { lastForUser } = registry.remove(connection)
      log.info(
        { userId: connection.userId, connectionId: connection.id },
        'realtime connection closed',
      )
      if (lastForUser) fireHook(this.deps.onOffline, connection.userId, connection.userId)
    })
  }
}
