import type { UseQueryResult } from '@tanstack/react-query';
import { useCollectiblesApiQuery } from './useCollectiblesApiQuery';
import type {
  CollectiblesApiRequest,
  CollectiblesApiResult,
  CollectiblesQueryOptions,
} from './collectiblesApiQuery.types';

/** Read `getPack` unchanged. Callers choose API filters and presentation. */
export function useCollectiblesPack(
  request: CollectiblesApiRequest<'getPack'>,
  options: CollectiblesQueryOptions & { refetchInterval?: number | false } = {},
): UseQueryResult<CollectiblesApiResult<'getPack'>> {
  return useCollectiblesApiQuery('getPack', request, options);
}
