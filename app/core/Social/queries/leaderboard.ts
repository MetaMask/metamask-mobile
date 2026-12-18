import { partialMatchKey, queryOptions } from '@tanstack/react-query';
import { isTraderDataUnavailable } from '../errors';
import { getSocialScope } from '../session';
import type { FetchLeaderboardOptions } from '../types';
import { socialQuery, socialQueryKey } from './socialQuery';

export const leaderboardOptions = (
  params: FetchLeaderboardOptions = {},
  scope = getSocialScope(),
  { keepPreviousRanking = false } = {},
) =>
  queryOptions({
    ...socialQuery('fetchLeaderboard', scope, params),
    // A mounted observer can retain previous data even after removeQueries.
    placeholderData: (previous, previousQuery) =>
      keepPreviousRanking &&
      scope.ready &&
      previousQuery &&
      partialMatchKey(
        previousQuery.queryKey,
        socialQueryKey('fetchLeaderboard', scope),
      ) &&
      !isTraderDataUnavailable(previousQuery.state.error)
        ? previous
        : undefined,
  });
