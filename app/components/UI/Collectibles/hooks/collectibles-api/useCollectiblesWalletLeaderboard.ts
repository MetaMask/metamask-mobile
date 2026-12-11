import type { UseQueryResult } from '@tanstack/react-query';
import { useCollectiblesApiQuery } from './useCollectiblesApiQuery';
import type {
  CollectiblesApiRequest,
  CollectiblesApiResult,
  CollectiblesQueryOptions,
} from './collectiblesApiQuery.types';

/** Read `getWalletLeaderboard` unchanged. Callers choose API filters and presentation. */
export function useCollectiblesWalletLeaderboard(
  request: CollectiblesApiRequest<'getWalletLeaderboard'>,
  options: CollectiblesQueryOptions & { refetchInterval?: number | false } = {},
): UseQueryResult<CollectiblesApiResult<'getWalletLeaderboard'>> {
  return useCollectiblesApiQuery('getWalletLeaderboard', request, options);
}
