import type { PackCatalogue } from '../services/clients/CollectiblesApi.types';
import type { ListedPack } from '../types/packs';
import { catalogPackFrom, isPackAvailable } from './packTypes';

/**
 * Packs and chips for the Packs tab. Hides sold-out packs, sorts by price then
 * chip order, and drops chips with no pack.
 */
export function buildPacksCatalog(
  items: PackCatalogue['items'],
  categories: PackCatalogue['categories'],
) {
  const sortedCategories = [...categories].sort(
    (a, b) => a.sortOrder - b.sortOrder,
  );
  const chipOrder = new Map(
    sortedCategories.map((category, index) => [category.id, index]),
  );

  const listedPacks: ListedPack[] = items
    .filter(isPackAvailable)
    .map((item) => ({
      ...catalogPackFrom(item),
      categoryId: chipOrder.has(item.pack.categoryId)
        ? item.pack.categoryId
        : undefined,
    }));

  function rankOf(pack: ListedPack) {
    return chipOrder.get(pack.categoryId ?? '') ?? sortedCategories.length;
  }

  listedPacks.sort((a, b) => a.priceUsd - b.priceUsd || rankOf(a) - rankOf(b));

  return {
    packs: listedPacks,
    categories: sortedCategories
      .filter((category) =>
        listedPacks.some((pack) => pack.categoryId === category.id),
      )
      .map(({ id, name }) => ({ id, name })),
  };
}
