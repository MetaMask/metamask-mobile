import type { UseQueryResult } from '@tanstack/react-query';
import { useCollectiblesApiQuery } from './useCollectiblesApiQuery';
import type {
  CollectiblesApiRequest,
  CollectiblesApiResult,
  CollectiblesQueryOptions,
} from './collectiblesApiQuery.types';

/** Read `getPacks` unchanged. Callers choose API filters and presentation. */
export function useCollectiblesPacks(
  request: CollectiblesApiRequest<'getPacks'>,
  options: CollectiblesQueryOptions & { refetchInterval?: number | false } = {},
): UseQueryResult<CollectiblesApiResult<'getPacks'>> {
  return useCollectiblesApiQuery('getPacks', request, options);
}
