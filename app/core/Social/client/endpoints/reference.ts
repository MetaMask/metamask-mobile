import type { QuoteTokensResponse, SupportedNetworksResponse } from '../types';
import type { Endpoint, SocialRequest } from './request';

export interface ReferenceEndpoints {
  fetchQuoteTokens: Endpoint<QuoteTokensResponse>;
  fetchSupportedNetworks: Endpoint<SupportedNetworksResponse>;
}

export const referenceEndpoints = (
  request: SocialRequest,
): ReferenceEndpoints => ({
  async fetchQuoteTokens(options) {
    return request('fetchQuoteTokens', '/api/v1/tokens/quote-tokens', options);
  },

  async fetchSupportedNetworks(options) {
    return request(
      'fetchSupportedNetworks',
      '/api/v1/supportedNetworks',
      options,
    );
  },
});
