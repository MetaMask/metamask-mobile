import type { UseQueryOptions } from '@tanstack/react-query';
import { isTraderDataUnavailable } from '../client/SocialApiError';
import type {
  FetchLeaderboardOptions,
  LeaderboardResponse,
} from '../client/types';
import { socialScopeKey, getSocialScope } from '../session';
import { socialApiClient } from '../client/instance';
import { assertCurrent } from './assertCurrent';
import { cachePolicy } from './cachePolicy';
import { socialRead } from './requestPolicy';

export const leaderboardOptions = (
  params: FetchLeaderboardOptions = {},
  scope = getSocialScope(),
  { keepPreviousRanking = false } = {},
) =>
  ({
    queryKey: [...socialScopeKey(scope), 'leaderboard', params] as const,
    // A mounted observer can retain previous data even after removeQueries.
    placeholderData: (previous, previousQuery) =>
      keepPreviousRanking &&
      scope.ready &&
      socialScopeKey(scope).every(
        (part, index) => previousQuery?.queryKey[index] === part,
      ) &&
      !isTraderDataUnavailable(previousQuery?.state.error)
        ? previous
        : undefined,
    ...cachePolicy.leaderboard,
    ...socialRead(async (options) => {
      assertCurrent(scope);
      return socialApiClient.fetchLeaderboard(params, options);
    }),
  }) satisfies UseQueryOptions<LeaderboardResponse>;
