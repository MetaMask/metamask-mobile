import type { UseQueryResult } from '@tanstack/react-query';
import { useCollectiblesApiQuery } from './useCollectiblesApiQuery';
import type {
  CollectiblesApiRequest,
  CollectiblesApiResult,
  CollectiblesQueryOptions,
} from './collectiblesApiQuery.types';

/** Read activity for the requested window and the pack type's current Epic streak. */
export function useCollectiblesPackTypeStats(
  request: CollectiblesApiRequest<'getPackTypeStats'>,
  options: CollectiblesQueryOptions & { refetchInterval?: number | false } = {},
): UseQueryResult<CollectiblesApiResult<'getPackTypeStats'>> {
  return useCollectiblesApiQuery('getPackTypeStats', request, options);
}
