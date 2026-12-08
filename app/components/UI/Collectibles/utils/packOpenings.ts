import type { CollectiblesOpening } from '../types/collectibles';

export const recentOpeningsRequest = (packType: string) => ({
  packType,
  sort: 'openedAt' as const,
  order: 'desc' as const,
  limit: 10,
});

export const topOpeningRequest = (packType: string) => ({
  packType,
  sort: 'insuredValue' as const,
  order: 'desc' as const,
  limit: 1,
});

export const openingsFrom = (
  data?: CollectiblesOpening[] | { items: CollectiblesOpening[] },
) => (Array.isArray(data) ? data : (data?.items ?? []));
