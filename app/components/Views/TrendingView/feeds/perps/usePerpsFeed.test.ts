/**
 * usePerpsFeed — unit tests
 *
 * Focuses on the sorting/ordering logic that lives inside the useMemo:
 * 1. No-query path: items sorted by the variant's comparator.
 * 2. Query path: Fuse.js relevance order is preserved.
 * 3. defaultSortOptionId matches PERPS_VARIANT_SORT_OPTION for each variant.
 */

import { renderHook } from '@testing-library/react-hooks';
import type { PerpsMarketData } from '@metamask/perps-controller';
import {
  filterAndSortByPriceChangeDirection,
  usePerpsFeed,
  PERPS_VARIANT_SORT_OPTION,
} from './usePerpsFeed';

// ---------------------------------------------------------------------------
// Core dependency mocks
// ---------------------------------------------------------------------------

jest.mock('react-redux', () => ({
  useSelector: jest.fn(() => []),
}));

const mockMarkets: PerpsMarketData[] = [];
const mockRefetch = jest.fn();

jest.mock('../../../../UI/Perps/hooks', () => ({
  usePerpsMarkets: jest.fn(() => ({
    markets: mockMarkets,
    isLoading: false,
    error: null,
    refresh: mockRefetch,
    isRefreshing: false,
  })),
}));

jest.mock('../../../../UI/Perps/providers/PerpsConnectionProvider', () => ({
  PerpsConnectionContext: { _currentValue: null },
}));

jest.mock('../../../../UI/Perps/selectors/perpsController', () => ({
  selectPerpsWatchlistMarkets: jest.fn(),
}));

const mockUseHomepageSparklines = jest.fn();

jest.mock(
  '../../../Homepage/Sections/Perpetuals/hooks/useHomepageSparklines',
  () => ({
    useHomepageSparklines: (markets: PerpsMarketData[]) => {
      mockUseHomepageSparklines(markets);
      return { sparklines: {} };
    },
  }),
);

jest.mock('../../hooks/useFeedRefresh', () => ({
  useFeedRefresh: jest.fn(),
}));

// ---------------------------------------------------------------------------
// fuseSearch mock — controllable so we can verify order is preserved
// ---------------------------------------------------------------------------

const mockFuseSearch = jest.fn();
jest.mock('../search-utils', () => ({
  fuseSearch: (...args: unknown[]) => mockFuseSearch(...args),
  PERPS_FUSE_OPTIONS: {},
}));

jest.mock('@metamask/perps-controller', () => ({
  ...jest.requireActual('@metamask/perps-controller'),
  filterMarketsByQuery: jest.fn((items: unknown[]) => items),
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

import { usePerpsMarkets } from '../../../../UI/Perps/hooks';
import { TILE_CAROUSEL_DEFAULT_MAX_TILES } from '../../components/TileCarousel';

const makeMarket = (
  symbol: string,
  change24hPercent: string,
  volumeNumber: number,
  overrides: Partial<PerpsMarketData> = {},
): PerpsMarketData =>
  ({
    symbol,
    name: symbol,
    change24hPercent,
    volumeNumber,
    marketType: 'stock',
    isHip3: false,
    ...overrides,
  }) as unknown as PerpsMarketData;

const renderFeed = (options: Parameters<typeof usePerpsFeed>[0] = {}) =>
  renderHook(() => usePerpsFeed(options));

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('usePerpsFeed', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // Default: fuseSearch returns items as-is
    mockFuseSearch.mockImplementation((items: unknown[]) => items);
  });

  it.each([true, false])(
    'limits sparkline markets to visible tiles when withTileExtras is %s',
    (withTileExtras) => {
      const markets = Array.from(
        { length: TILE_CAROUSEL_DEFAULT_MAX_TILES + 1 },
        (_, index) => ({
          ...makeMarket(`MARKET${index}`, String(index), 100),
          trend:
            index === 0
              ? undefined
              : ([
                  [1, '100'],
                  [2, '101'],
                ] as PerpsMarketData['trend']),
        }),
      );
      // Keep a market without trends visible so the hook can provide its fallback.
      markets[0].change24hPercent = '100';
      (usePerpsMarkets as jest.Mock).mockReturnValue({
        markets,
        isLoading: false,
        refresh: mockRefetch,
        isRefreshing: false,
      });

      const { result } = renderFeed({ withTileExtras });

      expect(mockUseHomepageSparklines).toHaveBeenLastCalledWith(
        withTileExtras ? [markets[0], ...markets.slice(2).reverse()] : [],
      );
      expect(result.current.data).toHaveLength(markets.length);
    },
  );

  describe('no-query path', () => {
    it('sorts all/rwa variants by 24h price change descending', () => {
      const markets = [
        makeMarket('LOW', '1', 100),
        makeMarket('HIGH', '5', 50),
        makeMarket('MID', '3', 75),
      ];
      (usePerpsMarkets as jest.Mock).mockReturnValue({
        markets,
        isLoading: false,
        refresh: mockRefetch,
        isRefreshing: false,
      });

      for (const variant of ['all', 'rwa'] as const) {
        const { result } = renderFeed({ variant });
        const symbols = result.current.data.map((d) => d.market.symbol);
        expect(symbols).toEqual(['HIGH', 'MID', 'LOW']);
      }
    });

    it('sorts markets with an unknown 24h change last instead of as 0%', () => {
      const markets = [
        makeMarket('UNKNOWN', '', 100),
        makeMarket('LOSER', '-2', 50),
        makeMarket('GAINER', '3', 75),
      ];
      (usePerpsMarkets as jest.Mock).mockReturnValue({
        markets,
        isLoading: false,
        refresh: mockRefetch,
        isRefreshing: false,
      });

      const { result } = renderFeed();

      expect(result.current.data.map((d) => d.market.symbol)).toEqual([
        'GAINER',
        'LOSER',
        'UNKNOWN',
      ]);
    });

    it('sorts the crypto variant by 24h price change descending', () => {
      const markets = [
        makeMarket('LOW', '1', 100, { marketType: 'crypto' }),
        makeMarket('HIGH', '5', 50, { marketType: 'crypto' }),
        makeMarket('MID', '3', 75, { marketType: 'crypto' }),
      ];
      (usePerpsMarkets as jest.Mock).mockReturnValue({
        markets,
        isLoading: false,
        refresh: mockRefetch,
        isRefreshing: false,
      });

      const { result } = renderFeed({ variant: 'crypto' });

      expect(result.current.data.map((d) => d.market.symbol)).toEqual([
        'HIGH',
        'MID',
        'LOW',
      ]);
    });

    it('excludes non-crypto Lighter markets (isHip3 unset) from the crypto variant', () => {
      const markets = [
        makeMarket('BTC', '1', 100, {
          marketType: 'crypto',
          isHip3: undefined,
        }),
        makeMarket('XAU', '9', 100, {
          marketType: 'commodity',
          isHip3: undefined,
        }),
        makeMarket('NVDA', '8', 100, {
          marketType: 'stock',
          isHip3: undefined,
        }),
      ];
      (usePerpsMarkets as jest.Mock).mockReturnValue({
        markets,
        isLoading: false,
        refresh: mockRefetch,
        isRefreshing: false,
      });

      const { result } = renderFeed({ variant: 'crypto' });

      expect(result.current.data.map((d) => d.market.symbol)).toEqual(['BTC']);
    });
  });

  describe('price-change mover filtering', () => {
    it('filters gainers to positive price changes sorted descending', () => {
      const markets = [
        makeMarket('LOSER', '-3', 100),
        makeMarket('HIGH_GAINER', '5', 50),
        makeMarket('LOW_GAINER', '1', 75),
      ];

      expect(
        filterAndSortByPriceChangeDirection(markets, 'gainers').map(
          (market) => market.symbol,
        ),
      ).toEqual(['HIGH_GAINER', 'LOW_GAINER']);
    });

    it('filters losers to negative price changes sorted ascending', () => {
      const markets = [
        makeMarket('GAINER', '3', 100),
        makeMarket('SMALL_LOSER', '-1', 50),
        makeMarket('BIG_LOSER', '-7', 75),
      ];

      expect(
        filterAndSortByPriceChangeDirection(markets, 'losers').map(
          (market) => market.symbol,
        ),
      ).toEqual(['BIG_LOSER', 'SMALL_LOSER']);
    });
  });

  describe('query path', () => {
    it('preserves Fuse.js relevance order for every variant', () => {
      // Each variant only keeps markets of its own kind, so give the fixtures
      // a marketType that survives that variant's filter.
      const marketTypeByVariant = {
        all: 'stock',
        crypto: 'crypto',
        rwa: 'stock',
      } as const;

      for (const variant of ['all', 'crypto', 'rwa'] as const) {
        const marketType = marketTypeByVariant[variant];
        const markets = [
          makeMarket('BTC', '1', 100, { marketType }),
          makeMarket('ETH', '5', 50, { marketType }),
          makeMarket('SOL', '3', 75, { marketType }),
        ];
        (usePerpsMarkets as jest.Mock).mockReturnValue({
          markets,
          isLoading: false,
          refresh: mockRefetch,
          isRefreshing: false,
        });

        // Fuse returns a specific relevance order (SOL first, then ETH, then BTC)
        const fuseRelevanceOrder = [
          makeMarket('SOL', '3', 75, { marketType }),
          makeMarket('ETH', '5', 50, { marketType }),
          makeMarket('BTC', '1', 100, { marketType }),
        ];
        mockFuseSearch.mockReturnValue(fuseRelevanceOrder);

        const { result } = renderFeed({ variant, query: 'S' });
        // The variant filter must keep every market, otherwise Fuse would be
        // searching an empty subset and this test would prove nothing.
        expect(mockFuseSearch.mock.calls.at(-1)?.[0]).toHaveLength(3);
        const symbols = result.current.data.map((d) => d.market.symbol);
        // Must match fuse order, NOT sorted by price change (which would be ETH→SOL→BTC)
        expect(symbols).toEqual(['SOL', 'ETH', 'BTC']);
      }
    });
  });

  describe('defaultSortOptionId', () => {
    it.each([
      ['all', 'priceChange'],
      ['crypto', 'priceChange'],
      ['rwa', 'priceChange'],
    ] as const)(
      'returns "%s" for variant "%s"',
      (variant, expectedSortOptionId) => {
        (usePerpsMarkets as jest.Mock).mockReturnValue({
          markets: [],
          isLoading: false,
          refresh: mockRefetch,
          isRefreshing: false,
        });

        const { result } = renderFeed({ variant });
        expect(result.current.defaultSortOptionId).toBe(expectedSortOptionId);
        // Also verify it matches the canonical map
        expect(result.current.defaultSortOptionId).toBe(
          PERPS_VARIANT_SORT_OPTION[variant],
        );
      },
    );
  });

  it('passes skipInitialFetch through to usePerpsMarkets', () => {
    renderFeed({ skipInitialFetch: true });

    expect(usePerpsMarkets).toHaveBeenCalledWith({ skipInitialFetch: true });
  });

  it('exposes market errors to feed consumers', () => {
    (usePerpsMarkets as jest.Mock).mockReturnValue({
      markets: [],
      isLoading: false,
      error: 'Market stream unavailable',
      refresh: mockRefetch,
      isRefreshing: false,
    });

    const { result } = renderFeed({ query: 'ETH' });

    expect(result.current.data).toEqual([]);
    expect(result.current.error).toBe('Market stream unavailable');
  });
});
