import { useCollectiblesPackTypes } from './collectibles-api/useCollectiblesPackTypes';
import { buildPacksCatalog } from '../utils/packsCatalog';
import { catalogPackFrom, packCategoryMappingFrom } from '../utils/packTypes';

export function usePacksCatalog() {
  const { data: catalogue, isPending } = useCollectiblesPackTypes();

  return {
    ...buildPacksCatalog(
      catalogue?.items.map(catalogPackFrom) ?? [],
      catalogue && packCategoryMappingFrom(catalogue),
    ),
    isPending,
  };
}
