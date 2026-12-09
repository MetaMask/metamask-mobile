import type { PackCategories } from '../services/clients/CollectiblesApi.types';
import { usdFromBaseUnits } from '../providers/pack-partner/utils/format';
import type { CollectiblesPack } from '../types/collectibles';

export const featuredPackTypesRequest = { sort: 'featured' } as const;

export const catalogPackFrom = (pack: CollectiblesPack) => ({
  code: pack.packType,
  name: pack.name,
  openedCount: pack.openedCount,
  priceUsd: usdFromBaseUnits(pack.price),
  isMachineOpen: pack.availableCount !== 0,
  imageUrl: pack.imageUrl ?? undefined,
});

export const homePackFrom = (pack: CollectiblesPack) => ({
  ...catalogPackFrom(pack),
  subtitle: pack.category,
  imageContentFit: 'cover' as const,
});

export const packCategoryMappingFrom = ({
  categories,
  categoryByPackType,
}: PackCategories) => ({
  categories: [...categories]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map(({ id, label }) => ({ id, name: label })),
  packCategories: categoryByPackType,
});
