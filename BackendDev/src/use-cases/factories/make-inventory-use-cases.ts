import { GetCatalogUseCase } from '@/use-cases/inventory/get-catalog'
import { GetSerumKitsUseCase } from '@/use-cases/inventory/get-serum-kits'
import { GrantItemsUseCase } from '@/use-cases/inventory/grant-items'
import { ListInventoryUseCase } from '@/use-cases/inventory/list-inventory'
import { SaveSerumKitUseCase } from '@/use-cases/inventory/save-serum-kit'

import {
  makeCatalogRepository,
  makeInventoryRepository,
  makeMatchesRepository,
  makeSerumKitsRepository,
  makeUsersRepository,
} from './make-repositories'

export const makeGetCatalogUseCase = () => new GetCatalogUseCase(makeCatalogRepository())
export const makeListInventoryUseCase = () => new ListInventoryUseCase(makeInventoryRepository())
export const makeGetSerumKitsUseCase = () =>
  new GetSerumKitsUseCase(makeSerumKitsRepository(), makeMatchesRepository())
export const makeSaveSerumKitUseCase = () =>
  new SaveSerumKitUseCase(
    makeCatalogRepository(),
    makeInventoryRepository(),
    makeSerumKitsRepository(),
  )
export const makeGrantItemsUseCase = () =>
  new GrantItemsUseCase(makeUsersRepository(), makeCatalogRepository(), makeInventoryRepository())
