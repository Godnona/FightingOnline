import { EventEmitter } from 'node:events'

import type { FastifyBaseLogger } from 'fastify'
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest'
import type { WebSocket } from 'ws'

import { InMemoryConnectionRegistry } from '@/services/realtime/connection-registry'
import { RealtimeGateway } from '@/services/realtime/gateway'
import { MessageRouter } from '@/services/realtime/message-router'
import { InvalidAccessTokenError } from '@/use-cases/_errors/auth-errors'

/** just enough of a ws socket to drive the gateway by hand */
class FakeSocket extends EventEmitter {
  readonly CONNECTING = 0
  readonly OPEN = 1
  readyState = 1
  sent: { type: string; payload?: Record<string, unknown> }[] = []
  closeCode: number | null = null
  pings = 0
  terminated = false

  send(data: string) {
    this.sent.push(JSON.parse(data) as FakeSocket['sent'][number])
  }
  ping() {
    this.pings++
  }
  close(code: number) {
    this.closeCode = code
    this.readyState = 3
    this.emit('close', code)
  }
  terminate() {
    this.terminated = true
    this.readyState = 3
    this.emit('close', 1006)
  }
  receive(message: unknown) {
    this.emit('message', Buffer.from(JSON.stringify(message)), false)
  }
}

const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as unknown as FastifyBaseLogger

describe('RealtimeGateway', () => {
  let registry: InMemoryConnectionRegistry
  let onOnline: Mock<(userId: string) => Promise<void>>
  let onOffline: Mock<(userId: string) => Promise<void>>
  let gateway: RealtimeGateway

  beforeEach(() => {
    vi.useFakeTimers()
    registry = new InMemoryConnectionRegistry()
    onOnline = vi.fn(() => Promise.resolve())
    onOffline = vi.fn(() => Promise.resolve())
    gateway = new RealtimeGateway(
      {
        registry,
        router: new MessageRouter(),
        authenticate: (token) =>
          token.startsWith('token:')
            ? Promise.resolve({ id: token.slice(6) })
            : Promise.reject(new InvalidAccessTokenError()),
        onOnline,
        onOffline,
      },
      { heartbeatIntervalMs: 1000 },
    )
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const open = async (userId: string) => {
    const socket = new FakeSocket()
    gateway.handle(socket as unknown as WebSocket, log)
    socket.receive({ type: 'auth', payload: { accessToken: `token:${userId}` } })
    await vi.waitFor(() => expect(socket.sent.at(-1)?.type).toBe('auth.ok'))
    return socket
  }

  it('fires online on the first connection and offline on the last one', async () => {
    const pc = await open('ana')
    const phone = await open('ana')
    expect(onOnline).toHaveBeenCalledOnce()
    expect(onOnline).toHaveBeenCalledWith('ana')

    pc.close(1000)
    expect(onOffline).not.toHaveBeenCalled()
    expect(registry.isOnline('ana')).toBe(true)

    phone.close(1000)
    expect(onOffline).toHaveBeenCalledExactlyOnceWith('ana')
    expect(registry.isOnline('ana')).toBe(false)
  })

  it('never registers a connection that failed auth', () => {
    const socket = new FakeSocket()
    gateway.handle(socket as unknown as WebSocket, log)

    socket.receive({ type: 'auth', payload: { accessToken: 'nope' } })

    return vi.waitFor(() => {
      expect(socket.closeCode).toBe(4001)
      expect(registry.count()).toBe(0)
      expect(onOnline).not.toHaveBeenCalled()
      expect(onOffline).not.toHaveBeenCalled()
    })
  })

  it('drops a socket that stops answering pings', async () => {
    const socket = await open('ana')

    vi.advanceTimersByTime(1000)
    expect(socket.pings).toBe(1)
    socket.emit('pong')

    vi.advanceTimersByTime(1000)
    expect(socket.pings).toBe(2)
    expect(socket.terminated).toBe(false)

    // no pong this time
    vi.advanceTimersByTime(1000)
    expect(socket.terminated).toBe(true)
    expect(onOffline).toHaveBeenCalledExactlyOnceWith('ana')
  })

  it('a hook that fails is logged, not thrown', async () => {
    onOnline.mockRejectedValueOnce(new Error('redis down'))

    await open('ana')

    await vi.waitFor(() => expect(log.error).toHaveBeenCalled())
  })
})
