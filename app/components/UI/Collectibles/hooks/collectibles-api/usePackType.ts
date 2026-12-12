import { useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useQuery } from '@metamask/react-data-query';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';
import type {
  CataloguePack,
  PackCatalogue,
} from '../../services/clients/CollectiblesApi.types';
import { collectiblesQueryKeys } from '../../services/data-services/collectiblesQueryKeys';
import { collectiblesQueryScope } from '../../services/data-services/collectiblesQueryScope';
import type { CollectiblesQueryOptions } from './collectiblesApiQuery.types';
import { useCollectiblesQueryOptions } from './useCollectiblesQueryOptions';

/**
 * Read the pack's catalogue details independently of its activity.
 */
export function usePackType(
  packType: string,
  { enabled = true }: CollectiblesQueryOptions = {},
): UseQueryResult<CataloguePack> {
  const queryClient = useQueryClient();
  const online = useNetworkTier() !== 'NONE';
  const queryOptions = useCollectiblesQueryOptions(enabled && online);
  const scope = collectiblesQueryScope();

  // Show the cached catalogue copy while the detail read resolves.
  // An empty request matches every cached catalogue request.
  const placeholderData = queryClient
    .getQueriesData<PackCatalogue>({
      queryKey: collectiblesQueryKeys.api('getPackTypes', scope, {}),
    })
    .flatMap(([, catalogue]) => catalogue?.items ?? [])
    .find(({ pack }) => pack.packType === packType)?.pack;

  return useQuery<CataloguePack>({
    queryKey: collectiblesQueryKeys.api('getPackType', scope, { packType }),
    ...queryOptions,
    placeholderData,
  });
}
