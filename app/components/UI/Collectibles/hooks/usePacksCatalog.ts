import { usePackTypes } from './collectibles-api/usePackTypes';
import { usePackCategories } from './collectibles-api/usePackCategories';
import { buildPacksCatalog } from '../utils/packsCatalog';
import { featuredPackTypesRequest } from '../Collectibles.constants';
import { catalogPackFrom, packCategoryMappingFrom } from '../utils/packTypes';

export function usePacksCatalog() {
  const { data: catalogue, isPending } = usePackTypes(featuredPackTypesRequest);
  const { data: packCategories } = usePackCategories();

  return {
    ...buildPacksCatalog(
      catalogue?.items.map(catalogPackFrom) ?? [],
      packCategories && packCategoryMappingFrom(packCategories),
    ),
    isPending,
  };
}
