import type { UseQueryResult } from '@tanstack/react-query';
import { useCollectiblesApiQuery } from './useCollectiblesApiQuery';
import type {
  CollectiblesApiRequest,
  CollectiblesApiResult,
  CollectiblesQueryOptions,
} from './collectiblesApiQuery.types';

/** Read `getWalletStats` unchanged. Callers choose API filters and presentation. */
export function useCollectiblesWalletStats(
  request: CollectiblesApiRequest<'getWalletStats'>,
  options: CollectiblesQueryOptions & { refetchInterval?: number | false } = {},
): UseQueryResult<CollectiblesApiResult<'getWalletStats'>> {
  return useCollectiblesApiQuery('getWalletStats', request, options);
}
