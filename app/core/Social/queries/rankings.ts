import { scopeKey, getSocialScope } from '../session/lifecycle';
import { readQueryOptions } from './queryOptions';

export const markerPrefix = (scope = getSocialScope()) =>
  [...scopeKey(scope), 'markers'] as const;

export const supportedNetworksOptions = (scope = getSocialScope()) =>
  readQueryOptions('fetchSupportedNetworks', scope);

export const quoteTokensOptions = (scope = getSocialScope()) =>
  readQueryOptions('fetchQuoteTokens', scope);
