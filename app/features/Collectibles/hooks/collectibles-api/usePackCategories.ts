import { useQuery } from '@metamask/react-data-query';
import { packCategoriesQuery } from '#app/features/Collectibles/services/data-services/collectiblesQueryKeys';
import { useCollectiblesQueryOptions } from '#app/features/Collectibles/hooks/collectibles-api/useCollectiblesQueryOptions';

export function usePackCategories({ enabled = true } = {}) {
  const options = useCollectiblesQueryOptions(enabled);

  return useQuery({ ...packCategoriesQuery(), ...options });
}
