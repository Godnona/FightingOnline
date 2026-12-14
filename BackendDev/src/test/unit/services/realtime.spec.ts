import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'

import {
  InMemoryConnectionRegistry,
  type RealtimeConnection,
} from '@/services/realtime/connection-registry'
import { TimerDeadlines } from '@/services/realtime/deadlines'
import { MessageRouter } from '@/services/realtime/message-router'
import type { OutgoingMessage } from '@/services/realtime/protocol'

const fakeConnection = (userId: string) => {
  const sent: OutgoingMessage[] = []
  const connection: RealtimeConnection = {
    id: `${userId}-${Math.random()}`,
    userId,
    build: null,
    send: (message) => void sent.push(message),
    close: () => undefined,
  }
  return { connection, sent }
}

describe('InMemoryConnectionRegistry', () => {
  it('tells when a player comes online and goes offline, across devices', () => {
    const registry = new InMemoryConnectionRegistry()
    const pc = fakeConnection('ana')
    const phone = fakeConnection('ana')

    expect(registry.add(pc.connection)).toEqual({ firstForUser: true })
    expect(registry.add(phone.connection)).toEqual({ firstForUser: false })
    expect(registry.isOnline('ana')).toBe(true)
    expect(registry.count()).toBe(2)

    expect(registry.remove(pc.connection)).toEqual({ lastForUser: false })
    expect(registry.remove(phone.connection)).toEqual({ lastForUser: true })
    expect(registry.isOnline('ana')).toBe(false)
    // removing twice is harmless
    expect(registry.remove(phone.connection)).toEqual({ lastForUser: false })
  })

  it('sends to every connection of a player', () => {
    const registry = new InMemoryConnectionRegistry()
    const pc = fakeConnection('ana')
    const phone = fakeConnection('ana')
    const other = fakeConnection('bia')
    registry.add(pc.connection)
    registry.add(phone.connection)
    registry.add(other.connection)

    expect(registry.sendToUser('ana', { type: 'hello' })).toBe(2)
    expect(registry.sendToUser('nobody', { type: 'hello' })).toBe(0)
    expect(pc.sent).toEqual([{ type: 'hello' }])
    expect(phone.sent).toEqual([{ type: 'hello' }])
    expect(other.sent).toEqual([])
  })
})

describe('MessageRouter', () => {
  const context = { connection: fakeConnection('ana').connection, userId: 'ana' }

  it('runs the handler of the type with the parsed payload', async () => {
    const received: unknown[] = []
    const router = new MessageRouter().on('echo', {
      payload: z.object({ text: z.string().trim() }),
      handle: (_context, payload) => void received.push(payload),
    })

    expect(await router.dispatch(context, 'echo', { text: ' hi ' })).toEqual({ status: 'handled' })
    expect(received).toEqual([{ text: 'hi' }])
  })

  it('reports unknown types and invalid payloads', async () => {
    const router = new MessageRouter().on('echo', {
      payload: z.object({ text: z.string() }),
      handle: () => undefined,
    })

    expect(await router.dispatch(context, 'nope', {})).toEqual({ status: 'unknown_type' })
    expect(await router.dispatch(context, 'echo', { text: 1 })).toMatchObject({
      status: 'invalid_payload',
      issues: [{ path: 'text' }],
    })
  })

  it('refuses two handlers for one type', () => {
    const router = new MessageRouter().on('echo', {
      payload: z.object({}),
      handle: () => undefined,
    })

    expect(() => router.on('echo', { payload: z.object({}), handle: () => undefined })).toThrow()
  })
})

describe('TimerDeadlines', () => {
  it('calls the handler once the id is due, and not after clear or a new date', () => {
    vi.useFakeTimers()
    const due: string[] = []
    const deadlines = new TimerDeadlines()
    deadlines.onDue((id) => due.push(id))

    deadlines.set('a', new Date(Date.now() + 1000))
    deadlines.set('b', new Date(Date.now() + 1000))
    deadlines.clear('b')
    deadlines.set('c', new Date(Date.now() + 1000))
    deadlines.set('c', new Date(Date.now() + 5000))

    vi.advanceTimersByTime(1000)
    expect(due).toEqual(['a'])
    vi.advanceTimersByTime(4000)
    expect(due).toEqual(['a', 'c'])
    vi.useRealTimers()
  })
})
