import type {
  PackCatalogue,
  PackCategories,
} from '../services/clients/CollectiblesApi.types';
import { usdFromBaseUnits } from '../providers/pack-partner/utils/format';

type PackTypeItem = PackCatalogue['items'][number];

export const isPackAvailable = ({ pack }: PackTypeItem) =>
  pack.availableCount !== 0;

export const catalogPackFrom = (item: PackTypeItem) => ({
  code: item.pack.packType,
  name: item.pack.name,
  openedCount: item.stats.openedCount,
  priceUsd: usdFromBaseUnits(item.pack.price),
  isMachineOpen: isPackAvailable(item),
  imageUrl: item.pack.imageUrl ?? undefined,
});

export const homePackFrom = (item: PackTypeItem) => ({
  ...catalogPackFrom(item),
  subtitle: item.pack.category,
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
