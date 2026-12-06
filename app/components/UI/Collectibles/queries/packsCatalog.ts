import { queryOptions } from '@tanstack/react-query';
import Engine from '../../../../core/Engine';
import Logger from '../../../../util/Logger';
import {
  fetchMockCatalogPacks,
  fetchMockPackCategoryMapping,
} from '../mocks/packsCatalog';
import { PACK_PARTNER_ENVIRONMENT } from '../providers/pack-partner/constants/environment';
import { isPackPartnerError } from '../providers/pack-partner/services/errors';
import { toCatalogPacks } from '../utils/packsCatalog';
import { collectiblesPackKeys } from './homePacks';

export const collectiblesCatalogKeys = {
  packs: () => [...collectiblesPackKeys.all(), 'catalog'] as const,
  categories: () => ['collectibles', 'packCategories'] as const,
};

const isNotConfigured = (error: unknown) =>
  isPackPartnerError(error) && error.code === 'CONFIGURATION_ERROR';

async function withMockFallback<Data>(
  real: () => Promise<Data>,
  mock: () => Promise<Data>,
) {
  try {
    return await real();
  } catch (error) {
    if (!isNotConfigured(error)) {
      Logger.error(error as Error, 'Collectibles: falling back to mock data');
    }

    return await mock();
  }
}

async function fetchCatalogPacks() {
  const packs = await Engine.controllerMessenger.call(
    'PackPartnerDataService:getPacks',
    PACK_PARTNER_ENVIRONMENT,
  );

  return toCatalogPacks(packs);
}

export const collectiblesCatalogPacksOptions = queryOptions({
  queryKey: collectiblesCatalogKeys.packs(),
  queryFn: async () =>
    await withMockFallback(fetchCatalogPacks, fetchMockCatalogPacks),
  retry: false,
});

export const collectiblesPackCategoriesOptions = queryOptions({
  queryKey: collectiblesCatalogKeys.categories(),
  queryFn: fetchMockPackCategoryMapping,
});
