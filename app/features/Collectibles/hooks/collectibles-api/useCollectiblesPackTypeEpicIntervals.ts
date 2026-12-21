import type { UseQueryResult } from '@tanstack/react-query';
import { useCollectiblesApiQuery } from './useCollectiblesApiQuery';
import type {
  CollectiblesApiRequest,
  CollectiblesApiResult,
  CollectiblesQueryOptions,
} from './collectiblesApiQuery.types';

/** Read Epic intervals unchanged; the API owns ordering, counts and the default limit. */
export function useCollectiblesPackTypeEpicIntervals(
  request: CollectiblesApiRequest<'getPackTypeEpicIntervals'>,
  options: CollectiblesQueryOptions & { refetchInterval?: number | false } = {},
): UseQueryResult<CollectiblesApiResult<'getPackTypeEpicIntervals'>> {
  return useCollectiblesApiQuery('getPackTypeEpicIntervals', request, options);
}
