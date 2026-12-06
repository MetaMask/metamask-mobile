import type { UseQueryResult } from '@tanstack/react-query';
import { useCollectiblesApiQuery } from './useCollectiblesApiQuery';
import type {
  CollectiblesApiRequest,
  CollectiblesApiResult,
  CollectiblesQueryOptions,
} from './collectiblesApiQuery.types';

/** Read `getPackTypeStats` unchanged. Callers choose API filters and presentation. */
export function useCollectiblesPackTypeStats(
  request: CollectiblesApiRequest<'getPackTypeStats'>,
  options: CollectiblesQueryOptions & { refetchInterval?: number | false } = {},
): UseQueryResult<CollectiblesApiResult<'getPackTypeStats'>> {
  return useCollectiblesApiQuery('getPackTypeStats', request, options);
}
