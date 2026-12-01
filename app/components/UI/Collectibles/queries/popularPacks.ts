import { queryOptions } from '@tanstack/react-query';
import { fetchMockPopularPacks } from '../mocks/popularPacks';
import { collectiblesPackKeys } from './homePacks';
import type { AvailablePopularPack, PopularPack } from '../types/packs';

export const popularPacksLimit = 10;

function isAvailable(pack: PopularPack): pack is AvailablePopularPack {
  return pack.isMachineOpen && pack.priceUsd !== undefined;
}

export function selectPopularPacks(packs: PopularPack[]) {
  return packs.filter(isAvailable).slice(0, popularPacksLimit);
}

export const collectiblesPopularPacksOptions = queryOptions({
  queryKey: [...collectiblesPackKeys.all(), 'popular'],
  queryFn: fetchMockPopularPacks,
  select: selectPopularPacks,
});
