import type { FetchLeaderboardOptions } from '../client/types';
import { getSocialScope } from '../session';
import { socialApiClient } from '../client/instance';
import { assertCurrent } from './assertCurrent';
import { cachePolicy } from './cachePolicy';
import { socialRead } from './requestPolicy';

export const leaderboardOptions = (
  params: FetchLeaderboardOptions = {},
  scope = getSocialScope(),
) => ({
  queryKey: [...scope, 'leaderboard', params] as const,
  ...cachePolicy.leaderboard,
  ...socialRead(async (options) => {
    assertCurrent(scope);
    return socialApiClient.fetchLeaderboard(params, options);
  }),
});
