import { SocialApiError, SocialHttpError } from '../client/SocialApiError';
import { queryOptions } from '@tanstack/react-query';
import type { FetchLeaderboardOptions } from '../client/types';
import { getSocialScope } from '../session';
import { socialApiClient } from '../client/instance';
import { assertCurrent } from './assertCurrent';
import { cachePolicy } from './cachePolicy';
import { socialRead } from './requestPolicy';

export const markerPrefix = (scope = getSocialScope()) =>
  [...scope, 'markers'] as const;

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

export const supportedNetworksOptions = (scope = getSocialScope()) =>
  queryOptions({
    queryKey: [...scope, 'supportedNetworks'] as const,
    ...cachePolicy.supportedNetworks,
    ...socialRead(async (options) => {
      assertCurrent(scope);
      return socialApiClient.fetchSupportedNetworks(options);
    }),
  });

export const quoteTokensOptions = (scope = getSocialScope()) =>
  queryOptions({
    queryKey: [...scope, 'quoteTokens'] as const,
    ...cachePolicy.quoteTokens,
    ...socialRead(async (options) => {
      assertCurrent(scope);
      return socialApiClient.fetchQuoteTokens(options);
    }),
  });

export const isFeedUnavailable = (error: unknown): boolean =>
  (error instanceof SocialHttpError &&
    [401, 403, 404, 410].includes(error.httpStatus)) ||
  (error instanceof SocialApiError && error.kind === 'auth');
