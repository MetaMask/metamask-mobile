import type { UseQueryResult } from '@tanstack/react-query';
import { useCollectiblesApiQuery } from './useCollectiblesApiQuery';
import type {
  CollectiblesApiRequest,
  CollectiblesApiResult,
  CollectiblesQueryOptions,
} from './collectiblesApiQuery.types';

/**
 * Read Epic intervals and the closing pack and card embedded in each completed interval.
 */
export function useCollectiblesPackTypeEpicIntervals(
  request: CollectiblesApiRequest<'getPackTypeEpicIntervals'>,
  options: CollectiblesQueryOptions & { refetchInterval?: number | false } = {},
): UseQueryResult<CollectiblesApiResult<'getPackTypeEpicIntervals'>> {
  return useCollectiblesApiQuery('getPackTypeEpicIntervals', request, options);
}
