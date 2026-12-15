import type { UseQueryResult } from '@tanstack/react-query';
import { useCollectiblesApiQuery } from './useCollectiblesApiQuery';
import type {
  CollectiblesApiRequest,
  CollectiblesApiResult,
  CollectiblesQueryOptions,
} from './collectiblesApiQuery.types';

/** Read `getCardStats` unchanged. Callers choose API filters and presentation. */
export function useCollectiblesCardStats(
  request: CollectiblesApiRequest<'getCardStats'>,
  options: CollectiblesQueryOptions & { refetchInterval?: number | false } = {},
): UseQueryResult<CollectiblesApiResult<'getCardStats'>> {
  return useCollectiblesApiQuery('getCardStats', request, options);
}
