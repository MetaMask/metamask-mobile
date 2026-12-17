import { useQuery } from '@metamask/react-data-query';
import type { PackCatalogueRequest } from '#app/features/Collectibles/services/clients/CollectiblesApi.types';
import { packTypesQuery } from '#app/features/Collectibles/services/data-services/collectiblesQueryKeys';
import { useCollectiblesQueryOptions } from '#app/features/Collectibles/hooks/collectibles-api/useCollectiblesQueryOptions';

export function usePackTypes(request?: PackCatalogueRequest) {
  const options = useCollectiblesQueryOptions();
  return useQuery({ ...packTypesQuery(request), ...options });
}
