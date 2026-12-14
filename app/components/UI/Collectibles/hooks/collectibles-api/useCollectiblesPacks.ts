import type { UseQueryResult } from '@tanstack/react-query';
import { useCollectiblesApiQuery } from './useCollectiblesApiQuery';
import type {
  CollectiblesApiRequest,
  CollectiblesApiResult,
  CollectiblesQueryOptions,
} from './collectiblesApiQuery.types';

/** Read `GET /packs` unchanged. Keep this hook generic; screens choose filters and ordering. */
export function useCollectiblesPacks(
  request: CollectiblesApiRequest<'getPacks'>,
  options: CollectiblesQueryOptions & { refetchInterval?: number | false } = {},
): UseQueryResult<CollectiblesApiResult<'getPacks'>> {
  return useCollectiblesApiQuery('getPacks', request, options);
}
