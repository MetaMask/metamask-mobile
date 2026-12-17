import type { QueryKey } from '@metamask/base-data-service';
import type { UseQueryOptions, UseQueryResult } from '@tanstack/react-query';
import { useQuery } from '@metamask/react-data-query';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';
import { collectiblesQueryKeys } from '../../services/data-services/collectiblesQueryKeys';
import { collectiblesQueryScope } from '../../services/data-services/collectiblesQueryScope';
import { useCollectiblesQueryOptions } from './useCollectiblesQueryOptions';
import type {
  CollectiblesApiRequest,
  CollectiblesApiResult,
  CollectiblesQueryOptions,
} from './collectiblesApiQuery.types';

// Only reads with one request object and no endpoint-specific observer policy.
type Method =
  | 'getCardStats'
  | 'getPack'
  | 'getPackType'
  | 'getPackTypeStats'
  | 'getPackTypeEpicIntervals'
  | 'getPacks'
  | 'getWalletLeaderboard'
  | 'getWalletStats'
  | 'getWalletsPokedex'
  | 'getWalletsStats';

/** Shared observer for online reads, with optional foreground polling. */
export function useCollectiblesApiQuery<Key extends Method>(
  method: Key,
  request: CollectiblesApiRequest<Key>,
  {
    enabled = true,
    refetchInterval = false,
    placeholderData,
  }: CollectiblesQueryOptions & {
    refetchInterval?: number | false;
    placeholderData?: UseQueryOptions<
      CollectiblesApiResult<Key>,
      Error,
      CollectiblesApiResult<Key>,
      QueryKey
    >['placeholderData'];
  } = {},
): UseQueryResult<CollectiblesApiResult<Key>> {
  const online = useNetworkTier() !== 'NONE';
  const queryOptions = useCollectiblesQueryOptions(enabled && online);
  return useQuery<CollectiblesApiResult<Key>>({
    queryKey: collectiblesQueryKeys.api(
      method,
      collectiblesQueryScope(),
      request,
    ),
    ...queryOptions,
    refetchInterval: queryOptions.enabled ? refetchInterval : false,
    refetchIntervalInBackground: false,
    placeholderData,
  });
}
