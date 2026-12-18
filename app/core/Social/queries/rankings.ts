import { queryOptions } from '@tanstack/react-query';
import { getSocialScope } from '../session';
import { socialApiClient } from '../client/instance';
import { assertCurrent } from './assertCurrent';
import { cachePolicy } from './cachePolicy';
import { socialRead } from './requestPolicy';

export const markerPrefix = (scope = getSocialScope()) =>
  [...scope, 'markers'] as const;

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
