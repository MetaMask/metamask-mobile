import { usePackTypes } from './collectibles-api/usePackTypes';
import { buildPacksCatalog } from '../utils/packsCatalog';
import { featuredPackTypesRequest } from '../Collectibles.constants';

export function usePacksCatalog() {
  const {
    data: catalogue,
    isLoading,
    refetch,
  } = usePackTypes(featuredPackTypesRequest);

  return {
    ...buildPacksCatalog(catalogue?.items ?? [], catalogue?.categories ?? []),
    isLoading,
    isUnavailable: !catalogue && !isLoading,
    refetch,
  };
}
