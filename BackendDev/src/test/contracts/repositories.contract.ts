import { randomUUID } from 'node:crypto'

import { beforeEach, describe, expect, it } from 'vitest'

import { UniqueConstraintError } from '@/repositories/_errors/unique-constraint-error'
import type { CatalogRepository } from '@/repositories/catalog-repository'
import type { FriendsRepository } from '@/repositories/friends-repository'
import type { InventoryRepository } from '@/repositories/inventory-repository'
import type { CreateMatchData, MatchesRepository } from '@/repositories/matches-repository'
import type { PasswordResetTokensRepository } from '@/repositories/password-reset-tokens-repository'
import type { RefreshTokensRepository } from '@/repositories/refresh-tokens-repository'
import type { CreateRoomData, RoomsRepository } from '@/repositories/rooms-repository'
import type { SerumKitsRepository } from '@/repositories/serum-kits-repository'
import type { UserIdentitiesRepository } from '@/repositories/user-identities-repository'
import type { UsersRepository } from '@/repositories/users-repository'
import {
  makeCreateUserData,
  makeEmailIdentityData,
  makeRefreshTokenData,
} from '@/test/helpers/factories/make-repository-data'

export type Repositories = {
  users: UsersRepository
  identities: UserIdentitiesRepository
  refreshTokens: RefreshTokensRepository
  passwordResetTokens: PasswordResetTokensRepository
  friends: FriendsRepository
  rooms: RoomsRepository
  catalog: CatalogRepository
  inventory: InventoryRepository
  serumKits: SerumKitsRepository
  matches: MatchesRepository
}

const uniqueViolation = (...fields: string[]) =>
  expect.objectContaining({
    constructor: UniqueConstraintError,
    fields: expect.arrayContaining(fields) as string[],
  }) as unknown

export function describeRepositoriesContract(createRepositories: () => Promise<Repositories>) {
  let repos: Repositories

  beforeEach(async () => {
    repos = await createRepositories()
  })

  const createUser = (overrides?: Parameters<typeof makeCreateUserData>[0]) =>
    repos.users.create(makeCreateUserData(overrides))

  describe('UsersRepository', () => {
    it('creates a user with its first identity and defaults', async () => {
      const data = makeCreateUserData()
      const user = await repos.users.create(data)

      expect(user).toMatchObject({
        id: expect.any(String) as string,
        displayName: data.displayName,
        avatar: null,
        role: 'PLAYER',
        status: 'ACTIVE',
      })
      expect(user.identities).toHaveLength(1)
      expect(user.identities[0]).toMatchObject({
        userId: user.id,
        provider: 'EMAIL',
        providerUserId: data.identity.providerUserId,
        emailVerifiedAt: null,
      })
    })

    it('finds users by id', async () => {
      const user = await createUser()

      expect(await repos.users.findById(user.id)).toMatchObject({ id: user.id })
      expect(await repos.users.findById(randomUUID())).toBeNull()
    })

    it('finds users by display name ignoring case', async () => {
      const user = await createUser({ displayName: 'MixedCase_Name' })

      expect(await repos.users.findByDisplayName('mixedcase_name')).toMatchObject({ id: user.id })
      expect(await repos.users.findByDisplayName('someone_else')).toBeNull()
    })

    it('rejects a display name that differs only by case', async () => {
      await createUser({ displayName: 'Neo' })

      await expect(createUser({ displayName: 'NEO' })).rejects.toEqual(
        uniqueViolation('displayName'),
      )
    })

    it('updates the avatar', async () => {
      const user = await createUser()

      expect(await repos.users.update(user.id, { avatar: 'avatar_01' })).toMatchObject({
        avatar: 'avatar_01',
      })
      expect(await repos.users.update(user.id, { avatar: null })).toMatchObject({ avatar: null })
    })

    it('renames only outside the cooldown', async () => {
      const user = await createUser()
      const cooldownStart = new Date(Date.now() - 1000)

      const first = await repos.users.rename(user.id, 'Renamed_1', cooldownStart)
      expect(first).toMatchObject({ displayName: 'Renamed_1' })
      expect(first?.displayNameChangedAt).toBeInstanceOf(Date)

      expect(await repos.users.rename(user.id, 'Renamed_2', cooldownStart)).toBeNull()
      expect(await repos.users.findById(user.id)).toMatchObject({ displayName: 'Renamed_1' })

      const later = new Date(Date.now() + 60_000)
      expect(await repos.users.rename(user.id, 'Renamed_2', later)).toMatchObject({
        displayName: 'Renamed_2',
      })
    })

    it('lets only one of two parallel renames win', async () => {
      const user = await createUser()
      const cooldownStart = new Date(Date.now() - 1000)

      const results = await Promise.all([
        repos.users.rename(user.id, 'Parallel_A', cooldownStart),
        repos.users.rename(user.id, 'Parallel_B', cooldownStart),
      ])

      expect(results.filter(Boolean)).toHaveLength(1)
    })

    it('rejects renaming to a name taken by someone else', async () => {
      const taken = await createUser()
      const user = await createUser()

      await expect(
        repos.users.rename(user.id, taken.displayName.toUpperCase(), new Date()),
      ).rejects.toEqual(uniqueViolation('displayName'))
    })

    it('does not create the user if the identity exists', async () => {
      const identity = makeEmailIdentityData()
      await createUser({ identity })

      await expect(createUser({ displayName: 'Orphan', identity })).rejects.toEqual(
        uniqueViolation('provider', 'providerUserId'),
      )
      expect(await repos.users.findByDisplayName('Orphan')).toBeNull()
    })
  })

  describe('UserIdentitiesRepository', () => {
    it('links identities', async () => {
      const user = await createUser()
      const google = await repos.identities.create(user.id, {
        provider: 'GOOGLE',
        providerUserId: 'google-sub-1',
        email: 'someone@gmail.com',
        emailVerifiedAt: new Date(),
      })

      expect(await repos.identities.findById(google.id)).toMatchObject({ id: google.id })
      expect(await repos.identities.findByProvider('GOOGLE', 'google-sub-1')).toMatchObject({
        id: google.id,
        userId: user.id,
      })
      expect(await repos.identities.findByProvider('GOOGLE', 'unknown')).toBeNull()

      const identities = await repos.identities.findManyByUserId(user.id)
      expect(identities.map((identity) => identity.provider)).toEqual(['EMAIL', 'GOOGLE'])
    })

    it('keeps the apple name and private email flag', async () => {
      const user = await createUser()
      const apple = await repos.identities.create(user.id, {
        provider: 'APPLE',
        providerUserId: 'apple-sub-1',
        email: 'xyz@privaterelay.appleid.com',
        isPrivateEmail: true,
        givenName: 'Ana',
      })

      expect(apple).toMatchObject({ isPrivateEmail: true, givenName: 'Ana', familyName: null })
      expect(await repos.identities.update(apple.id, { familyName: 'Souza' })).toMatchObject({
        givenName: 'Ana',
        familyName: 'Souza',
      })
      expect(user.identities[0]).toMatchObject({
        isPrivateEmail: false,
        givenName: null,
        familyName: null,
      })
    })

    it('allows one identity per provider', async () => {
      const user = await createUser()

      await expect(repos.identities.create(user.id, makeEmailIdentityData())).rejects.toEqual(
        uniqueViolation('userId', 'provider'),
      )
    })

    it('rejects a provider account already linked to another user', async () => {
      const first = await createUser()
      const second = await createUser()
      await repos.identities.create(first.id, { provider: 'APPLE', providerUserId: 'apple-sub' })

      await expect(
        repos.identities.create(second.id, { provider: 'APPLE', providerUserId: 'apple-sub' }),
      ).rejects.toEqual(uniqueViolation('provider', 'providerUserId'))
    })

    it('finds identities by email', async () => {
      const first = await createUser({
        identity: makeEmailIdentityData({ email: 'shared@example.com' }),
      })
      const second = await createUser()
      await repos.identities.create(second.id, {
        provider: 'FACEBOOK',
        providerUserId: 'fb-1',
        email: 'Shared@Example.com',
      })

      const found = await repos.identities.findManyByEmail('SHARED@example.COM')

      expect(found.map((identity) => identity.userId).sort()).toEqual([first.id, second.id].sort())
    })

    it('enforces the EMAIL identity constraints', async () => {
      const user = await createUser()

      await expect(
        repos.identities.create(user.id, {
          provider: 'GOOGLE',
          providerUserId: 'google-with-password',
          passwordHash: 'not-allowed',
        }),
      ).rejects.toThrow()

      const other = await createUser()
      await repos.identities.delete(other.identities[0]!.id)
      await expect(
        repos.identities.create(other.id, { provider: 'EMAIL', providerUserId: 'no-email' }),
      ).rejects.toThrow()
    })

    it('updates and deletes identities', async () => {
      const user = await createUser()
      const identity = user.identities[0]!
      const verifiedAt = new Date()

      const updated = await repos.identities.update(identity.id, {
        passwordHash: 'new-hash',
        emailVerifiedAt: verifiedAt,
      })
      expect(updated.passwordHash).toBe('new-hash')
      expect(updated.emailVerifiedAt?.getTime()).toBe(verifiedAt.getTime())

      await repos.identities.delete(identity.id)
      expect(await repos.identities.findById(identity.id)).toBeNull()
    })

    it('deletes an identity unless it is the last one', async () => {
      const user = await createUser()
      await repos.identities.create(user.id, { provider: 'GOOGLE', providerUserId: 'g-last' })

      expect(await repos.identities.deleteUnlessLast(user.id, 'APPLE')).toBe('not_found')
      expect(await repos.identities.deleteUnlessLast(user.id, 'GOOGLE')).toBe('deleted')
      expect(await repos.identities.deleteUnlessLast(user.id, 'EMAIL')).toBe('last_identity')

      const remaining = await repos.identities.findManyByUserId(user.id)
      expect(remaining.map((identity) => identity.provider)).toEqual(['EMAIL'])
    })

    it('keeps one identity when unlinks run at the same time', async () => {
      const user = await createUser()
      await repos.identities.create(user.id, { provider: 'GOOGLE', providerUserId: 'g-race' })

      const results = await Promise.all([
        repos.identities.deleteUnlessLast(user.id, 'EMAIL'),
        repos.identities.deleteUnlessLast(user.id, 'GOOGLE'),
      ])

      expect(results.sort()).toEqual(['deleted', 'last_identity'])
      expect(await repos.identities.findManyByUserId(user.id)).toHaveLength(1)
    })
  })

  describe('RefreshTokensRepository', () => {
    it('creates tokens and finds them by hash', async () => {
      const user = await createUser()
      const data = makeRefreshTokenData(user.id, { deviceInfo: 'Android', ipAddress: '10.0.0.1' })

      const token = await repos.refreshTokens.create(data)

      expect(await repos.refreshTokens.findByTokenHash(data.tokenHash)).toMatchObject({
        id: token.id,
        familyId: data.familyId,
        deviceInfo: 'Android',
        ipAddress: '10.0.0.1',
        revokedAt: null,
      })
      expect(await repos.refreshTokens.findByTokenHash('unknown')).toBeNull()
    })

    it('rotates a token inside its family', async () => {
      const user = await createUser()
      const current = await repos.refreshTokens.create(makeRefreshTokenData(user.id))
      const nextData = makeRefreshTokenData(user.id, { familyId: current.familyId })

      const next = await repos.refreshTokens.rotate(current.id, nextData)

      expect(next).toMatchObject({ familyId: current.familyId, revokedAt: null })
      expect(await repos.refreshTokens.findByTokenHash(current.tokenHash)).toMatchObject({
        revokedReason: 'ROTATED',
        replacedById: next?.id,
        revokedAt: expect.any(Date) as Date,
      })
    })

    it('does not rotate a revoked token', async () => {
      const user = await createUser()
      const current = await repos.refreshTokens.create(makeRefreshTokenData(user.id))
      await repos.refreshTokens.rotate(current.id, makeRefreshTokenData(user.id))

      const lateData = makeRefreshTokenData(user.id)
      expect(await repos.refreshTokens.rotate(current.id, lateData)).toBeNull()
      expect(await repos.refreshTokens.findByTokenHash(lateData.tokenHash)).toBeNull()
    })

    it('revokes a single token only once', async () => {
      const user = await createUser()
      const token = await repos.refreshTokens.create(makeRefreshTokenData(user.id))

      expect(await repos.refreshTokens.revoke(token.id, 'LOGOUT')).toBe(true)
      expect(await repos.refreshTokens.revoke(token.id, 'LOGOUT')).toBe(false)
      expect(await repos.refreshTokens.findByTokenHash(token.tokenHash)).toMatchObject({
        revokedReason: 'LOGOUT',
      })
    })

    it('revokes the active tokens of a family', async () => {
      const user = await createUser()
      const familyId = randomUUID()
      const a = await repos.refreshTokens.create(makeRefreshTokenData(user.id, { familyId }))
      await repos.refreshTokens.rotate(a.id, makeRefreshTokenData(user.id, { familyId }))
      const otherFamily = await repos.refreshTokens.create(makeRefreshTokenData(user.id))

      expect(await repos.refreshTokens.revokeFamily(familyId, 'REUSE_DETECTED')).toBe(1)
      expect(await repos.refreshTokens.findByTokenHash(a.tokenHash)).toMatchObject({
        revokedReason: 'ROTATED',
      })
      expect(await repos.refreshTokens.findByTokenHash(otherFamily.tokenHash)).toMatchObject({
        revokedAt: null,
      })
    })

    it('revokes every active token of a user', async () => {
      const user = await createUser()
      const other = await createUser()
      await repos.refreshTokens.create(makeRefreshTokenData(user.id))
      await repos.refreshTokens.create(makeRefreshTokenData(user.id))
      const othersToken = await repos.refreshTokens.create(makeRefreshTokenData(other.id))

      expect(await repos.refreshTokens.revokeAllByUserId(user.id, 'LOGOUT_ALL')).toBe(2)
      expect(await repos.refreshTokens.findByTokenHash(othersToken.tokenHash)).toMatchObject({
        revokedAt: null,
      })
    })
  })

  describe('PasswordResetTokensRepository', () => {
    const resetData = (userId: string, expiresInMs = 60 * 60 * 1000) => ({
      userId,
      tokenHash: randomUUID(),
      expiresAt: new Date(Date.now() + expiresInMs),
    })

    it('finds the active token of a user, skipping used and expired ones', async () => {
      const user = await createUser()
      const other = await createUser()
      const used = await repos.passwordResetTokens.create(resetData(user.id))
      await repos.passwordResetTokens.markAsUsed(used.id)
      await repos.passwordResetTokens.create(resetData(user.id, -1000))

      expect(await repos.passwordResetTokens.findActiveByUserId(user.id)).toBeNull()

      const active = await repos.passwordResetTokens.create(resetData(user.id))
      await repos.passwordResetTokens.create(resetData(other.id))

      expect(await repos.passwordResetTokens.findActiveByUserId(user.id)).toMatchObject({
        id: active.id,
        attempts: 0,
        usedAt: null,
      })
    })

    it('counts attempts up to the limit, atomically', async () => {
      const user = await createUser()
      const token = await repos.passwordResetTokens.create(resetData(user.id))

      const results = await Promise.all(
        Array.from({ length: 5 }, () => repos.passwordResetTokens.registerAttempt(token.id, 3)),
      )

      expect(results.filter(Boolean)).toHaveLength(3)
      expect(await repos.passwordResetTokens.findActiveByUserId(user.id)).toMatchObject({
        attempts: 3,
      })

      const fresh = await repos.passwordResetTokens.create(resetData(user.id))
      await repos.passwordResetTokens.markAsUsed(fresh.id)
      expect(await repos.passwordResetTokens.registerAttempt(fresh.id, 3)).toBe(false)
    })

    it('counts the tokens created since a date', async () => {
      const user = await createUser()
      const before = new Date(Date.now() - 1000)
      await repos.passwordResetTokens.create(resetData(user.id))
      await repos.passwordResetTokens.create(resetData(user.id))

      expect(await repos.passwordResetTokens.countCreatedSince(user.id, before)).toBe(2)
      expect(
        await repos.passwordResetTokens.countCreatedSince(user.id, new Date(Date.now() + 60_000)),
      ).toBe(0)
    })

    it('marks a token as used only once', async () => {
      const user = await createUser()
      const token = await repos.passwordResetTokens.create(resetData(user.id))

      expect(await repos.passwordResetTokens.markAsUsed(token.id)).toBe(true)
      expect(await repos.passwordResetTokens.markAsUsed(token.id)).toBe(false)
    })

    it('invalidates every pending token of a user', async () => {
      const user = await createUser()
      const used = await repos.passwordResetTokens.create(resetData(user.id))
      await repos.passwordResetTokens.markAsUsed(used.id)
      await repos.passwordResetTokens.create(resetData(user.id))
      await repos.passwordResetTokens.create(resetData(user.id))

      expect(await repos.passwordResetTokens.invalidateAllByUserId(user.id)).toBe(2)
    })
  })

  describe('player search', () => {
    it('finds players by the start of the display name, ignoring case', async () => {
      const me = await createUser({ displayName: 'Rx9_Main' })
      await createUser({ displayName: 'rx9_runner' })
      await createUser({ displayName: 'Rx9_Duelist' })
      await createUser({ displayName: 'Xandros_Rx9' })

      const found = await repos.users.searchByDisplayName('RX9', { excludeId: me.id, limit: 20 })

      expect(found.map((user) => user.displayName)).toEqual(['Rx9_Duelist', 'rx9_runner'])
    })

    it('reads _ as a plain character and respects the limit', async () => {
      const me = await createUser({ displayName: 'Searcher' })
      await createUser({ displayName: 'ab_one' })
      await createUser({ displayName: 'abxone' })
      await createUser({ displayName: 'ab_two' })

      const underscore = await repos.users.searchByDisplayName('ab_', {
        excludeId: me.id,
        limit: 20,
      })
      expect(underscore.map((user) => user.displayName)).toEqual(['ab_one', 'ab_two'])

      expect(
        await repos.users.searchByDisplayName('ab', { excludeId: me.id, limit: 2 }),
      ).toHaveLength(2)
    })
  })

  describe('FriendsRepository', () => {
    const MAX = 200
    let ana: string
    let bia: string

    beforeEach(async () => {
      ana = (await createUser({ displayName: 'Ana_Player' })).id
      bia = (await createUser({ displayName: 'Bia_Player' })).id
    })

    it('sends a request and lists it on both sides', async () => {
      expect(await repos.friends.sendRequest(ana, bia, MAX)).toBe('requested')
      expect(await repos.friends.sendRequest(ana, bia, MAX)).toBe('already_requested')

      expect(await repos.friends.listOutgoingRequests(ana)).toMatchObject([
        { player: { id: bia, displayName: 'Bia_Player', avatar: null } },
      ])
      expect(await repos.friends.listIncomingRequests(bia)).toMatchObject([
        { player: { id: ana, displayName: 'Ana_Player' } },
      ])
      expect(await repos.friends.areFriends(ana, bia)).toBe(false)
    })

    it('accepts a request into a friendship seen from both sides', async () => {
      await repos.friends.sendRequest(ana, bia, MAX)

      expect(await repos.friends.acceptRequest(bia, ana, MAX)).toBe('accepted')
      expect(await repos.friends.acceptRequest(bia, ana, MAX)).toBe('not_found')

      expect(await repos.friends.areFriends(bia, ana)).toBe(true)
      expect(await repos.friends.listFriends(ana)).toMatchObject([{ player: { id: bia } }])
      expect(await repos.friends.listFriends(bia)).toMatchObject([{ player: { id: ana } }])
      expect(await repos.friends.listFriendIds(bia)).toEqual([ana])
      expect(await repos.friends.listIncomingRequests(bia)).toEqual([])
      expect(await repos.friends.sendRequest(ana, bia, MAX)).toBe('already_friends')
    })

    it('makes friends when the other player had already asked', async () => {
      await repos.friends.sendRequest(bia, ana, MAX)

      expect(await repos.friends.sendRequest(ana, bia, MAX)).toBe('accepted')
      expect(await repos.friends.areFriends(ana, bia)).toBe(true)
      expect(await repos.friends.listOutgoingRequests(bia)).toEqual([])
    })

    it('ends up with one friendship when both ask at the same time', async () => {
      const results = await Promise.all([
        repos.friends.sendRequest(ana, bia, MAX),
        repos.friends.sendRequest(bia, ana, MAX),
      ])

      expect(results.sort()).toEqual(['accepted', 'requested'])
      expect(await repos.friends.listFriends(ana)).toHaveLength(1)
      expect(await repos.friends.listIncomingRequests(ana)).toEqual([])
      expect(await repos.friends.listIncomingRequests(bia)).toEqual([])
    })

    it('declines or cancels a request', async () => {
      await repos.friends.sendRequest(ana, bia, MAX)

      expect(await repos.friends.deleteRequest(ana, bia)).toBe(true)
      expect(await repos.friends.deleteRequest(ana, bia)).toBe(false)
      expect(await repos.friends.listIncomingRequests(bia)).toEqual([])
    })

    it('removes a friend', async () => {
      await repos.friends.sendRequest(ana, bia, MAX)
      await repos.friends.acceptRequest(bia, ana, MAX)

      expect(await repos.friends.removeFriend(bia, ana)).toBe(true)
      expect(await repos.friends.removeFriend(bia, ana)).toBe(false)
      expect(await repos.friends.areFriends(ana, bia)).toBe(false)
    })

    it('stops at the friend limit', async () => {
      const caio = (await createUser({ displayName: 'Caio_Player' })).id
      await repos.friends.sendRequest(ana, bia, 1)
      await repos.friends.acceptRequest(bia, ana, 1)

      expect(await repos.friends.sendRequest(ana, caio, 1)).toBe('limit_reached')

      // caio asks bia, who is full: bia can't accept
      expect(await repos.friends.sendRequest(caio, bia, 1)).toBe('requested')
      expect(await repos.friends.acceptRequest(bia, caio, 1)).toBe('limit_reached')
    })
  })

  describe('RoomsRepository', () => {
    let ana: string
    let bia: string
    let caio: string
    const DEADLINE = new Date('2030-01-01T00:00:00.000Z')
    const PICK = { characterId: 'char_rx9', serumIds: ['serum_red', 'serum_red', 'serum_blue'] }

    const roomData = (overrides: Partial<CreateRoomData> = {}): CreateRoomData => ({
      code: 'ABC234',
      name: "Ana_Player's room",
      hostId: ana,
      mode: '1v1',
      mapId: 'map_arena',
      maxPlayers: 2,
      visibility: 'PRIVATE',
      inviteId: null,
      members: [{ userId: ana }],
      ...overrides,
    })
    const roomOf = (userId: string, code: string, overrides: Partial<CreateRoomData> = {}) =>
      roomData({ code, hostId: userId, members: [{ userId }], ...overrides })
    /** ana's room with bia in it, selection started */
    const selecting = async () => {
      const room = await repos.rooms.create(
        roomData({ members: [{ userId: ana }, { userId: bia }] }),
      )
      await repos.rooms.startSelection(room.id, DEADLINE)
      return room
    }

    beforeEach(async () => {
      ana = (await createUser({ displayName: 'Ana_Player' })).id
      bia = (await createUser({ displayName: 'Bia_Player' })).id
      caio = (await createUser({ displayName: 'Caio_Player' })).id
    })

    it('creates a waiting room with its members, found by id, code and member', async () => {
      const room = await repos.rooms.create(
        roomData({ inviteId: randomUUID(), members: [{ userId: ana }, { userId: bia }] }),
      )

      expect(room).toMatchObject({
        code: 'ABC234',
        name: "Ana_Player's room",
        hostId: ana,
        status: 'OPEN',
        phase: 'WAITING',
        selectionDeadline: null,
        members: [
          {
            player: { id: ana, displayName: 'Ana_Player', avatar: null },
            characterId: null,
            serumIds: [],
            ready: false,
          },
          { player: { id: bia } },
        ],
      })
      expect((await repos.rooms.findOpenById(room.id))?.id).toBe(room.id)
      expect((await repos.rooms.findOpenByCode('ABC234'))?.id).toBe(room.id)
      expect((await repos.rooms.findOpenOf(bia))?.id).toBe(room.id)
      expect(await repos.rooms.findOpenOf(caio)).toBeNull()
    })

    it('keeps codes unique and a player in one room at most', async () => {
      await repos.rooms.create(roomData())

      await expect(repos.rooms.create(roomOf(bia, 'ABC234'))).rejects.toEqual(
        uniqueViolation('code'),
      )
      await expect(repos.rooms.create(roomData({ code: 'XYZ789' }))).rejects.toEqual(
        uniqueViolation('userId'),
      )
    })

    it('joins by code while waiting, until the room is full', async () => {
      await repos.rooms.create(roomData({ maxPlayers: 3 }))
      await repos.rooms.create(roomOf(caio, 'XYZ789'))

      expect(await repos.rooms.join('NOPE00', bia)).toEqual({ status: 'not_found' })
      expect(await repos.rooms.join('ABC234', caio)).toEqual({ status: 'busy' })
      expect(await repos.rooms.join('ABC234', bia)).toMatchObject({
        status: 'joined',
        room: { members: [{ player: { id: ana } }, { player: { id: bia } }] },
      })
      const duda = (await createUser({ displayName: 'Duda_Player' })).id
      await repos.rooms.join('ABC234', duda)
      const edu = (await createUser({ displayName: 'Edu_Player' })).id
      expect(await repos.rooms.join('ABC234', edu)).toEqual({ status: 'full' })
    })

    it('starts the selection only when full and waiting, and then nobody else joins', async () => {
      const room = await repos.rooms.create(roomData({ maxPlayers: 3 }))
      await repos.rooms.join('ABC234', bia)
      expect(await repos.rooms.startSelection(room.id, DEADLINE)).toEqual({ status: 'not_full' })

      await repos.rooms.join('ABC234', caio)
      const started = await repos.rooms.startSelection(room.id, DEADLINE)
      expect(started).toMatchObject({
        status: 'started',
        room: { phase: 'SELECTING', selectionDeadline: DEADLINE },
      })
      expect(await repos.rooms.startSelection(room.id, DEADLINE)).toEqual({
        status: 'not_waiting',
      })

      const duda = (await createUser({ displayName: 'Duda_Player' })).id
      await repos.rooms.leave(room.id, caio)
      // leaving cancelled the selection: the room waits again and takes players again
      expect(await repos.rooms.join('ABC234', duda)).toMatchObject({ status: 'joined' })
    })

    it('takes picks only during the selection, and locks when the last one is ready', async () => {
      const room = await repos.rooms.create(
        roomData({ members: [{ userId: ana }, { userId: bia }] }),
      )
      expect(await repos.rooms.updatePick(room.id, ana, PICK)).toEqual({ status: 'not_selecting' })
      expect(await repos.rooms.markReady(room.id, ana)).toEqual({ status: 'not_selecting' })
      await repos.rooms.startSelection(room.id, DEADLINE)

      // a serum may repeat
      expect(await repos.rooms.updatePick(room.id, ana, PICK)).toMatchObject({
        status: 'updated',
        room: { members: [{ ...PICK, ready: false }, { characterId: null }] },
      })
      // a character is needed, serums alone are not enough
      await repos.rooms.updatePick(room.id, bia, { characterId: null, serumIds: ['serum_red'] })
      expect(await repos.rooms.markReady(room.id, bia)).toEqual({ status: 'incomplete' })

      expect(await repos.rooms.markReady(room.id, ana)).toMatchObject({
        status: 'ready',
        locked: false,
        room: { phase: 'SELECTING', members: [{ ready: true }, { ready: false }] },
      })
      expect(await repos.rooms.markReady(room.id, ana)).toEqual({ status: 'already_ready' })
      expect(await repos.rooms.updatePick(room.id, ana, PICK)).toEqual({
        status: 'already_ready',
      })

      // serums are optional
      await repos.rooms.updatePick(room.id, bia, { characterId: 'char_rx9', serumIds: [] })
      expect(await repos.rooms.markReady(room.id, bia)).toMatchObject({
        status: 'ready',
        locked: true,
        room: { phase: 'LOCKED', selectionDeadline: null },
      })
    })

    it('locks a timed out selection with the given picks for who was not ready', async () => {
      const room = await selecting()
      await repos.rooms.updatePick(room.id, ana, PICK)
      await repos.rooms.markReady(room.id, ana)

      const locked = await repos.rooms.lockSelection(room.id, {
        [ana]: { characterId: 'char_xandros', serumIds: [] },
        [bia]: {
          characterId: 'char_xandros',
          serumIds: ['serum_pink', 'serum_pink', 'serum_pink'],
        },
      })

      expect(locked).toMatchObject({
        phase: 'LOCKED',
        members: [
          // ana was ready: her pick stays
          { ...PICK, ready: true },
          {
            characterId: 'char_xandros',
            serumIds: ['serum_pink', 'serum_pink', 'serum_pink'],
            ready: true,
          },
        ],
      })
      expect(await repos.rooms.lockSelection(room.id, {})).toBeNull()
    })

    it('cancels the selection when someone leaves, and passes the host on', async () => {
      const room = await selecting()
      await repos.rooms.updatePick(room.id, bia, PICK)

      expect(await repos.rooms.leave(room.id, ana)).toMatchObject({
        status: 'left',
        newHostId: bia,
        selectionCancelled: true,
        room: {
          hostId: bia,
          phase: 'WAITING',
          selectionDeadline: null,
          members: [{ player: { id: bia }, characterId: null, serumIds: [], ready: false }],
        },
      })
      expect(await repos.rooms.leave(room.id, ana)).toEqual({ status: 'not_member' })
      expect(await repos.rooms.leave(room.id, bia)).toMatchObject({
        status: 'closed',
        room: { status: 'CLOSED', members: [] },
      })
      expect(await repos.rooms.findOpenById(room.id)).toBeNull()
      expect(await repos.rooms.join('ABC234', caio)).toEqual({ status: 'not_found' })
    })

    it('changes settings only while waiting', async () => {
      const room = await repos.rooms.create(
        roomData({ members: [{ userId: ana }, { userId: bia }] }),
      )
      const settings = {
        name: 'Fight club',
        mode: '1v1',
        mapId: 'map_other',
        maxPlayers: 2,
        visibility: 'PUBLIC' as const,
      }

      expect(await repos.rooms.updateSettings(room.id, settings)).toMatchObject({
        status: 'updated',
        room: { name: 'Fight club', mapId: 'map_other', visibility: 'PUBLIC' },
      })
      await repos.rooms.startSelection(room.id, DEADLINE)
      expect(await repos.rooms.updateSettings(room.id, settings)).toEqual({
        status: 'not_waiting',
      })
    })

    it('runs a matchmaking room: confirm, accept, and back to searching', async () => {
      const room = await repos.rooms.create(
        roomData({
          source: 'MATCHMAKING',
          simulationVersion: '1',
          configurationHash: 'a'.repeat(64),
          members: [{ userId: ana }],
        }),
      )
      expect(room).toMatchObject({
        source: 'MATCHMAKING',
        simulationVersion: '1',
        configurationHash: 'a'.repeat(64),
      })
      // never joined by code, only seated by matchmaking
      expect(await repos.rooms.join('ABC234', bia)).toEqual({ status: 'not_joinable' })
      expect(await repos.rooms.startConfirmation(room.id, DEADLINE)).toEqual({
        status: 'not_full',
      })
      expect(await repos.rooms.addMember(room.id, bia)).toMatchObject({
        status: 'joined',
        room: { members: [{ player: { id: ana } }, { player: { id: bia } }] },
      })
      expect(await repos.rooms.addMember(room.id, caio)).toEqual({ status: 'full' })

      expect(await repos.rooms.startConfirmation(room.id, DEADLINE)).toMatchObject({
        status: 'started',
        room: { phase: 'CONFIRMING', acceptDeadline: DEADLINE },
      })
      expect(await repos.rooms.acceptMatch(room.id, caio, DEADLINE)).toEqual({
        status: 'not_confirming',
      })
      expect(await repos.rooms.acceptMatch(room.id, ana, DEADLINE)).toMatchObject({
        status: 'accepted',
        started: false,
        room: { phase: 'CONFIRMING', members: [{ ready: true }, { ready: false }] },
      })
      expect(await repos.rooms.acceptMatch(room.id, ana, DEADLINE)).toEqual({
        status: 'already_accepted',
      })
      expect(await repos.rooms.acceptMatch(room.id, bia, DEADLINE)).toMatchObject({
        status: 'accepted',
        started: true,
        room: {
          phase: 'SELECTING',
          selectionDeadline: DEADLINE,
          acceptDeadline: null,
          members: [{ ready: false }, { ready: false }],
        },
      })

      // ana (the host) goes: bia stays, hosts, and the room waits for a new opponent
      expect(await repos.rooms.reopen(room.id, [ana])).toMatchObject({
        status: 'reopened',
        room: {
          hostId: bia,
          phase: 'WAITING',
          selectionDeadline: null,
          members: [{ player: { id: bia }, ready: false, characterId: null }],
        },
      })
      expect(await repos.rooms.reopen(room.id, [bia])).toMatchObject({
        status: 'closed',
        room: { status: 'CLOSED' },
      })
      expect(await repos.rooms.reopen(room.id, [bia])).toEqual({ status: 'not_found' })
    })

    it('lists open public waiting rooms with a free seat', async () => {
      await repos.rooms.create(roomData({ visibility: 'PUBLIC' }))
      await repos.rooms.create(roomOf(bia, 'XYZ789', { visibility: 'PUBLIC' }))
      await repos.rooms.create(roomOf(caio, 'PRV234'))

      const codes = async (limit = 10) =>
        (await repos.rooms.listJoinable(limit)).map((room) => room.code).sort()
      expect(await codes()).toEqual(['ABC234', 'XYZ789'])
      expect(await codes(1)).toHaveLength(1)

      const duda = (await createUser({ displayName: 'Duda_Player' })).id
      await repos.rooms.join('XYZ789', duda)
      expect(await codes()).toEqual(['ABC234'])
    })
  })

  describe('CatalogRepository', () => {
    it('lists the active characters and serums', async () => {
      expect((await repos.catalog.listCharacters()).map((item) => item.id)).toEqual([
        'char_rx9',
        'char_xandros',
      ])
      expect((await repos.catalog.listSerums()).map((item) => item.id)).toEqual([
        'serum_blue',
        'serum_green',
        'serum_pink',
        'serum_purple',
        'serum_red',
      ])
    })

    it('finds active items by id and leaves unknown ones out', async () => {
      expect(await repos.catalog.findActiveCharacter('char_rx9')).toMatchObject({ name: 'Rx9' })
      expect(await repos.catalog.findActiveCharacter('char_nobody')).toBeNull()
      const serums = await repos.catalog.findActiveSerums(['serum_red', 'serum_gold'])
      expect(serums.map((item) => item.id)).toEqual(['serum_red'])
      expect(await repos.catalog.findActiveSerums([])).toEqual([])
    })
  })

  describe('InventoryRepository', () => {
    let ana: string

    beforeEach(async () => {
      ana = (await createUser({ displayName: 'Ana_Player' })).id
    })

    it('grants items once: granting again returns nothing new', async () => {
      const first = await repos.inventory.grant(
        ana,
        [
          { itemType: 'SERUM', itemId: 'serum_red' },
          { itemType: 'SERUM', itemId: 'serum_blue' },
        ],
        'starter',
      )
      expect(first.map((item) => item.itemId).sort()).toEqual(['serum_blue', 'serum_red'])
      expect(first[0]).toMatchObject({
        userId: ana,
        itemType: 'SERUM',
        quantity: 1,
        source: 'starter',
      })

      const again = await repos.inventory.grant(
        ana,
        [
          { itemType: 'SERUM', itemId: 'serum_red' },
          { itemType: 'SERUM', itemId: 'serum_pink' },
        ],
        'admin',
      )
      expect(again.map((item) => item.itemId)).toEqual(['serum_pink'])
      expect(await repos.inventory.grant(ana, [], 'admin')).toEqual([])

      const owned = await repos.inventory.listOf(ana)
      expect(owned.map((item) => item.itemId).sort()).toEqual([
        'serum_blue',
        'serum_pink',
        'serum_red',
      ])
      // the first grant keeps its source
      expect(owned.find((item) => item.itemId === 'serum_red')?.source).toBe('starter')
    })

    it('tells which serums a player is missing', async () => {
      await repos.inventory.grant(ana, [{ itemType: 'SERUM', itemId: 'serum_red' }], 'starter')

      expect(await repos.inventory.missingSerums(ana, ['serum_red', 'serum_blue'])).toEqual([
        'serum_blue',
      ])
      expect(await repos.inventory.missingSerums(ana, ['serum_red'])).toEqual([])
      expect(await repos.inventory.missingSerums(ana, [])).toEqual([])
    })
  })

  describe('SerumKitsRepository', () => {
    let ana: string
    let bia: string

    beforeEach(async () => {
      ana = (await createUser({ displayName: 'Ana_Player' })).id
      bia = (await createUser({ displayName: 'Bia_Player' })).id
    })

    it('saves kits per account, and saving again replaces one', async () => {
      expect(await repos.serumKits.listOf(ana)).toEqual([])

      const saved = await repos.serumKits.save(ana, 2, ['serum_red', 'serum_red'])
      expect(saved).toMatchObject({ kit: 2, serumIds: ['serum_red', 'serum_red'] })
      await repos.serumKits.save(ana, 1, ['serum_blue', 'serum_blue', 'serum_blue'])
      await repos.serumKits.save(ana, 2, [])
      await repos.serumKits.save(bia, 1, ['serum_pink'])

      expect(await repos.serumKits.listOf(ana)).toMatchObject([
        { kit: 1, serumIds: ['serum_blue', 'serum_blue', 'serum_blue'] },
        { kit: 2, serumIds: [] },
      ])
      expect(await repos.serumKits.listOf(bia)).toMatchObject([
        { kit: 1, serumIds: ['serum_pink'] },
      ])
    })

    it('refuses a kit number or a serum count the database does not allow', async () => {
      await expect(repos.serumKits.save(ana, 3, [])).rejects.toThrow()
      await expect(
        repos.serumKits.save(ana, 1, ['serum_red', 'serum_red', 'serum_red', 'serum_red']),
      ).rejects.toThrow()
    })
  })

  describe('MatchesRepository', () => {
    let ana: string
    let bia: string
    let caio: string
    const HASH = 'a'.repeat(64)
    const CONNECT = new Date('2030-01-01T00:01:00.000Z')
    const EXPIRES = new Date('2030-01-01T00:40:00.000Z')

    const matchData = (first: string, second: string): CreateMatchData => ({
      roomId: null,
      source: 'MATCHMAKING',
      mode: '1v1',
      mapId: 'map_story',
      simulationVersion: '1',
      configurationHash: HASH,
      networkProfile: 'default_v1',
      connectDeadline: CONNECT,
      expiresAt: EXPIRES,
      // created out of slot order on purpose
      players: [
        {
          userId: second,
          slot: 2,
          characterId: 'char_xandros',
          serumIds: ['serum_green', 'serum_green', 'serum_blue'],
          resultReporter: false,
        },
        {
          userId: first,
          slot: 1,
          characterId: 'char_rx9',
          serumIds: ['serum_pink', 'serum_blue', 'serum_red'],
          resultReporter: true,
        },
      ],
    })

    beforeEach(async () => {
      ana = (await createUser({ displayName: 'Ana_Player' })).id
      bia = (await createUser({ displayName: 'Bia_Player' })).id
      caio = (await createUser({ displayName: 'Caio_Player' })).id
    })

    it('creates a pending match with its players by slot, found by id', async () => {
      const match = await repos.matches.create(matchData(ana, bia))

      expect(match).toMatchObject({
        source: 'MATCHMAKING',
        mode: '1v1',
        mapId: 'map_story',
        status: 'PENDING',
        simulationVersion: '1',
        configurationHash: HASH,
        networkProfile: 'default_v1',
        connectDeadline: CONNECT,
        expiresAt: EXPIRES,
        endReason: null,
        startedAt: null,
        endedAt: null,
        players: [
          {
            player: { id: ana, displayName: 'Ana_Player', avatar: null },
            slot: 1,
            characterId: 'char_rx9',
            serumIds: ['serum_pink', 'serum_blue', 'serum_red'],
            resultReporter: true,
            authenticatedAt: null,
          },
          {
            player: { id: bia },
            slot: 2,
            serumIds: ['serum_green', 'serum_green', 'serum_blue'],
            resultReporter: false,
          },
        ],
      })
      expect(await repos.matches.findById(match.id)).toEqual(match)
      expect(await repos.matches.findById(randomUUID())).toBeNull()
    })

    it("finds a player's active and latest match, and lists the active ones", async () => {
      const ended = await repos.matches.create(matchData(ana, caio))
      await repos.matches.end(ended.id, ['PENDING'], 'CANCELLED', 'player_not_connected')
      // created_at has millisecond precision: keep the two matches apart
      await new Promise((resolve) => setTimeout(resolve, 5))
      const active = await repos.matches.create(matchData(ana, bia))

      expect((await repos.matches.findActiveOf(ana))?.id).toBe(active.id)
      expect((await repos.matches.findActiveOf(bia))?.id).toBe(active.id)
      expect(await repos.matches.findActiveOf(caio)).toBeNull()
      expect((await repos.matches.listActive()).map((match) => match.id)).toEqual([active.id])

      expect((await repos.matches.findLatestOf(ana))?.id).toBe(active.id)
      expect((await repos.matches.findLatestOf(caio))?.id).toBe(ended.id)
      const duda = (await createUser({ displayName: 'Duda_Player' })).id
      expect(await repos.matches.findLatestOf(duda)).toBeNull()
    })

    it('starts the match when every player has passed authentication', async () => {
      const match = await repos.matches.create(matchData(ana, bia))

      const first = await repos.matches.authenticate(match.id, bia)
      expect(first).toMatchObject({ status: 'authenticated', started: false })
      if (first.status !== 'authenticated') throw new Error('not authenticated')
      expect(first.match.status).toBe('PENDING')
      const biaPassedAt = first.match.players[1]?.authenticatedAt
      expect(biaPassedAt).toBeInstanceOf(Date)

      const second = await repos.matches.authenticate(match.id, ana)
      expect(second).toMatchObject({
        status: 'authenticated',
        started: true,
        match: { status: 'IN_PROGRESS', startedAt: expect.any(Date) as Date },
      })

      // reconnecting keeps the first time and starts nothing again
      const again = await repos.matches.authenticate(match.id, bia)
      expect(again).toMatchObject({ status: 'authenticated', started: false })
      if (again.status !== 'authenticated') throw new Error('not authenticated')
      expect(again.match.players[1]?.authenticatedAt).toEqual(biaPassedAt)
    })

    it('refuses authentication outside the match, or after it ended', async () => {
      const match = await repos.matches.create(matchData(ana, bia))

      expect(await repos.matches.authenticate(randomUUID(), ana)).toEqual({ status: 'not_found' })
      expect(await repos.matches.authenticate(match.id, caio)).toEqual({ status: 'not_found' })

      await repos.matches.end(match.id, ['PENDING'], 'CANCELLED', 'player_not_connected')
      expect(await repos.matches.authenticate(match.id, ana)).toMatchObject({
        status: 'not_joinable',
        match: { status: 'CANCELLED' },
      })
    })

    it('ends a match only from the expected statuses, once', async () => {
      const match = await repos.matches.create(matchData(ana, bia))

      expect(await repos.matches.end(match.id, ['IN_PROGRESS'], 'ABANDONED', 'timeout')).toBeNull()

      const ended = await repos.matches.end(
        match.id,
        ['PENDING'],
        'CANCELLED',
        'player_not_connected',
      )
      expect(ended).toMatchObject({
        status: 'CANCELLED',
        endReason: 'player_not_connected',
        endedAt: expect.any(Date) as Date,
      })
      expect(await repos.matches.end(match.id, ['PENDING'], 'CANCELLED', null)).toBeNull()
      expect(await repos.matches.end(randomUUID(), ['PENDING'], 'CANCELLED', null)).toBeNull()
    })
  })
}
