import { useCollectiblesQueryOptions } from './useCollectiblesQueryOptions';
import type { UseQueryResult } from '@tanstack/react-query';
import { useQuery } from '@metamask/react-data-query';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';
import {
  type PackCatalogue,
  type PackCatalogueRequest,
} from '../../services/clients/CollectiblesApi.types';
import { collectiblesQueryKeys } from '../../services/data-services/collectiblesQueryKeys';
import { collectiblesQueryScope } from '../../services/data-services/collectiblesQueryScope';
import type { CollectiblesQueryOptions } from './collectiblesApiQuery.types';

/** Raw catalogue response. Screens choose ranking, filters and time window. */
export function useCollectiblesPackTypes(
  request: PackCatalogueRequest = {},
  { enabled = true }: CollectiblesQueryOptions = {},
): UseQueryResult<PackCatalogue> {
  const online = useNetworkTier() !== 'NONE';
  const queryOptions = useCollectiblesQueryOptions(enabled && online);
  return useQuery<PackCatalogue>({
    queryKey: collectiblesQueryKeys.api(
      'getPackTypes',
      collectiblesQueryScope(),
      request,
    ),
    ...queryOptions,
    gcTime: 0,
  });
}
