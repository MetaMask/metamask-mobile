import type { PackCatalogue } from '../services/clients/CollectiblesApi.types';
import type { ListedPack } from '../types/packs';
import { catalogPackFrom, isPackAvailable } from './packTypes';

/** Keep the API menu intact. Equal-price packs follow its display order. */
export function buildPacksCatalog(
  items: PackCatalogue['items'],
  categories: PackCatalogue['categories'],
) {
  const chipOrder = new Map(categories.map(({ id }, index) => [id, index]));

  const listedPacks: ListedPack[] = items
    .filter(isPackAvailable)
    .map((item) => ({
      ...catalogPackFrom(item),
      categoryId: chipOrder.has(item.pack.categoryId)
        ? item.pack.categoryId
        : undefined,
    }));

  function rankOf(pack: ListedPack) {
    return chipOrder.get(pack.categoryId ?? '') ?? categories.length;
  }

  listedPacks.sort((a, b) => a.priceUsd - b.priceUsd || rankOf(a) - rankOf(b));

  return { packs: listedPacks, categories };
}
