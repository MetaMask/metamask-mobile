import type {
  GifItem,
  GifPageResponse,
  QuoteTokensResponse,
  SupportedNetworksResponse,
} from '../client/types';

export const createSupportedNetworksResponse = (
  overrides: Partial<SupportedNetworksResponse> = {},
): SupportedNetworksResponse => ({
  fullSupport: ['eip155:8453', 'eip155:999'],
  partialSupport: [],
  ...overrides,
});

export const createQuoteTokensResponse = (
  overrides: Partial<QuoteTokensResponse> = {},
): QuoteTokensResponse => ({
  natives: ['eip155:8453/slip44:60'],
  stablecoins: [`eip155:8453/erc20:0x${'de'.repeat(20)}`],
  ...overrides,
});

export const createGifItem = (overrides: Partial<GifItem> = {}): GifItem => ({
  id: 'paper-fold-1',
  slug: 'folding-otter',
  title: 'Folding otter',
  file: {
    sm: {
      gif: {
        // The composer only recognizes GIFs on this provider host.
        url: 'https://static.klipy.com/fixtures/folding-otter.gif',
        width: 160,
        height: 120,
        size: 2048,
      },
    },
  },
  ...overrides,
});

export const createGifPageResponse = (
  overrides: Partial<GifPageResponse> = {},
): GifPageResponse => ({
  result: true,
  data: {
    data: [createGifItem()],
    current_page: 1,
    per_page: 10,
    has_next: false,
  },
  ...overrides,
});
