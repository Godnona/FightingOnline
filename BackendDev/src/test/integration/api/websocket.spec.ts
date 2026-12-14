import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type WebSocket from 'ws'
import { z } from 'zod'

import { type App, buildApp } from '@/app'
import { prisma } from '@/lib/prisma'
import { DomainError } from '@/use-cases/_errors/domain-error'
import { connectionRegistry, realtimeRouter } from '@/services/websocket-service'
import { resetDatabase } from '@/test/helpers/reset-database'

type Message = { type: string; id?: string; payload?: Record<string, unknown> }

class TeapotError extends DomainError {
  readonly code = 'I_AM_A_TEAPOT'
  constructor() {
    super('Short and stout')
  }
}

// a test-only handler, to check the routing end to end
realtimeRouter.on('test.echo', {
  payload: z.object({ text: z.string(), fail: z.boolean().optional() }),
  handle: ({ connection, messageId }, { text, fail }) => {
    if (fail) throw new TeapotError()
    connection.send({ type: 'test.echoed', ...(messageId && { id: messageId }), payload: { text } })
  },
})

/** a websocket with an inbox, so tests can await the next message or the close */
async function connect(app: App) {
  const socket: WebSocket = await app.injectWS('/ws')
  const inbox: Message[] = []
  const waiting: ((message: Message) => void)[] = []
  socket.on('message', (data: Buffer) => {
    const message = JSON.parse(data.toString()) as Message
    const next = waiting.shift()
    if (next) next(message)
    else inbox.push(message)
  })
  const closed = new Promise<number>((resolve) => socket.on('close', (code) => resolve(code)))

  return {
    socket,
    closed,
    send: (message: unknown) =>
      socket.send(typeof message === 'string' ? message : JSON.stringify(message)),
    next: () =>
      new Promise<Message>((resolve) => {
        const queued = inbox.shift()
        if (queued) resolve(queued)
        else waiting.push(resolve)
      }),
  }
}

describe('websocket gateway', () => {
  const app = buildApp({
    docs: false,
    realtime: { authTimeoutMs: 300, maxMessagesPerSecond: 15, maxConnectionsPerUser: 2 },
  })
  let accessToken = ''
  let userId = ''
  // a fresh ip per test keeps the sign-up rate limit out of the way
  let ipCounter = 0
  let ip = ''

  const register = async (displayName: string) => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email: `${displayName}@example.com`, password: 'a-good-password', displayName },
      remoteAddress: ip,
    })
    expect(response.statusCode).toBe(201)
    const body = response.json<{ user: { id: string }; session: { accessToken: string } }>()
    return { id: body.user.id, token: body.session.accessToken }
  }

  beforeAll(async () => {
    await app.ready()
  })

  beforeEach(async () => {
    ipCounter++
    ip = `10.6.0.${ipCounter}`
    await resetDatabase(prisma)
    const player = await register('Ws_Player')
    accessToken = player.token
    userId = player.id
  })

  afterAll(async () => {
    await app.close()
  })

  /** signs in and takes the presence snapshot that always follows auth.ok */
  const signedIn = async (
    player = { id: userId, token: accessToken },
    build?: { simulationVersion: string; configurationHash: string },
  ) => {
    const client = await connect(app)
    client.send({ type: 'auth', id: 'a1', payload: { accessToken: player.token, ...build } })
    expect(await client.next()).toEqual({
      type: 'auth.ok',
      id: 'a1',
      payload: { userId: player.id, heartbeatIntervalSeconds: 30 },
    })
    const snapshot = await client.next()
    expect(snapshot.type).toBe('presence.snapshot')
    return Object.assign(client, { snapshot })
  }

  const rest = (method: 'GET' | 'POST' | 'DELETE', url: string, token: string, payload?: object) =>
    app.inject({
      method,
      url,
      payload,
      headers: { authorization: `Bearer ${token}` },
      remoteAddress: ip,
    })

  /** skips what the test doesn't look at (presence, acks, other events) */
  const nextOf = async (client: Awaited<ReturnType<typeof connect>>, type: string) => {
    for (;;) {
      const message = await client.next()
      if (message.type === type) return message
    }
  }

  it('pushes presence and friend requests to the players involved', async () => {
    const ana = await register('Ana_Player')
    const bia = await register('Bia_Player')

    const biaSocket = await signedIn(bia)
    expect(biaSocket.snapshot.payload).toEqual({ friends: [] })

    // ana asks over REST, bia hears it on the socket
    await rest('POST', '/friends/requests', ana.token, { playerId: bia.id })
    expect(await biaSocket.next()).toMatchObject({
      type: 'friend.request.received',
      payload: { player: { id: ana.id, displayName: 'Ana_Player' } },
    })

    // bia accepts while ana is connected, so ana hears it with bia online
    const anaSocket = await signedIn(ana)
    const accepted = await rest('POST', `/friends/requests/${ana.id}/accept`, bia.token)
    expect(accepted.json()).toMatchObject({ friend: { id: ana.id, status: 'online' } })
    expect(await anaSocket.next()).toMatchObject({
      type: 'friend.request.accepted',
      payload: { friend: { id: bia.id, status: 'online' } },
    })

    // a second device for ana: the snapshot has bia online; bia is not told again
    const anaPhone = await signedIn(ana)
    expect(anaPhone.snapshot.payload).toEqual({ friends: [{ playerId: bia.id, status: 'online' }] })
    const friends = await rest('GET', '/friends', ana.token)
    expect(friends.json()).toMatchObject({ friends: [{ id: bia.id, status: 'online' }] })

    await rest('DELETE', `/friends/${bia.id}`, ana.token)
    expect(await biaSocket.next()).toEqual({
      type: 'friend.removed',
      payload: { playerId: ana.id },
    })

    for (const client of [biaSocket, anaSocket, anaPhone]) client.socket.close()
  })

  it('tells online friends when a player connects', async () => {
    const ana = await register('Ana_Player')
    const bia = await register('Bia_Player')
    await rest('POST', '/friends/requests', ana.token, { playerId: bia.id })
    await rest('POST', `/friends/requests/${ana.id}/accept`, bia.token)

    const biaSocket = await signedIn(bia)
    expect(biaSocket.snapshot.payload).toEqual({
      friends: [{ playerId: ana.id, status: 'offline' }],
    })

    const anaSocket = await signedIn(ana)
    expect(await biaSocket.next()).toEqual({
      type: 'presence.update',
      payload: { playerId: ana.id, status: 'online' },
    })

    for (const client of [biaSocket, anaSocket]) client.socket.close()
  })

  it('runs a friend invite: decline, then accept creates the room for both', async () => {
    const ana = await register('Ana_Player')
    const bia = await register('Bia_Player')
    await rest('POST', '/friends/requests', ana.token, { playerId: bia.id })
    await rest('POST', `/friends/requests/${ana.id}/accept`, bia.token)

    const anaSocket = await signedIn(ana)
    // bia is not connected yet
    anaSocket.send({ type: 'invite.send', id: 'i1', payload: { playerId: bia.id } })
    expect(await anaSocket.next()).toMatchObject({ id: 'i1', payload: { code: 'PLAYER_OFFLINE' } })

    const biaSocket = await signedIn(bia)

    // ana invites, bia declines, ana hears it
    anaSocket.send({ type: 'invite.send', id: 'i2', payload: { playerId: bia.id } })
    expect(await nextOf(anaSocket, 'invite.send.ok')).toMatchObject({
      id: 'i2',
      payload: { status: 'sent', room: null, invite: { to: { id: bia.id } } },
    })
    const first = await nextOf(biaSocket, 'invite.received')
    const firstId = (first.payload as { invite: { id: string } }).invite.id
    biaSocket.send({ type: 'invite.decline', payload: { inviteId: firstId } })
    expect(await nextOf(anaSocket, 'invite.updated')).toEqual({
      type: 'invite.updated',
      payload: { inviteId: firstId, status: 'declined', reason: 'declined' },
    })

    // again, and this time bia accepts: the room exists right away, for both
    anaSocket.send({ type: 'invite.send', payload: { playerId: bia.id } })
    const second = await nextOf(biaSocket, 'invite.received')
    const secondId = (second.payload as { invite: { id: string } }).invite.id
    biaSocket.send({ type: 'invite.accept', id: 'a2', payload: { inviteId: secondId } })

    const room = {
      name: "Ana_Player's room",
      hostId: ana.id,
      phase: 'waiting',
      code: expect.stringMatching(/^[A-Z0-9]{6}$/) as string,
      players: [
        { id: ana.id, isHost: true },
        { id: bia.id, isHost: false },
      ],
    }
    expect(await nextOf(anaSocket, 'room.state')).toMatchObject({ payload: { room } })
    const accepted = await nextOf(biaSocket, 'invite.accept.ok')
    expect(accepted).toMatchObject({ id: 'a2', payload: { invite: { status: 'accepted' }, room } })
    const roomId = (accepted.payload as { room: { id: string } }).room.id
    expect(await nextOf(anaSocket, 'invite.updated')).toMatchObject({
      payload: { inviteId: secondId, status: 'accepted', roomId },
    })

    for (const client of [anaSocket, biaSocket]) client.socket.close()
  })

  it('runs the room: host Start, picks, Ready from both, picks locked', async () => {
    const ana = await register('Ana_Player')
    const bia = await register('Bia_Player')
    const anaSocket = await signedIn(ana)
    const biaSocket = await signedIn(bia)

    anaSocket.send({ type: 'room.create', payload: { name: 'Fight club' } })
    const created = await nextOf(anaSocket, 'room.create.ok')
    const { code, id: roomId } = (created.payload as { room: { code: string; id: string } }).room

    // only the host starts, and only with both players in
    anaSocket.send({ type: 'room.start', id: 's0', payload: {} })
    expect(await nextOf(anaSocket, 'error')).toMatchObject({
      id: 's0',
      payload: { code: 'ROOM_NOT_FULL' },
    })
    biaSocket.send({ type: 'room.join', payload: { code } })
    expect(await nextOf(biaSocket, 'room.join.ok')).toMatchObject({
      payload: { room: { name: 'Fight club', phase: 'waiting' } },
    })
    biaSocket.send({ type: 'room.start', id: 's1', payload: {} })
    expect(await nextOf(biaSocket, 'error')).toMatchObject({
      id: 's1',
      payload: { code: 'NOT_ROOM_HOST' },
    })

    anaSocket.send({ type: 'room.start', payload: {} })
    for (const client of [anaSocket, biaSocket]) {
      expect(await nextOf(client, 'room.selection.started')).toEqual({
        type: 'room.selection.started',
        payload: { roomId, selectionDeadline: expect.any(String) as string },
      })
    }

    // the same serum three times is fine
    const loadout = {
      characterId: 'char_rx9',
      serumIds: ['serum_blue', 'serum_blue', 'serum_blue'],
    }
    anaSocket.send({ type: 'room.select', payload: loadout })
    await nextOf(anaSocket, 'room.select.ok')
    anaSocket.send({ type: 'room.ready', payload: {} })
    expect(await nextOf(anaSocket, 'room.ready.ok')).toMatchObject({ payload: { locked: false } })

    biaSocket.send({ type: 'room.ready', id: 'r1', payload: {} })
    expect(await nextOf(biaSocket, 'error')).toMatchObject({
      id: 'r1',
      payload: { code: 'SELECTION_INCOMPLETE' },
    })
    biaSocket.send({ type: 'room.select', payload: loadout })
    await nextOf(biaSocket, 'room.select.ok')
    biaSocket.send({ type: 'room.ready', payload: { ready: true } })

    for (const client of [anaSocket, biaSocket]) {
      expect(await nextOf(client, 'room.selection.locked')).toEqual({
        type: 'room.selection.locked',
        payload: {
          roomId,
          players: [
            { id: ana.id, ...loadout, autoFilled: false },
            { id: bia.id, ...loadout, autoFilled: false },
          ],
        },
      })
    }
    expect(await nextOf(biaSocket, 'room.ready.ok')).toMatchObject({ payload: { locked: true } })

    for (const client of [anaSocket, biaSocket]) client.socket.close()
  })

  it('cancels the selection when a player leaves, and handles settings and kick', async () => {
    const ana = await register('Ana_Player')
    const bia = await register('Bia_Player')
    const anaSocket = await signedIn(ana)
    const biaSocket = await signedIn(bia)

    anaSocket.send({ type: 'room.create', payload: {} })
    const created = await nextOf(anaSocket, 'room.create.ok')
    const { code } = (created.payload as { room: { code: string } }).room
    biaSocket.send({ type: 'room.join', payload: { code: code.toLowerCase() } })
    await nextOf(biaSocket, 'room.join.ok')

    // settings: host only, while waiting
    biaSocket.send({ type: 'room.update_settings', id: 'u1', payload: { visibility: 'public' } })
    expect(await nextOf(biaSocket, 'error')).toMatchObject({
      id: 'u1',
      payload: { code: 'NOT_ROOM_HOST' },
    })
    anaSocket.send({
      type: 'room.update_settings',
      payload: { name: 'Renamed', visibility: 'public' },
    })
    await nextOf(anaSocket, 'room.update_settings.ok')

    anaSocket.send({ type: 'room.start', payload: {} })
    await nextOf(biaSocket, 'room.selection.started')

    // bia leaves mid selection: ana is back in the waiting room
    biaSocket.send({ type: 'room.leave', payload: {} })
    await nextOf(biaSocket, 'room.leave.ok')
    expect(await nextOf(anaSocket, 'room.selection.cancelled')).toMatchObject({
      payload: { reason: 'player_left' },
    })

    biaSocket.send({ type: 'room.join', payload: { code } })
    await nextOf(biaSocket, 'room.join.ok')
    anaSocket.send({ type: 'room.kick', payload: { playerId: bia.id } })
    expect(await nextOf(biaSocket, 'room.kicked')).toBeTruthy()

    anaSocket.send({ type: 'room.leave', payload: {} })
    await nextOf(anaSocket, 'room.leave.ok')
    biaSocket.send({ type: 'room.join', id: 'j2', payload: { code } })
    expect(await nextOf(biaSocket, 'error')).toMatchObject({
      id: 'j2',
      payload: { code: 'ROOM_NOT_FOUND' },
    })

    for (const client of [anaSocket, biaSocket]) client.socket.close()
  })

  it('pairs two players of the same build; both accept and the selection starts', async () => {
    const build = { simulationVersion: '1', configurationHash: 'A'.repeat(64) }
    const ana = await register('Ana_Player')
    const bia = await register('Bia_Player')
    const caio = await register('Caio_Player')
    const anaSocket = await signedIn(ana, build)
    const biaSocket = await signedIn(bia, build)
    // no build reported in auth: no matchmaking
    const caioSocket = await signedIn(caio)
    caioSocket.send({ type: 'matchmaking.join', id: 'm0', payload: {} })
    expect(await nextOf(caioSocket, 'error')).toMatchObject({
      id: 'm0',
      payload: { code: 'BUILD_VERSION_REQUIRED' },
    })

    anaSocket.send({ type: 'matchmaking.join', id: 'm1', payload: {} })
    expect(await nextOf(anaSocket, 'matchmaking.join.ok')).toMatchObject({
      id: 'm1',
      payload: { status: 'queued', mode: '1v1' },
    })
    biaSocket.send({ type: 'matchmaking.join', id: 'm2', payload: { mode: '1v1' } })

    const matched = await nextOf(anaSocket, 'matchmaking.matched')
    expect(matched.payload).toEqual({
      roomId: expect.any(String) as string,
      acceptDeadline: expect.any(String) as string,
    })
    const { roomId } = matched.payload as { roomId: string }
    expect(await nextOf(biaSocket, 'matchmaking.join.ok')).toMatchObject({
      id: 'm2',
      payload: {
        status: 'matched',
        room: { id: roomId, name: 'Quick match', source: 'matchmaking', phase: 'confirming' },
      },
    })

    anaSocket.send({ type: 'matchmaking.accept', id: 'c1', payload: {} })
    expect(await nextOf(anaSocket, 'matchmaking.accept.ok')).toMatchObject({
      id: 'c1',
      payload: { started: false },
    })
    biaSocket.send({ type: 'matchmaking.accept', payload: {} })
    for (const client of [anaSocket, biaSocket]) {
      expect(await nextOf(client, 'room.selection.started')).toMatchObject({
        payload: { roomId, selectionDeadline: expect.any(String) as string },
      })
    }

    for (const client of [anaSocket, biaSocket, caioSocket]) client.socket.close()
  })

  it('on decline, the other player keeps the room and gets the next opponent', async () => {
    const build = { simulationVersion: '1', configurationHash: 'b'.repeat(64) }
    const ana = await register('Ana_Player')
    const bia = await register('Bia_Player')
    const caio = await register('Caio_Player')
    const anaSocket = await signedIn(ana, build)
    const biaSocket = await signedIn(bia, build)
    const caioSocket = await signedIn(caio, build)

    anaSocket.send({ type: 'matchmaking.join', payload: {} })
    await nextOf(anaSocket, 'matchmaking.join.ok')
    biaSocket.send({ type: 'matchmaking.join', payload: {} })
    const { roomId } = (await nextOf(anaSocket, 'matchmaking.matched')).payload as {
      roomId: string
    }

    biaSocket.send({ type: 'matchmaking.decline', payload: {} })
    expect(await nextOf(biaSocket, 'matchmaking.cancelled')).toEqual({
      type: 'matchmaking.cancelled',
      payload: { roomId, reason: 'declined', searching: false },
    })
    expect(await nextOf(anaSocket, 'matchmaking.cancelled')).toEqual({
      type: 'matchmaking.cancelled',
      payload: { roomId, reason: 'declined', searching: true },
    })

    caioSocket.send({ type: 'matchmaking.join', payload: {} })
    expect(await nextOf(anaSocket, 'matchmaking.matched')).toMatchObject({ payload: { roomId } })
    expect(await nextOf(caioSocket, 'matchmaking.join.ok')).toMatchObject({
      payload: {
        status: 'matched',
        room: { id: roomId, players: [{ id: ana.id }, { id: caio.id }] },
      },
    })

    for (const client of [anaSocket, biaSocket, caioSocket]) client.socket.close()
  })

  it('refuses an auth with a malformed build version', async () => {
    const client = await connect(app)
    client.send({
      type: 'auth',
      payload: { accessToken, simulationVersion: '1', configurationHash: 'a1b2c3' },
    })

    expect(await client.next()).toMatchObject({ payload: { code: 'VALIDATION_ERROR' } })
    expect(await client.closed).toBe(4001)
  })

  it('signs in with the access token and answers ping', async () => {
    const client = await signedIn()
    expect(connectionRegistry.isOnline(userId)).toBe(true)

    client.send({ type: 'ping', id: 'p1' })
    expect(await client.next()).toEqual({ type: 'pong', id: 'p1' })

    // going offline is covered by the gateway unit test: injectWS's in-memory stream
    // only reports the server side closed after ws's 30s close timeout
    client.socket.close()
  })

  it('routes messages to their handler and reports handler errors', async () => {
    const client = await signedIn()

    client.send({ type: 'test.echo', id: 'e1', payload: { text: 'hello' } })
    expect(await client.next()).toEqual({
      type: 'test.echoed',
      id: 'e1',
      payload: { text: 'hello' },
    })

    client.send({ type: 'test.echo', id: 'e2', payload: { text: 'x', fail: true } })
    expect(await client.next()).toMatchObject({
      type: 'error',
      id: 'e2',
      payload: { code: 'I_AM_A_TEAPOT' },
    })
    client.socket.close()
  })

  it('answers bad messages without dropping the connection', async () => {
    const client = await signedIn()

    client.send('not json')
    expect(await client.next()).toMatchObject({ payload: { code: 'INVALID_MESSAGE' } })

    client.send({ type: 'nope', id: 'n1' })
    expect(await client.next()).toMatchObject({
      id: 'n1',
      payload: { code: 'UNKNOWN_MESSAGE_TYPE' },
    })

    client.send({ type: 'test.echo', payload: { text: 42 } })
    expect(await client.next()).toMatchObject({ payload: { code: 'VALIDATION_ERROR' } })

    client.send({ type: 'auth', payload: { accessToken } })
    expect(await client.next()).toMatchObject({ payload: { code: 'ALREADY_AUTHENTICATED' } })
    client.socket.close()
  })

  it('closes with 4001 on a bad token or when the first message is not auth', async () => {
    const badToken = await connect(app)
    badToken.send({ type: 'auth', payload: { accessToken: 'garbage' } })
    expect(await badToken.next()).toMatchObject({ payload: { code: 'INVALID_ACCESS_TOKEN' } })
    expect(await badToken.closed).toBe(4001)

    const noAuth = await connect(app)
    noAuth.send({ type: 'ping' })
    expect(await noAuth.next()).toMatchObject({ payload: { code: 'AUTHENTICATION_REQUIRED' } })
    expect(await noAuth.closed).toBe(4001)
  })

  it('closes with 4008 when auth does not come in time', async () => {
    const client = await connect(app)

    expect(await client.next()).toMatchObject({ payload: { code: 'AUTH_TIMEOUT' } })
    expect(await client.closed).toBe(4008)
  })

  it('closes with 4003 for banned players', async () => {
    await prisma.user.update({ where: { id: userId }, data: { status: 'BANNED' } })
    const client = await connect(app)

    client.send({ type: 'auth', payload: { accessToken } })

    expect(await client.next()).toMatchObject({ payload: { code: 'ACCOUNT_BANNED' } })
    expect(await client.closed).toBe(4003)
  })

  it('limits connections per player and messages per second', async () => {
    const first = await signedIn()
    const second = await signedIn()

    const third = await connect(app)
    third.send({ type: 'auth', payload: { accessToken } })
    expect(await third.next()).toMatchObject({ payload: { code: 'TOO_MANY_CONNECTIONS' } })
    expect(await third.closed).toBe(4030)

    for (let i = 0; i < 16; i++) first.send({ type: 'ping' })
    expect(await first.closed).toBe(4029)
    second.socket.close()
  })
})

describe('websocket gateway shutdown', () => {
  it('closes every connection with 1001 when the server stops', async () => {
    const app = buildApp({ docs: false })
    await app.ready()
    const client = await connect(app)

    await app.close()

    expect(await client.closed).toBe(1001)
  })
})
