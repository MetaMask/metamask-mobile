import type { UseQueryResult } from '@tanstack/react-query';
import { useCollectiblesApiQuery } from './useCollectiblesApiQuery';
import type {
  CollectiblesApiRequest,
  CollectiblesApiResult,
  CollectiblesQueryOptions,
} from './collectiblesApiQuery.types';

/** Read `getWalletsPokedex` unchanged. Callers choose API filters and presentation. */
export function useCollectiblesWalletsPokedex(
  request: CollectiblesApiRequest<'getWalletsPokedex'>,
  options: CollectiblesQueryOptions & { refetchInterval?: number | false } = {},
): UseQueryResult<CollectiblesApiResult<'getWalletsPokedex'>> {
  return useCollectiblesApiQuery('getWalletsPokedex', request, options);
}
