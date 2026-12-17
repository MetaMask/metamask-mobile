import { act, renderHook } from '@testing-library/react-hooks';
import { useSelector } from 'react-redux';
import { usePerpsMarketListView } from './usePerpsMarketListView';
import {
  selectAvailableProviderIds,
  selectPerpsMarketListPreferences,
} from '../selectors/marketListPreferences';

import { usePerpsMarkets } from './usePerpsMarkets';
import { usePerpsSearch } from './usePerpsSearch';
import { usePerpsSorting } from './usePerpsSorting';
import {
  PERPS_CONSTANTS,
  sortMarkets,
  type PerpsMarketData,
  type MarketTypeFilter,
  type SortField,
  type SortDirection,
  type PerpsProviderType,
} from '@metamask/perps-controller';
import Engine from '../../../../core/Engine';
import { setPerpsMarketListPreferences } from '../../../../actions/settings';
import {
  selectPerpsWatchlistMarkets,
  selectPerpsRecentlyViewedMarkets,
  selectPerpsMarketFilterPreferences,
  selectPerpsDefaultProvider,
  selectPerpsControllerState,
} from '../selectors/perpsController';

// Mock sortMarkets utility
jest.mock('@metamask/perps-controller', () => ({
  ...jest.requireActual('@metamask/perps-controller'),
  sortMarkets: jest.fn(({ markets }) => markets),
}));

const mockSortMarkets = sortMarkets as jest.MockedFunction<typeof sortMarkets>;

// Mock dependencies
jest.mock('./usePerpsMarkets');
jest.mock('./usePerpsSearch');
jest.mock('./usePerpsSorting');

const mockDispatch = jest.fn();
jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(),
  useDispatch: () => mockDispatch,
}));
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: jest.fn(),
}));
jest.mock('../../../../core/Engine', () => ({
  context: {
    PerpsController: {
      saveMarketFilterPreferences: jest.fn(),
    },
  },
}));

const mockUsePerpsMarkets = usePerpsMarkets as jest.MockedFunction<
  typeof usePerpsMarkets
>;
const mockUsePerpsSearch = usePerpsSearch as jest.MockedFunction<
  typeof usePerpsSearch
>;
const mockUsePerpsSorting = usePerpsSorting as jest.MockedFunction<
  typeof usePerpsSorting
>;
const mockUseSelector = useSelector as jest.MockedFunction<typeof useSelector>;
// TAT-4407: default venue-filter selector results (all-availablevenues, single
// venue) — most tests here are single-provider Hyperliquid fixtures.
const DEFAULT_VENUE_FILTER: PerpsProviderType[] = ['hyperliquid'];

/**
 * Configures the useSelector mock by selector identity (not call order), so
 * adding/reordering selectors in the hook doesn't break unrelated tests.
 */
const mockSelectorState = (overrides: {
  watchlist?: string[];
  recentlyViewed?: string[];
  sortPreference?: { optionId: string; direction: string };
  marketListPreference?: {
    marketTypeFilter: MarketTypeFilter;
    showFavoritesOnly: boolean;
  };
  availableProviderIds?: PerpsProviderType[];
}) => {
  const {
    watchlist = [],
    recentlyViewed = [],
    sortPreference = { optionId: 'volume', direction: 'desc' },
    marketListPreference = {
      marketTypeFilter: 'all' as MarketTypeFilter,
      showFavoritesOnly: false,
    },
    availableProviderIds = DEFAULT_VENUE_FILTER,
  } = overrides;

  mockUseSelector.mockImplementation((selector) => {
    if (selector === selectPerpsWatchlistMarkets) return watchlist;
    if (selector === selectPerpsRecentlyViewedMarkets) return recentlyViewed;
    if (selector === selectPerpsMarketFilterPreferences) {
      return sortPreference;
    }
    if (selector === selectPerpsMarketListPreferences) {
      return marketListPreference;
    }
    if (selector === selectAvailableProviderIds) {
      return availableProviderIds;
    }
    if (selector === selectPerpsDefaultProvider) {
      return 'hyperliquid';
    }
    if (selector === selectPerpsControllerState) {
      return {
        isTestnet: false,
        activeProvider: 'hyperliquid',
        watchlistMarkets: { mainnet: watchlist, testnet: [] },
      };
    }
    return undefined;
  });
};

// Test data
const createMockMarket = (symbol: string, volume: string): PerpsMarketData => ({
  symbol,
  name: `${symbol} Token`,
  maxLeverage: '20x',
  price: '$1,000.00',
  change24h: '+2.5%',
  change24hPercent: '2.5',
  volume,
  openInterest: '$500M',
  isHip3: false, // Default to crypto (non-HIP3)
  isNewMarket: false,
});

const mockMarketsWithValidVolume: PerpsMarketData[] = [
  createMockMarket('BTC', '$1.2B'),
  createMockMarket('ETH', '$900M'),
  createMockMarket('SOL', '$500M'),
];

const mockMarketsWithInvalidVolume: PerpsMarketData[] = [
  createMockMarket('ZERO1', PERPS_CONSTANTS.ZeroAmountDisplay),
  createMockMarket('ZERO2', PERPS_CONSTANTS.ZeroAmountDetailedDisplay),
  createMockMarket('FALLBACK1', PERPS_CONSTANTS.FallbackPriceDisplay),
  createMockMarket('FALLBACK2', PERPS_CONSTANTS.FallbackDataDisplay),
];

const mockAllMarkets = [
  ...mockMarketsWithValidVolume,
  ...mockMarketsWithInvalidVolume,
];

const NOW = 1_700_000_000_000; // fixed epoch ms for deterministic listedAt math
const DAYS_AGO = (days: number) => NOW - days * 24 * 60 * 60 * 1000;

describe('usePerpsMarketListView', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Date, 'now').mockReturnValue(NOW);

    // Reset sortMarkets mock to pass through by default
    mockSortMarkets.mockImplementation(({ markets }) => markets);

    // Default mock implementations
    // Mock usePerpsMarkets to filter markets based on showZeroVolume parameter
    mockUsePerpsMarkets.mockImplementation(
      (options?: {
        showZeroVolume?: boolean;
        showZeroOpenInterest?: boolean;
      }) => {
        const shouldFilter = !options?.showZeroVolume; // Default is false (filter out zero volume)
        const filteredMarkets = shouldFilter
          ? mockMarketsWithValidVolume
          : mockAllMarkets;

        return {
          markets: filteredMarkets as unknown as ReturnType<
            typeof usePerpsMarkets
          >['markets'],
          isLoading: false,
          isRefreshing: false,
          error: null,
          refresh: jest.fn(),
        };
      },
    );

    mockUsePerpsSearch.mockReturnValue({
      searchQuery: '',
      setSearchQuery: jest.fn(),
      filteredMarkets: mockMarketsWithValidVolume, // Already filtered by volume
      clearSearch: jest.fn(),
    });

    mockUsePerpsSorting.mockReturnValue({
      selectedOptionId: 'volume',
      sortBy: 'volume' as SortField,
      direction: 'desc' as SortDirection,
      handleOptionChange: jest.fn(),
      sortMarketsList: jest.fn((markets) => markets), // Pass through by default
    });

    // Mock Redux selectors by identity so call order doesn't matter
    mockSelectorState({ watchlist: ['BTC', 'ETH'] });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('Initial State', () => {
    it('returns correct initial state with default parameters', () => {
      const { result } = renderHook(() => usePerpsMarketListView());

      expect(result.current.markets).toEqual(mockMarketsWithValidVolume);
      expect(result.current.isLoading).toBe(false);
      expect(result.current.error).toBeNull();
      expect(result.current.searchState).toBeDefined();
      expect(result.current.sortState).toBeDefined();
      expect(result.current.favoritesState).toBeDefined();
    });

    it('passes markets to usePerpsSearch', () => {
      renderHook(() => usePerpsMarketListView());

      expect(mockUsePerpsSearch).toHaveBeenCalledWith({
        markets: expect.any(Array),
      });
    });

    it('respects showWatchlistOnly parameter', () => {
      const { result } = renderHook(() =>
        usePerpsMarketListView({ showWatchlistOnly: true }),
      );

      expect(result.current.favoritesState.showFavoritesOnly).toBe(true);
    });

    it('passes enablePolling to usePerpsMarkets', () => {
      renderHook(() => usePerpsMarketListView({ enablePolling: true }));

      expect(mockUsePerpsMarkets).toHaveBeenCalledWith({
        enablePolling: true,
        showZeroVolume: false,
        showZeroOpenInterest: false,
        selectedProviderIds: DEFAULT_VENUE_FILTER,
      });
    });
  });

  describe('Volume Filtering', () => {
    it('passes showZeroVolume=false to usePerpsMarkets by default', () => {
      renderHook(() => usePerpsMarketListView());

      // Default behavior: hide zero volume markets
      expect(mockUsePerpsMarkets).toHaveBeenCalledWith(
        expect.objectContaining({
          showZeroVolume: false,
          showZeroOpenInterest: false,
        }),
      );
    });

    it('passes showZeroVolume=true when showZeroVolume=true', () => {
      renderHook(() => usePerpsMarketListView({ showZeroVolume: true }));

      // When showZeroVolume is true, show them
      expect(mockUsePerpsMarkets).toHaveBeenCalledWith(
        expect.objectContaining({
          showZeroVolume: true,
          showZeroOpenInterest: true,
        }),
      );
    });

    it('passes showZeroOpenInterest independently when provided', () => {
      renderHook(() =>
        usePerpsMarketListView({
          showZeroVolume: false,
          showZeroOpenInterest: true,
        }),
      );

      expect(mockUsePerpsMarkets).toHaveBeenCalledWith(
        expect.objectContaining({
          showZeroVolume: false,
          showZeroOpenInterest: true,
        }),
      );
    });

    it('filters out markets with zero volume displays', () => {
      renderHook(() => usePerpsMarketListView());

      // Should only pass markets with valid volume to usePerpsSearch
      // (usePerpsMarkets mock filters them based on showZeroVolume parameter)
      expect(mockUsePerpsSearch).toHaveBeenCalledWith(
        expect.objectContaining({
          markets: expect.not.arrayContaining([
            expect.objectContaining({
              volume: PERPS_CONSTANTS.ZeroAmountDisplay,
            }),
          ]),
        }),
      );
    });

    it('filters out markets with fallback displays', () => {
      renderHook(() => usePerpsMarketListView());

      // Should only pass markets with valid volume to usePerpsSearch
      expect(mockUsePerpsSearch).toHaveBeenCalledWith(
        expect.objectContaining({
          markets: expect.not.arrayContaining([
            expect.objectContaining({
              volume: PERPS_CONSTANTS.FallbackPriceDisplay,
            }),
          ]),
        }),
      );
    });

    it('keeps markets with valid volume', () => {
      renderHook(() => usePerpsMarketListView());

      // Check that valid markets are passed through
      const marketsPassedToSearch = (mockUsePerpsSearch as jest.Mock).mock
        .calls[0][0].markets;
      expect(marketsPassedToSearch).toHaveLength(
        mockMarketsWithValidVolume.length,
      );
      expect(marketsPassedToSearch).toEqual(
        expect.arrayContaining(mockMarketsWithValidVolume),
      );
    });

    it('handles empty markets array', () => {
      mockUsePerpsMarkets.mockReturnValue({
        markets: [] as unknown as ReturnType<typeof usePerpsMarkets>['markets'],
        isLoading: false,
        isRefreshing: false,
        error: null,
        refresh: jest.fn(),
      });

      mockUsePerpsSearch.mockReturnValue({
        searchQuery: '',
        setSearchQuery: jest.fn(),
        filteredMarkets: [],
        clearSearch: jest.fn(),
      });

      const { result } = renderHook(() => usePerpsMarketListView());

      expect(result.current.markets).toEqual([]);
    });
  });

  describe('Search Integration', () => {
    it('exposes search state correctly', () => {
      const mockSearchState = {
        searchQuery: 'BTC',
        setSearchQuery: jest.fn(),
        filteredMarkets: [mockMarketsWithValidVolume[0]],
        clearSearch: jest.fn(),
      };

      mockUsePerpsSearch.mockReturnValue(mockSearchState);

      const { result } = renderHook(() => usePerpsMarketListView());

      expect(result.current.searchState.searchQuery).toBe('BTC');
      expect(result.current.searchState.setSearchQuery).toBe(
        mockSearchState.setSearchQuery,
      );
      expect(result.current.searchState.clearSearch).toBe(
        mockSearchState.clearSearch,
      );
      expect(result.current.searchState.searchResultCount).toBe(1);
    });
  });

  describe('Sort Integration', () => {
    it('uses saved sort preference from Redux', () => {
      mockSelectorState({
        watchlist: ['BTC'],
        sortPreference: { optionId: 'priceChange', direction: 'asc' },
      });

      renderHook(() => usePerpsMarketListView());

      expect(mockUsePerpsSorting).toHaveBeenCalledWith({
        initialOptionId: 'priceChange',
        initialDirection: 'asc',
      });
    });

    it('defaultSortOptionId overrides the saved sort option and resets direction to default', () => {
      // Saved preference is volume/asc — user had it sorted ascending
      mockSelectorState({
        watchlist: ['BTC'],
        sortPreference: { optionId: 'volume', direction: 'asc' },
      });

      renderHook(() =>
        usePerpsMarketListView({ defaultSortOptionId: 'priceChange' }),
      );

      // Option overridden → direction must reset to default (desc), not carry 'asc'
      expect(mockUsePerpsSorting).toHaveBeenCalledWith({
        initialOptionId: 'priceChange',
        initialDirection: 'desc',
      });
    });

    it('defaultSortDirection overrides saved direction when provided', () => {
      mockSelectorState({
        watchlist: ['BTC'],
        sortPreference: { optionId: 'priceChange', direction: 'desc' },
      });

      renderHook(() =>
        usePerpsMarketListView({
          defaultSortOptionId: 'priceChange',
          defaultSortDirection: 'asc',
        }),
      );

      expect(mockUsePerpsSorting).toHaveBeenCalledWith({
        initialOptionId: 'priceChange',
        initialDirection: 'asc',
      });
    });

    it('preserves saved direction when defaultSortOptionId matches the saved option', () => {
      // Saved preference is priceChange/asc
      mockSelectorState({
        watchlist: ['BTC'],
        sortPreference: { optionId: 'priceChange', direction: 'asc' },
      });

      renderHook(() =>
        usePerpsMarketListView({ defaultSortOptionId: 'priceChange' }),
      );

      // Same option — carry the saved direction, don't reset
      expect(mockUsePerpsSorting).toHaveBeenCalledWith({
        initialOptionId: 'priceChange',
        initialDirection: 'asc',
      });
    });

    it('falls back to saved sort preference when defaultSortOptionId is not provided', () => {
      mockSelectorState({
        watchlist: ['BTC'],
        sortPreference: { optionId: 'fundingRate', direction: 'asc' },
      });

      renderHook(() => usePerpsMarketListView());

      expect(mockUsePerpsSorting).toHaveBeenCalledWith({
        initialOptionId: 'fundingRate',
        initialDirection: 'asc',
      });
    });

    it('exposes sort state correctly', () => {
      const { result } = renderHook(() => usePerpsMarketListView());

      expect(result.current.sortState.selectedOptionId).toBe('volume');
      expect(result.current.sortState.sortBy).toBe('volume');
      expect(result.current.sortState.direction).toBe('desc');
      expect(typeof result.current.sortState.handleOptionChange).toBe(
        'function',
      );
    });

    it('saves sort preference to PerpsController when changed', () => {
      const { result } = renderHook(() => usePerpsMarketListView());

      // Call handleOptionChange with 'asc' direction
      result.current.sortState.handleOptionChange(
        'priceChange',
        'priceChange' as SortField,
        'asc' as SortDirection,
      );

      // Should have called Engine's saveMarketFilterPreferences with both optionId and direction
      expect(
        Engine.context.PerpsController.saveMarketFilterPreferences,
      ).toHaveBeenCalledWith('priceChange', 'asc');
    });

    it('applies sorting to filtered markets', () => {
      const mockSortedMarkets = [
        mockMarketsWithValidVolume[2],
        mockMarketsWithValidVolume[1],
        mockMarketsWithValidVolume[0],
      ];

      // Mock sortMarkets utility to return sorted markets
      mockSortMarkets.mockReturnValue(mockSortedMarkets);

      mockUsePerpsSorting.mockReturnValue({
        selectedOptionId: 'volume',
        sortBy: 'volume' as SortField,
        direction: 'asc' as SortDirection,
        handleOptionChange: jest.fn(),
        sortMarketsList: jest.fn((markets) => markets),
      });

      const { result } = renderHook(() => usePerpsMarketListView());

      expect(mockSortMarkets).toHaveBeenCalled();
      expect(result.current.markets).toEqual(mockSortedMarkets);
    });
  });

  describe('Favorites Filtering', () => {
    it('filters by watchlist when showFavoritesOnly is true', () => {
      mockSelectorState({ watchlist: ['BTC', 'ETH'] });

      const { result } = renderHook(() =>
        usePerpsMarketListView({ showWatchlistOnly: true }),
      );

      // Only BTC and ETH should be in the result
      const symbols = result.current.markets.map((m) => m.symbol);
      expect(symbols).toEqual(expect.arrayContaining(['BTC', 'ETH']));
      expect(symbols).not.toContain('SOL');
    });

    it('shows all markets when showFavoritesOnly is false', () => {
      const { result } = renderHook(() =>
        usePerpsMarketListView({ showWatchlistOnly: false }),
      );

      expect(result.current.markets).toEqual(mockMarketsWithValidVolume);
    });

    it('exposes favorites state correctly', () => {
      const { result } = renderHook(() =>
        usePerpsMarketListView({ showWatchlistOnly: true }),
      );

      expect(result.current.favoritesState.showFavoritesOnly).toBe(true);
      expect(typeof result.current.favoritesState.setShowFavoritesOnly).toBe(
        'function',
      );
    });

    it('updates when favorites filter changes', () => {
      const { result, rerender } = renderHook(
        ({ showWatchlistOnly }) =>
          usePerpsMarketListView({ showWatchlistOnly }),
        {
          initialProps: { showWatchlistOnly: false },
        },
      );

      // Initially all markets
      expect(result.current.markets).toEqual(mockMarketsWithValidVolume);

      // Change to show favorites only
      rerender({ showWatchlistOnly: true });

      // Now only watchlisted markets
      const symbols = result.current.markets.map((m) => m.symbol);
      expect(symbols).toEqual(expect.arrayContaining(['BTC', 'ETH']));
    });
  });

  describe('Combined Filtering', () => {
    it('applies filters in correct order: volume → search → favorites → sort', () => {
      mockSelectorState({ watchlist: ['BTC', 'ETH'] });

      // Mock search to return only BTC
      mockUsePerpsSearch.mockReturnValue({
        searchQuery: 'BTC',
        setSearchQuery: jest.fn(),
        filteredMarkets: [mockMarketsWithValidVolume[0]], // Only BTC
        clearSearch: jest.fn(),
      });

      const { result } = renderHook(() =>
        usePerpsMarketListView({ showWatchlistOnly: true }),
      );

      // Should only have BTC (searched AND in watchlist)
      expect(result.current.markets).toHaveLength(1);
      expect(result.current.markets[0].symbol).toBe('BTC');
    });

    it('handles all filters active simultaneously', () => {
      mockSelectorState({ watchlist: ['ETH'] });

      mockUsePerpsSearch.mockReturnValue({
        searchQuery: 'ETH',
        setSearchQuery: jest.fn(),
        filteredMarkets: [mockMarketsWithValidVolume[1]], // Only ETH
        clearSearch: jest.fn(),
      });

      // Mock sortMarkets utility to pass through (sorting applied)
      mockSortMarkets.mockImplementation(({ markets }) => markets);

      mockUsePerpsSorting.mockReturnValue({
        selectedOptionId: 'priceChange',
        sortBy: 'priceChange' as SortField,
        direction: 'asc' as SortDirection,
        handleOptionChange: jest.fn(),
        sortMarketsList: jest.fn((markets) => markets),
      });

      const { result } = renderHook(() =>
        usePerpsMarketListView({ showWatchlistOnly: true }),
      );

      // All filters applied
      expect(result.current.markets).toHaveLength(1);
      expect(result.current.markets[0].symbol).toBe('ETH');
      expect(mockSortMarkets).toHaveBeenCalled();
    });
  });

  describe('Loading & Error States', () => {
    it('exposes loading state from usePerpsMarkets', () => {
      mockUsePerpsMarkets.mockReturnValue({
        markets: [] as unknown as ReturnType<typeof usePerpsMarkets>['markets'],
        isLoading: true,
        isRefreshing: false,
        error: null,
        refresh: jest.fn(),
      });

      const { result } = renderHook(() => usePerpsMarketListView());

      expect(result.current.isLoading).toBe(true);
    });

    it('exposes error state from usePerpsMarkets', () => {
      const mockError = 'Failed to fetch markets';
      mockUsePerpsMarkets.mockReturnValue({
        markets: [] as unknown as ReturnType<typeof usePerpsMarkets>['markets'],
        isLoading: false,
        isRefreshing: false,
        error: mockError,
        refresh: jest.fn(),
      });

      const { result } = renderHook(() => usePerpsMarketListView());

      expect(result.current.error).toBe(mockError);
    });

    it('handles loading state changes', () => {
      mockUsePerpsMarkets.mockReturnValue({
        markets: [] as unknown as ReturnType<typeof usePerpsMarkets>['markets'],
        isLoading: true,
        isRefreshing: false,
        error: null,
        refresh: jest.fn(),
      });

      const { result, rerender } = renderHook(() => usePerpsMarketListView());

      expect(result.current.isLoading).toBe(true);

      // Update to loaded state
      mockUsePerpsMarkets.mockReturnValue({
        markets: mockAllMarkets as unknown as ReturnType<
          typeof usePerpsMarkets
        >['markets'],
        isLoading: false,
        isRefreshing: false,
        error: null,
        refresh: jest.fn(),
      });

      rerender();

      expect(result.current.isLoading).toBe(false);
      expect(result.current.markets.length).toBeGreaterThan(0);
    });
  });

  describe('Market Counts', () => {
    it('returns correct counts for crypto-only markets', () => {
      // All markets without marketType are crypto
      mockUsePerpsMarkets.mockReturnValue({
        markets: mockMarketsWithValidVolume as unknown as ReturnType<
          typeof usePerpsMarkets
        >['markets'],
        isLoading: false,
        isRefreshing: false,
        error: null,
        refresh: jest.fn(),
      });

      const { result } = renderHook(() => usePerpsMarketListView());

      expect(result.current.marketCounts).toEqual({
        crypto: 3,
        memecoin: 0,
        stock: 0,
        'pre-ipo': 0,
        index: 0,
        etf: 0,
        commodity: 0,
        forex: 0,
        new: 0,
      });
    });

    it('counts markets listed within the last 30 days as "new", regardless of category', () => {
      const recentlyListedMarkets = [
        {
          ...createMockMarket('BTC', '$1B'),
          isHip3: false,
          listedAt: DAYS_AGO(5), // 5 days ago
        },
        {
          ...createMockMarket('AAPL', '$2B'),
          marketType: 'stock' as const,
          isHip3: true,
          listedAt: DAYS_AGO(10), // 10 days ago
        },
        {
          ...createMockMarket('OLDCOIN', '$500M'),
          isHip3: false,
          listedAt: DAYS_AGO(45), // 45 days ago, not new
        },
      ];

      mockUsePerpsMarkets.mockReturnValue({
        markets: recentlyListedMarkets as unknown as ReturnType<
          typeof usePerpsMarkets
        >['markets'],
        isLoading: false,
        isRefreshing: false,
        error: null,
        refresh: jest.fn(),
      });

      mockUsePerpsSearch.mockReturnValue({
        searchQuery: '',
        setSearchQuery: jest.fn(),
        filteredMarkets: recentlyListedMarkets,
        clearSearch: jest.fn(),
      });

      const { result } = renderHook(() => usePerpsMarketListView());

      expect(result.current.marketCounts.new).toBe(2);
    });

    it('returns correct counts for mixed market types', () => {
      const mixedMarkets = [
        { ...createMockMarket('BTC', '$1B'), isHip3: false }, // crypto (no marketType, not HIP-3)
        { ...createMockMarket('ETH', '$500M'), isHip3: false }, // crypto (no marketType, not HIP-3)
        {
          ...createMockMarket('AAPL', '$2B'),
          marketType: 'stock' as const,
          isHip3: true,
        },
        {
          ...createMockMarket('GOOGL', '$1.5B'),
          marketType: 'stock' as const,
          isHip3: true,
        },
        {
          ...createMockMarket('GOLD', '$800M'),
          marketType: 'commodity' as const,
          isHip3: true,
        },
        {
          ...createMockMarket('EURUSD', '$3B'),
          marketType: 'forex' as const,
          isHip3: true,
        },
      ];

      mockUsePerpsMarkets.mockReturnValue({
        markets: mixedMarkets as unknown as ReturnType<
          typeof usePerpsMarkets
        >['markets'],
        isLoading: false,
        isRefreshing: false,
        error: null,
        refresh: jest.fn(),
      });

      mockUsePerpsSearch.mockReturnValue({
        searchQuery: '',
        setSearchQuery: jest.fn(),
        filteredMarkets: mixedMarkets,
        clearSearch: jest.fn(),
      });

      const { result } = renderHook(() => usePerpsMarketListView());

      expect(result.current.marketCounts).toEqual({
        crypto: 2,
        memecoin: 0,
        stock: 2,
        'pre-ipo': 0,
        index: 0,
        etf: 0,
        commodity: 1,
        forex: 1,
        new: 0,
      });
    });

    it('returns zero counts for empty markets', () => {
      mockUsePerpsMarkets.mockReturnValue({
        markets: [] as unknown as ReturnType<typeof usePerpsMarkets>['markets'],
        isLoading: false,
        isRefreshing: false,
        error: null,
        refresh: jest.fn(),
      });

      mockUsePerpsSearch.mockReturnValue({
        searchQuery: '',
        setSearchQuery: jest.fn(),
        filteredMarkets: [],
        clearSearch: jest.fn(),
      });

      const { result } = renderHook(() => usePerpsMarketListView());

      expect(result.current.marketCounts).toEqual({
        crypto: 0,
        memecoin: 0,
        stock: 0,
        'pre-ipo': 0,
        index: 0,
        etf: 0,
        commodity: 0,
        forex: 0,
        new: 0,
      });
    });

    it('updates counts when markets change', () => {
      const initialMarkets = [
        { ...createMockMarket('BTC', '$1B'), isHip3: false },
      ];
      const updatedMarkets = [
        ...initialMarkets,
        {
          ...createMockMarket('AAPL', '$2B'),
          marketType: 'stock' as const,
          isHip3: true,
        },
      ];

      mockUsePerpsMarkets.mockReturnValue({
        markets: initialMarkets as unknown as ReturnType<
          typeof usePerpsMarkets
        >['markets'],
        isLoading: false,
        isRefreshing: false,
        error: null,
        refresh: jest.fn(),
      });

      mockUsePerpsSearch.mockReturnValue({
        searchQuery: '',
        setSearchQuery: jest.fn(),
        filteredMarkets: initialMarkets,
        clearSearch: jest.fn(),
      });

      const { result, rerender } = renderHook(() => usePerpsMarketListView());

      expect(result.current.marketCounts.crypto).toBe(1);
      expect(result.current.marketCounts.stock).toBe(0);

      // Update markets
      mockUsePerpsMarkets.mockReturnValue({
        markets: updatedMarkets as unknown as ReturnType<
          typeof usePerpsMarkets
        >['markets'],
        isLoading: false,
        isRefreshing: false,
        error: null,
        refresh: jest.fn(),
      });

      mockUsePerpsSearch.mockReturnValue({
        searchQuery: '',
        setSearchQuery: jest.fn(),
        filteredMarkets: updatedMarkets,
        clearSearch: jest.fn(),
      });

      rerender();

      expect(result.current.marketCounts.crypto).toBe(1);
      expect(result.current.marketCounts.stock).toBe(1);
    });

    it('counts non-HIP-3 memecoin-tagged markets under both crypto and memecoin', () => {
      const markets = [
        { ...createMockMarket('BTC', '$1B'), isHip3: false },
        {
          ...createMockMarket('DOGE', '$500M'),
          isHip3: false,
          tags: ['memecoin'],
        },
        {
          ...createMockMarket('PEPE', '$200M'),
          isHip3: false,
          tags: ['memecoin', 'top-100'],
        },
        {
          ...createMockMarket('FAKE', '$100M'),
          isHip3: true,
          marketType: 'stock' as const,
          tags: ['memecoin'],
        },
      ];

      mockUsePerpsMarkets.mockReturnValue({
        markets: markets as unknown as ReturnType<
          typeof usePerpsMarkets
        >['markets'],
        isLoading: false,
        isRefreshing: false,
        error: null,
        refresh: jest.fn(),
      });

      mockUsePerpsSearch.mockReturnValue({
        searchQuery: '',
        setSearchQuery: jest.fn(),
        filteredMarkets: markets,
        clearSearch: jest.fn(),
      });

      const { result } = renderHook(() => usePerpsMarketListView());

      // DOGE + PEPE are non-HIP-3 crypto with memecoin tag; FAKE is HIP-3
      // and must not count under memecoin.
      expect(result.current.marketCounts.crypto).toBe(3);
      expect(result.current.marketCounts.memecoin).toBe(2);
    });

    describe('Lighter markets (isHip3 unset, marketType set)', () => {
      const lighterMarket = (
        symbol: string,
        marketType: PerpsMarketData['marketType'],
        tags?: string[],
      ): PerpsMarketData => ({
        ...createMockMarket(symbol, '$1B'),
        isHip3: undefined,
        marketType,
        tags,
      });

      const lighterMarkets = [
        lighterMarket('BTC', 'crypto'),
        lighterMarket('PEPE', 'crypto', ['memecoin']),
        lighterMarket('XAU', 'commodity'),
        lighterMarket('NVDA', 'stock'),
        lighterMarket('TSLA', 'stock'),
        lighterMarket('SPY', 'etf'),
      ];

      beforeEach(() => {
        mockUsePerpsMarkets.mockReturnValue({
          markets: lighterMarkets as unknown as ReturnType<
            typeof usePerpsMarkets
          >['markets'],
          isLoading: false,
          isRefreshing: false,
          error: null,
          refresh: jest.fn(),
        });
        mockUsePerpsSearch.mockReturnValue({
          searchQuery: '',
          setSearchQuery: jest.fn(),
          filteredMarkets: lighterMarkets,
          clearSearch: jest.fn(),
        });
      });

      it('counts only crypto-typed Lighter markets under crypto and the rest under their own category', () => {
        const { result } = renderHook(() => usePerpsMarketListView());

        expect(result.current.marketCounts).toMatchObject({
          crypto: 2,
          memecoin: 1,
          commodity: 1,
          stock: 2,
          etf: 1,
        });
      });
    });
  });

  describe('Recently Viewed Markets', () => {
    it('maps recently viewed symbols to full market objects, newest-first', () => {
      mockSelectorState({ recentlyViewed: ['SOL', 'BTC'] });

      const { result } = renderHook(() => usePerpsMarketListView());

      expect(
        result.current.recentlyViewedState.recentlyViewedMarketObjects.map(
          (m) => m.symbol,
        ),
      ).toEqual(['SOL', 'BTC']);
    });

    it('drops symbols that have no matching tradable market', () => {
      mockSelectorState({ recentlyViewed: ['BTC', 'DELISTED'] });

      const { result } = renderHook(() => usePerpsMarketListView());

      expect(
        result.current.recentlyViewedState.recentlyViewedMarketObjects.map(
          (m) => m.symbol,
        ),
      ).toEqual(['BTC']);
    });

    it('returns an empty array when there is no recently viewed history', () => {
      mockSelectorState({ recentlyViewed: [] });

      const { result } = renderHook(() => usePerpsMarketListView());

      expect(
        result.current.recentlyViewedState.recentlyViewedMarketObjects,
      ).toEqual([]);
    });

    it('keeps only watchlisted markets in recently viewed when the watchlist filter is on', () => {
      mockSelectorState({
        recentlyViewed: ['SOL', 'BTC', 'ETH'],
        watchlist: ['BTC', 'ETH'],
      });

      const { result } = renderHook(() =>
        usePerpsMarketListView({ showWatchlistOnly: true }),
      );

      expect(
        result.current.recentlyViewedState.recentlyViewedMarketObjects.map(
          (m) => m.symbol,
        ),
      ).toEqual(['BTC', 'ETH']);
    });
  });

  describe('Recently Viewed Markets category filtering', () => {
    const mixedMarkets = [
      { ...createMockMarket('BTC', '$1B'), isHip3: false },
      { ...createMockMarket('ETH', '$500M'), isHip3: false },
      {
        ...createMockMarket('AAPL', '$2B'),
        marketType: 'stock' as const,
        isHip3: true,
      },
      {
        ...createMockMarket('GOLD', '$800M'),
        marketType: 'commodity' as const,
        isHip3: true,
      },
    ];

    beforeEach(() => {
      mockUsePerpsMarkets.mockReturnValue({
        markets: mixedMarkets as unknown as ReturnType<
          typeof usePerpsMarkets
        >['markets'],
        isLoading: false,
        isRefreshing: false,
        error: null,
        refresh: jest.fn(),
      });

      mockUsePerpsSearch.mockReturnValue({
        searchQuery: '',
        setSearchQuery: jest.fn(),
        filteredMarkets: mixedMarkets,
        clearSearch: jest.fn(),
      });
    });

    it('shows all recently viewed markets when filter is "all"', () => {
      mockSelectorState({ recentlyViewed: ['GOLD', 'BTC', 'AAPL', 'ETH'] });

      const { result } = renderHook(() =>
        usePerpsMarketListView({ defaultMarketTypeFilter: 'all' }),
      );

      expect(
        result.current.recentlyViewedState.recentlyViewedMarketObjects.map(
          (m) => m.symbol,
        ),
      ).toEqual(['GOLD', 'BTC', 'AAPL', 'ETH']);
    });

    it('filters recently viewed markets to the active crypto category, preserving newest-first order', () => {
      mockSelectorState({ recentlyViewed: ['GOLD', 'BTC', 'AAPL', 'ETH'] });

      const { result } = renderHook(() =>
        usePerpsMarketListView({ defaultMarketTypeFilter: 'crypto' }),
      );

      expect(
        result.current.recentlyViewedState.recentlyViewedMarketObjects.map(
          (m) => m.symbol,
        ),
      ).toEqual(['BTC', 'ETH']);
    });

    it('filters recently viewed markets to the active HIP-3 category', () => {
      mockSelectorState({ recentlyViewed: ['GOLD', 'BTC', 'AAPL', 'ETH'] });

      const { result } = renderHook(() =>
        usePerpsMarketListView({ defaultMarketTypeFilter: 'stock' }),
      );

      expect(
        result.current.recentlyViewedState.recentlyViewedMarketObjects.map(
          (m) => m.symbol,
        ),
      ).toEqual(['AAPL']);
    });

    it('returns an empty array when no recently viewed market matches the active category', () => {
      mockSelectorState({ recentlyViewed: ['GOLD', 'AAPL'] });

      const { result } = renderHook(() =>
        usePerpsMarketListView({ defaultMarketTypeFilter: 'crypto' }),
      );

      expect(
        result.current.recentlyViewedState.recentlyViewedMarketObjects,
      ).toEqual([]);
    });
  });

  describe('Market Type Category Filtering', () => {
    const mixedMarkets = [
      { ...createMockMarket('BTC', '$1B'), isHip3: false }, // crypto (no marketType, not HIP-3)
      { ...createMockMarket('ETH', '$500M'), isHip3: false }, // crypto (no marketType, not HIP-3)
      {
        ...createMockMarket('AAPL', '$2B'),
        marketType: 'stock' as const,
        isHip3: true,
      },
      {
        ...createMockMarket('GOOGL', '$1.5B'),
        marketType: 'stock' as const,
        isHip3: true,
      },
      {
        ...createMockMarket('GOLD', '$800M'),
        marketType: 'commodity' as const,
        isHip3: true,
      },
      {
        ...createMockMarket('EURUSD', '$3B'),
        marketType: 'forex' as const,
        isHip3: true,
      },
    ];

    beforeEach(() => {
      mockUsePerpsMarkets.mockReturnValue({
        markets: mixedMarkets as unknown as ReturnType<
          typeof usePerpsMarkets
        >['markets'],
        isLoading: false,
        isRefreshing: false,
        error: null,
        refresh: jest.fn(),
      });

      mockUsePerpsSearch.mockReturnValue({
        searchQuery: '',
        setSearchQuery: jest.fn(),
        filteredMarkets: mixedMarkets,
        clearSearch: jest.fn(),
      });
    });

    it('shows all markets when filter is "all"', () => {
      const { result } = renderHook(() =>
        usePerpsMarketListView({ defaultMarketTypeFilter: 'all' }),
      );

      expect(result.current.markets.length).toBe(6);
    });

    it('filters to crypto markets when filter is "crypto"', () => {
      const { result } = renderHook(() =>
        usePerpsMarketListView({ defaultMarketTypeFilter: 'crypto' }),
      );

      // Should only include markets where isHip3 is false (crypto = non-HIP3)
      expect(result.current.markets.length).toBe(2);
      expect(result.current.markets.every((m) => !m.isHip3)).toBe(true);
    });

    it('filters to stocks when filter is "stock"', () => {
      const { result } = renderHook(() =>
        usePerpsMarketListView({ defaultMarketTypeFilter: 'stock' }),
      );

      // Should only include stock markets
      expect(result.current.markets.length).toBe(2);
      expect(
        result.current.markets.every((m) => m.marketType === 'stock'),
      ).toBe(true);
    });

    it('filters to commodities when filter is "commodity"', () => {
      const { result } = renderHook(() =>
        usePerpsMarketListView({ defaultMarketTypeFilter: 'commodity' }),
      );

      // Should only include commodity markets
      expect(result.current.markets.length).toBe(1);
      expect(
        result.current.markets.every((m) => m.marketType === 'commodity'),
      ).toBe(true);
    });

    it('filters to forex when filter is "forex"', () => {
      const { result } = renderHook(() =>
        usePerpsMarketListView({ defaultMarketTypeFilter: 'forex' }),
      );

      // Should only include forex markets
      expect(result.current.markets.length).toBe(1);
      expect(
        result.current.markets.every((m) => m.marketType === 'forex'),
      ).toBe(true);
    });

    it('filters to markets listed within the last 30 days when filter is "new"', () => {
      const recentlyListedMarkets = [
        { ...createMockMarket('BTC', '$1B'), isHip3: false }, // no listedAt, not new
        {
          ...createMockMarket('SHIB2', '$100M'),
          isHip3: false,
          listedAt: DAYS_AGO(3), // 3 days ago, new
        },
        {
          ...createMockMarket('CASHCAT', '$50M'),
          marketType: 'stock' as const,
          isHip3: true,
          listedAt: DAYS_AGO(20), // 20 days ago, new
        },
        {
          ...createMockMarket('OLDIPO', '$30M'),
          marketType: 'pre-ipo' as const,
          isHip3: true,
          listedAt: DAYS_AGO(60), // 60 days ago, not new
        },
      ];

      mockUsePerpsMarkets.mockReturnValue({
        markets: recentlyListedMarkets as unknown as ReturnType<
          typeof usePerpsMarkets
        >['markets'],
        isLoading: false,
        isRefreshing: false,
        error: null,
        refresh: jest.fn(),
      });

      mockUsePerpsSearch.mockReturnValue({
        searchQuery: '',
        setSearchQuery: jest.fn(),
        filteredMarkets: recentlyListedMarkets,
        clearSearch: jest.fn(),
      });

      const { result } = renderHook(() =>
        usePerpsMarketListView({ defaultMarketTypeFilter: 'new' }),
      );

      expect(result.current.markets.map((m) => m.symbol)).toEqual([
        'SHIB2',
        'CASHCAT',
      ]);
    });

    it('applies category filter when searching', () => {
      mockUsePerpsSearch.mockReturnValue({
        searchQuery: 'BTC',
        setSearchQuery: jest.fn(),
        filteredMarkets: [mixedMarkets[0]], // BTC from search
        clearSearch: jest.fn(),
      });

      const { result } = renderHook(() =>
        usePerpsMarketListView({ defaultMarketTypeFilter: 'forex' }),
      );

      expect(result.current.markets.length).toBe(0);
    });

    it('exposes market type filter state', () => {
      const { result } = renderHook(() =>
        usePerpsMarketListView({ defaultMarketTypeFilter: 'stock' }),
      );

      expect(result.current.marketTypeFilterState.marketTypeFilter).toBe(
        'stock',
      );
      expect(
        typeof result.current.marketTypeFilterState.setMarketTypeFilter,
      ).toBe('function');
    });

    it('syncs filter when defaultMarketTypeFilter changes on rerender', () => {
      const { result, rerender } = renderHook(
        ({
          defaultMarketTypeFilter,
        }: {
          defaultMarketTypeFilter: MarketTypeFilter;
        }) => usePerpsMarketListView({ defaultMarketTypeFilter }),
        {
          initialProps: {
            defaultMarketTypeFilter: 'crypto' as MarketTypeFilter,
          },
        },
      );

      expect(result.current.marketTypeFilterState.marketTypeFilter).toBe(
        'crypto',
      );

      rerender({ defaultMarketTypeFilter: 'stock' });

      expect(result.current.marketTypeFilterState.marketTypeFilter).toBe(
        'stock',
      );
    });

    it('restores the last persisted market category when no filter param is provided', () => {
      mockSelectorState({
        marketListPreference: {
          marketTypeFilter: 'commodity',
          showFavoritesOnly: false,
        },
      });

      const { result } = renderHook(() => usePerpsMarketListView());

      expect(result.current.marketTypeFilterState.marketTypeFilter).toBe(
        'commodity',
      );
    });

    it('keeps the venue filter local: onSave updates the selection and does not dispatch', () => {
      const { result } = renderHook(() => usePerpsMarketListView());

      act(() => {
        result.current.exchangeFilterState.onSave(['hyperliquid']);
      });

      expect(result.current.exchangeFilterState.selectedProviderIds).toEqual([
        'hyperliquid',
      ]);
      expect(mockUsePerpsMarkets).toHaveBeenLastCalledWith(
        expect.objectContaining({ selectedProviderIds: ['hyperliquid'] }),
      );
      expect(mockDispatch).not.toHaveBeenCalled();
    });

    it('falls back to all available venues when the selected venue becomes unavailable', () => {
      const bothVenues: PerpsProviderType[] = ['hyperliquid', 'lighter'];
      mockSelectorState({ availableProviderIds: bothVenues });
      const { result, rerender } = renderHook(() => usePerpsMarketListView());

      act(() => {
        result.current.exchangeFilterState.onSave(['lighter']);
      });
      mockSelectorState({ availableProviderIds: ['hyperliquid'] });
      rerender({});

      expect(result.current.exchangeFilterState.selectedProviderIds).toEqual([
        'hyperliquid',
      ]);
      expect(mockUsePerpsMarkets).toHaveBeenLastCalledWith(
        expect.objectContaining({ selectedProviderIds: ['hyperliquid'] }),
      );
    });

    it('treats an empty selection as every available venue', () => {
      const bothVenues: PerpsProviderType[] = ['hyperliquid', 'lighter'];
      mockSelectorState({ availableProviderIds: bothVenues });
      const { result } = renderHook(() => usePerpsMarketListView());

      act(() => {
        result.current.exchangeFilterState.onSave([]);
      });

      expect(result.current.exchangeFilterState.selectedProviderIds).toEqual(
        bothVenues,
      );
    });

    it('persists a selected market category', () => {
      const { result } = renderHook(() => usePerpsMarketListView());

      act(() => {
        result.current.marketTypeFilterState.setMarketTypeFilter('crypto');
      });

      expect(mockDispatch).toHaveBeenCalledWith(
        setPerpsMarketListPreferences({
          marketTypeFilter: 'crypto',
          showFavoritesOnly: false,
        }),
      );
    });

    it('persists enabling the watchlist filter and clears the category', () => {
      mockSelectorState({
        watchlist: ['BTC'],
        marketListPreference: {
          marketTypeFilter: 'commodity',
          showFavoritesOnly: false,
        },
      });

      const { result } = renderHook(() => usePerpsMarketListView());

      act(() => {
        result.current.favoritesState.setShowFavoritesOnly(true);
      });

      expect(mockDispatch).toHaveBeenCalledWith(
        setPerpsMarketListPreferences({
          marketTypeFilter: 'all',
          showFavoritesOnly: true,
        }),
      );
    });

    it('does not overwrite the saved category with a route-provided filter', () => {
      mockSelectorState({
        marketListPreference: {
          marketTypeFilter: 'commodity',
          showFavoritesOnly: false,
        },
      });

      renderHook(() =>
        usePerpsMarketListView({ defaultMarketTypeFilter: 'crypto' }),
      );

      expect(mockDispatch).not.toHaveBeenCalled();
    });

    it('clears a saved watchlist filter when opening with an explicit category', () => {
      mockSelectorState({
        watchlist: ['BTC'],
        marketListPreference: {
          marketTypeFilter: 'all',
          showFavoritesOnly: true,
        },
      });

      const { result } = renderHook(() =>
        usePerpsMarketListView({ defaultMarketTypeFilter: 'crypto' }),
      );

      expect(result.current.marketTypeFilterState.marketTypeFilter).toBe(
        'crypto',
      );
      expect(result.current.favoritesState.showFavoritesOnly).toBe(false);
      expect(mockDispatch).not.toHaveBeenCalled();
    });

    it('does not overwrite the saved category when a route filter changes on rerender', () => {
      mockSelectorState({
        marketListPreference: {
          marketTypeFilter: 'commodity',
          showFavoritesOnly: false,
        },
      });

      const { rerender } = renderHook(
        ({
          defaultMarketTypeFilter,
        }: {
          defaultMarketTypeFilter: MarketTypeFilter;
        }) => usePerpsMarketListView({ defaultMarketTypeFilter }),
        {
          initialProps: {
            defaultMarketTypeFilter: 'crypto' as MarketTypeFilter,
          },
        },
      );

      rerender({ defaultMarketTypeFilter: 'stock' });

      expect(mockDispatch).not.toHaveBeenCalled();
    });

    it('does not overwrite the saved preferences with a route-provided watchlist filter', () => {
      mockSelectorState({
        watchlist: ['BTC'],
        marketListPreference: {
          marketTypeFilter: 'commodity',
          showFavoritesOnly: false,
        },
      });

      renderHook(() => usePerpsMarketListView({ showWatchlistOnly: true }));

      expect(mockDispatch).not.toHaveBeenCalled();
    });

    it('persists the user choice made after arriving with a route-provided filter', () => {
      mockSelectorState({
        marketListPreference: {
          marketTypeFilter: 'commodity',
          showFavoritesOnly: false,
        },
      });

      const { result } = renderHook(() =>
        usePerpsMarketListView({ defaultMarketTypeFilter: 'crypto' }),
      );

      act(() => {
        result.current.marketTypeFilterState.setMarketTypeFilter('forex');
      });

      expect(mockDispatch).toHaveBeenCalledTimes(1);
      expect(mockDispatch).toHaveBeenCalledWith(
        setPerpsMarketListPreferences({
          marketTypeFilter: 'forex',
          showFavoritesOnly: false,
        }),
      );
    });
  });
});
