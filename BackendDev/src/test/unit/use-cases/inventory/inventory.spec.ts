import { beforeEach, describe, expect, it } from 'vitest'

import { SerumNotOwnedError } from '@/use-cases/_errors/inventory-errors'
import { PlayerNotFoundError } from '@/use-cases/_errors/profile-errors'
import { UnknownSerumError } from '@/use-cases/_errors/selection-errors'
import { GetCatalogUseCase } from '@/use-cases/inventory/get-catalog'
import { GetSerumKitsUseCase } from '@/use-cases/inventory/get-serum-kits'
import { GrantItemsUseCase } from '@/use-cases/inventory/grant-items'
import { ListInventoryUseCase } from '@/use-cases/inventory/list-inventory'
import { SaveSerumKitUseCase } from '@/use-cases/inventory/save-serum-kit'
import { makeCreateUserData } from '@/test/helpers/factories/make-repository-data'
import { InMemoryCatalogRepository } from '@/test/helpers/in-memory/in-memory-catalog-repository'
import { InMemoryDatabase } from '@/test/helpers/in-memory/in-memory-database'
import { InMemoryInventoryRepository } from '@/test/helpers/in-memory/in-memory-inventory-repository'
import { InMemoryMatchesRepository } from '@/test/helpers/in-memory/in-memory-matches-repository'
import { InMemorySerumKitsRepository } from '@/test/helpers/in-memory/in-memory-serum-kits-repository'
import { InMemoryUsersRepository } from '@/test/helpers/in-memory/in-memory-users-repository'

describe('inventory use cases', () => {
  let db: InMemoryDatabase
  let catalog: InMemoryCatalogRepository
  let inventory: InMemoryInventoryRepository
  let kits: InMemorySerumKitsRepository
  let matches: InMemoryMatchesRepository
  let saveKit: SaveSerumKitUseCase
  let grant: GrantItemsUseCase
  let ana: string

  beforeEach(async () => {
    db = new InMemoryDatabase()
    // a serum that is not a starter item, so ownership can be tested
    db.serums.push({ ...db.serums[0]!, id: 'serum_gold', name: 'Gold Serum' })
    const users = new InMemoryUsersRepository(db)
    catalog = new InMemoryCatalogRepository(db)
    inventory = new InMemoryInventoryRepository(db)
    kits = new InMemorySerumKitsRepository(db)
    matches = new InMemoryMatchesRepository(db)
    saveKit = new SaveSerumKitUseCase(catalog, inventory, kits)
    grant = new GrantItemsUseCase(users, catalog, inventory)
    ana = (await users.create(makeCreateUserData({ displayName: 'Ana_Player' }))).id
  })

  it('lists the active catalog', async () => {
    db.characters.push({ ...db.characters[0]!, id: 'char_retired', active: false })

    const { characters, serums } = await new GetCatalogUseCase(catalog).execute()

    expect(characters.map((item) => item.id)).toEqual(['char_rx9', 'char_xandros'])
    expect(serums).toHaveLength(6)
  })

  it('gives the starter serums the first time the inventory is read, once', async () => {
    const list = new ListInventoryUseCase(inventory)

    const first = await list.execute({ userId: ana })
    await list.execute({ userId: ana })

    expect(first.map((item) => item.itemId).sort()).toEqual([
      'serum_blue',
      'serum_green',
      'serum_pink',
      'serum_purple',
      'serum_red',
    ])
    expect(first.every((item) => item.source === 'starter')).toBe(true)
    expect(db.inventoryItems).toHaveLength(5)
  })

  it('gives both kits, empty until saved, and no last loadout before the first match', async () => {
    const get = new GetSerumKitsUseCase(kits, matches)

    expect(await get.execute({ userId: ana })).toEqual({
      kits: [
        { kit: 1, serumIds: [] },
        { kit: 2, serumIds: [] },
      ],
      lastLoadout: null,
    })

    await saveKit.execute({ userId: ana, kit: 2, serumIds: ['serum_red', 'serum_red'] })
    expect((await get.execute({ userId: ana })).kits).toEqual([
      { kit: 1, serumIds: [] },
      { kit: 2, serumIds: ['serum_red', 'serum_red'] },
    ])
  })

  it('takes the last loadout from the last match, whatever the character', async () => {
    const bia = (
      await new InMemoryUsersRepository(db).create(
        makeCreateUserData({ displayName: 'Bia_Player' }),
      )
    ).id
    const match = (characterId: string, serumIds: string[]) =>
      matches.create({
        roomId: null,
        source: 'MATCHMAKING',
        mode: '1v1',
        mapId: 'map_story',
        simulationVersion: null,
        configurationHash: null,
        networkProfile: 'default_v1',
        connectDeadline: new Date(),
        expiresAt: new Date(),
        players: [
          { userId: ana, slot: 1, characterId, serumIds, resultReporter: true },
          { userId: bia, slot: 2, characterId: 'char_rx9', serumIds: [], resultReporter: false },
        ],
      })
    await match('char_rx9', ['serum_blue'])
    const last = await match('char_xandros', ['serum_pink', 'serum_pink'])

    expect(
      (await new GetSerumKitsUseCase(kits, matches).execute({ userId: ana })).lastLoadout,
    ).toEqual({
      characterId: 'char_xandros',
      serumIds: ['serum_pink', 'serum_pink'],
      matchId: last.id,
      playedAt: last.createdAt,
    })
  })

  it('refuses kits the player cannot have', async () => {
    const save = (serumIds: string[]) => saveKit.execute({ userId: ana, kit: 1, serumIds })

    // a serum may repeat, and a kit may be partial or empty
    await expect(save(['serum_blue', 'serum_blue', 'serum_blue'])).resolves.toMatchObject({
      serumIds: ['serum_blue', 'serum_blue', 'serum_blue'],
    })
    await expect(save([])).resolves.toMatchObject({ serumIds: [] })
    await expect(save(['serum_red', 'serum_x'])).rejects.toBeInstanceOf(UnknownSerumError)
    // exists, but ana doesn't own it
    await expect(save(['serum_red', 'serum_gold'])).rejects.toEqual(
      expect.objectContaining({
        constructor: SerumNotOwnedError,
        details: { serumIds: ['serum_gold'] },
      }),
    )
    expect(db.serumKits).toMatchObject([{ kit: 1, serumIds: [] }])
  })

  it('lets an admin grant serums, without duplicating them', async () => {
    const first = await grant.execute({ playerId: ana, serumIds: ['serum_gold', 'serum_gold'] })
    expect(first.granted.map((item) => item.itemId)).toEqual(['serum_gold'])
    expect(first.granted[0]?.source).toBe('admin')

    const again = await grant.execute({ playerId: ana, serumIds: ['serum_gold'] })
    expect(again.granted).toEqual([])
    expect(again.inventory).toHaveLength(1)

    // and now a kit with it works
    await expect(
      saveKit.execute({ userId: ana, kit: 1, serumIds: ['serum_red', 'serum_gold'] }),
    ).resolves.toMatchObject({ serumIds: ['serum_red', 'serum_gold'] })

    await expect(grant.execute({ playerId: ana, serumIds: ['serum_x'] })).rejects.toBeInstanceOf(
      UnknownSerumError,
    )
    await expect(
      grant.execute({ playerId: '00000000-0000-7000-8000-000000000000', serumIds: ['serum_red'] }),
    ).rejects.toBeInstanceOf(PlayerNotFoundError)
  })
})
