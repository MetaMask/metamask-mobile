import { useQuery } from '@metamask/react-data-query';
import type { PackCatalogueRequest } from '../../services/clients/CollectiblesApi.types';
import { packTypesQuery } from '../../services/data-services/collectiblesQueryKeys';
import { useCollectiblesQueryOptions } from './useCollectiblesQueryOptions';

export function usePackTypes(request?: PackCatalogueRequest) {
  const options = useCollectiblesQueryOptions();
  return useQuery({ ...packTypesQuery(request), ...options });
}
