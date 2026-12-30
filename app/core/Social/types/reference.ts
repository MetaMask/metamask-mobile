import type { CaipChainId } from '@metamask/utils';

export interface QuoteTokensResponse {
  natives: string[];
  stablecoins: string[];
}

export interface SupportedNetworksResponse {
  fullSupport: CaipChainId[];
  partialSupport: CaipChainId[];
}
