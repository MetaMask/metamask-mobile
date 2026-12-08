import type { PackCatalogue } from '../services/clients/CollectiblesApi.types';
import type { CollectiblesPack } from '../types/collectibles';

export const catalogPackFrom = (pack: CollectiblesPack) => ({
  code: pack.packType,
  name: pack.name,
  openedCount: pack.openedCount,
  priceUsd: Number(pack.price) / 1e6,
  isMachineOpen: pack.availableCount !== 0,
  imageUrl: pack.imageUrl ?? undefined,
});

export const homePackFrom = (pack: CollectiblesPack) => ({
  ...catalogPackFrom(pack),
  subtitle: pack.category,
  imageContentFit: 'cover' as const,
});

export const packCategoryMappingFrom = (catalogue: PackCatalogue) => ({
  categories: [...catalogue.categories]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map(({ id, name }) => ({ id, name })),
  packCategories: Object.fromEntries(
    catalogue.items.map((pack) => [pack.packType, pack.categoryId]),
  ),
});
