import { useCollectiblesPackTypes } from './collectibles-api/useCollectiblesPackTypes';
import type { CataloguePack } from '../services/clients/CollectiblesApi.types';

const homePackFrom = (pack: CataloguePack) => ({
  code: pack.packType,
  name: pack.name,
  subtitle: pack.category,
  imageUrl: pack.imageUrl ?? undefined,
  imageContentFit: 'cover' as const,
  openedCount: pack.openedCount,
  priceUsd: Number(pack.price) / 1e6,
});

export function useHomePacks() {
  const query = useCollectiblesPackTypes();

  return { ...query, data: query.data?.items.map(homePackFrom) };
}
