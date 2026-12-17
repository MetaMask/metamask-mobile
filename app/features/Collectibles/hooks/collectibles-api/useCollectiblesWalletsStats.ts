import type { UseQueryResult } from '@tanstack/react-query';
import { useCollectiblesApiQuery } from './useCollectiblesApiQuery';
import type {
  CollectiblesApiRequest,
  CollectiblesApiResult,
  CollectiblesQueryOptions,
} from './collectiblesApiQuery.types';

/** Read `getWalletsStats` unchanged. Callers choose API filters and presentation. */
export function useCollectiblesWalletsStats(
  request: CollectiblesApiRequest<'getWalletsStats'>,
  options: CollectiblesQueryOptions & { refetchInterval?: number | false } = {},
): UseQueryResult<CollectiblesApiResult<'getWalletsStats'>> {
  return useCollectiblesApiQuery('getWalletsStats', request, options);
}
