import type { PackCatalogue } from '../services/clients/CollectiblesApi.types';
import type { ListedPack } from '../types/packs';
import { catalogPackFrom, isPackAvailable } from './packTypes';
import { isInPriceRange, type PriceRange } from './price';

/** Keep the API menu intact. Equal-price packs follow its display order. */
export function buildPacksCatalog(
  items: PackCatalogue['items'],
  categories: PackCatalogue['categories'],
) {
  const chips = new Map(
    categories.map(({ id, name }, index) => [id, { index, name }]),
  );

  const listedPacks = items.filter(isPackAvailable).map((item) => ({
    ...catalogPackFrom(item),
    categoryName: chips.get(item.pack.categoryId)?.name ?? item.pack.category,
    epicDelta: item.stats.epicDelta,
    categoryId: chips.has(item.pack.categoryId)
      ? item.pack.categoryId
      : undefined,
  }));

  function rankOf(pack: ListedPack) {
    return chips.get(pack.categoryId ?? '')?.index ?? categories.length;
  }

  listedPacks.sort((a, b) => a.priceUsd - b.priceUsd || rankOf(a) - rankOf(b));

  return { packs: listedPacks, categories };
}

type CatalogueListing = ReturnType<typeof buildPacksCatalog>['packs'][number];

export const packSorts = [
  'most_popular',
  'lowest_price',
  'highest_price',
  'epic_hunt',
] as const;

export interface PackFilters {
  priceRange: PriceRange;
  sort: (typeof packSorts)[number];
}

export const defaultPackFilters: PackFilters = {
  priceRange: 'all',
  sort: 'lowest_price',
};

function normalizeSearch(value: string) {
  // Separate accents from their base letters before removing combining marks.
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

export function getVisiblePacks(
  packs: CatalogueListing[],
  { priceRange, sort }: PackFilters,
  query: string,
  categoryId?: string,
) {
  const search = normalizeSearch(query);
  const filteredPacks = packs.filter(
    (pack) =>
      (!categoryId || pack.categoryId === categoryId) &&
      isInPriceRange(pack.priceUsd, priceRange) &&
      (!search ||
        normalizeSearch(pack.name).includes(search) ||
        normalizeSearch(pack.categoryName).includes(search)),
  );

  // The catalogue's ascending price and chip order breaks ties in every sort.
  if (sort === 'lowest_price') {
    return filteredPacks;
  }

  return filteredPacks.sort((a, b) => {
    if (sort === 'highest_price') {
      return b.priceUsd - a.priceUsd;
    }
    if (sort === 'most_popular') {
      return b.openedCount - a.openedCount;
    }

    const missingEpicDelta = Number.NEGATIVE_INFINITY;
    return (
      (b.epicDelta ?? missingEpicDelta) - (a.epicDelta ?? missingEpicDelta) || 0
    );
  });
}
