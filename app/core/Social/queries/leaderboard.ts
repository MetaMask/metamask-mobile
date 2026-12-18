import { partialMatchKey, queryOptions } from '@tanstack/react-query';
import { isTraderDataUnavailable } from '../errors';
import { getSocialScope } from '../session/lifecycle';
import type { FetchLeaderboardOptions } from '../types';
import { readQueryOptions } from './queryOptions';
import { readQueryKey } from './queryKeys';

export const leaderboardOptions = (
  params: FetchLeaderboardOptions = {},
  scope = getSocialScope(),
  { keepPreviousRanking = false } = {},
) =>
  queryOptions({
    ...readQueryOptions('fetchLeaderboard', scope, params),
    // A mounted observer can retain previous data even after removeQueries.
    placeholderData: (previous, previousQuery) =>
      keepPreviousRanking &&
      scope.ready &&
      previousQuery &&
      partialMatchKey(
        previousQuery.queryKey,
        readQueryKey('fetchLeaderboard', scope),
      ) &&
      !isTraderDataUnavailable(previousQuery.state.error)
        ? previous
        : undefined,
  });
