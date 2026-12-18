import { queryOptions } from '@tanstack/react-query';
import { socialScopeKey, getSocialScope } from '../session';
import { socialApiClient } from '../client/instance';
import { assertCurrent } from './assertCurrent';
import { cachePolicy } from './cachePolicy';
import { socialRead } from './requestPolicy';

export const markerPrefix = (scope = getSocialScope()) =>
  [...socialScopeKey(scope), 'markers'] as const;

export const supportedNetworksOptions = (scope = getSocialScope()) =>
  queryOptions({
    queryKey: [...socialScopeKey(scope), 'supportedNetworks'] as const,
    ...cachePolicy.supportedNetworks,
    ...socialRead(async (options) => {
      assertCurrent(scope);
      return socialApiClient.fetchSupportedNetworks(options);
    }),
  });

export const quoteTokensOptions = (scope = getSocialScope()) =>
  queryOptions({
    queryKey: [...socialScopeKey(scope), 'quoteTokens'] as const,
    ...cachePolicy.quoteTokens,
    ...socialRead(async (options) => {
      assertCurrent(scope);
      return socialApiClient.fetchQuoteTokens(options);
    }),
  });
