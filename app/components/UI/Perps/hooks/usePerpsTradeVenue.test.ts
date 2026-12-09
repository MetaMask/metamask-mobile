import { renderHook, act } from '@testing-library/react-native';
import type { PerpsMarketData } from '@metamask/perps-controller';

import { usePerpsTradeVenue } from './usePerpsTradeVenue';
import { usePerpsProvider } from './usePerpsProvider';
import { usePerpsMarkets } from './usePerpsMarkets';
import { selectAvailableProviderIds } from '../selectors/marketListPreferences';

jest.mock('./usePerpsProvider', () => ({
  usePerpsProvider: jest.fn(),
}));
jest.mock('./usePerpsMarkets', () => ({
  usePerpsMarkets: jest.fn(),
}));
const mockAvailableSelector = selectAvailableProviderIds;
jest.mock('react-redux', () => ({
  useSelector: jest.fn((selector: unknown) =>
    selector === mockAvailableSelector ? ['hyperliquid', 'lighter'] : undefined,
  ),
}));

const mockUsePerpsProvider = usePerpsProvider as jest.MockedFunction<
  typeof usePerpsProvider
>;
const mockUsePerpsMarkets = usePerpsMarkets as jest.MockedFunction<
  typeof usePerpsMarkets
>;

const venueRow = (
  providerId: 'hyperliquid' | 'lighter',
  symbol = 'ETH',
): PerpsMarketData =>
  ({
    symbol,
    name: symbol,
    providerId,
    marketKey: 'ETH',
  }) as PerpsMarketData;

const hl = venueRow('hyperliquid');
const lighter = venueRow('lighter');
const lighterOtherSymbol = venueRow('lighter', 'ETH-LIGHTER');

/** Grouped rows as usePerpsMarkets returns them. */
const group = (...venues: PerpsMarketData[]) =>
  ({ ...venues[0], venues }) as unknown as ReturnType<
    typeof usePerpsMarkets
  >['markets'][number];

const setMarkets = (...rows: ReturnType<typeof group>[]) => {
  mockUsePerpsMarkets.mockReturnValue({
    markets: rows,
  } as unknown as ReturnType<typeof usePerpsMarkets>);
};

const setMultiProvider = (enabled: boolean) => {
  mockUsePerpsProvider.mockReturnValue({
    isMultiProviderEnabled: enabled,
  } as ReturnType<typeof usePerpsProvider>);
};

type RouteMarket = Parameters<typeof usePerpsTradeVenue>[0]['routeMarket'];

const ethRoute: NonNullable<RouteMarket> = {
  symbol: 'ETH',
  providerId: 'hyperliquid',
};

describe('venue lookup', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setMultiProvider(true);
  });

  it('queries the same options as the unfiltered market list', () => {
    setMarkets(group(hl, lighter));

    renderHook(() => usePerpsTradeVenue({ routeMarket: ethRoute }));

    expect(mockUsePerpsMarkets).toHaveBeenCalledWith({
      selectedProviderIds: ['hyperliquid', 'lighter'],
      showZeroVolume: true,
    });
  });

  it('resolves every venue of the group even when the route row lists one', () => {
    setMarkets(group(hl, lighter));

    const { result } = renderHook(() =>
      usePerpsTradeVenue({
        routeMarket: { ...ethRoute, venues: [hl] } as never,
      }),
    );

    expect(result.current.venues).toEqual([hl, lighter]);
  });

  it('resolves venues for a route market that carries none', () => {
    setMarkets(group(hl, lighter));

    const { result } = renderHook(() =>
      usePerpsTradeVenue({ routeMarket: ethRoute }),
    );

    expect(result.current.venues).toEqual([hl, lighter]);
  });

  it('resolves a group whose venues trade under different symbols', () => {
    setMarkets(group(hl, lighterOtherSymbol));

    const { result } = renderHook(() =>
      usePerpsTradeVenue({
        routeMarket: { symbol: 'ETH-LIGHTER', providerId: 'lighter' },
      }),
    );

    expect(result.current.venues).toEqual([hl, lighterOtherSymbol]);
  });

  it('matches the symbol case-insensitively', () => {
    setMarkets(group(venueRow('hyperliquid', 'kPEPE'), lighter));

    const { result } = renderHook(() =>
      usePerpsTradeVenue({
        routeMarket: { symbol: 'KPEPE', providerId: 'hyperliquid' },
      }),
    );

    expect(result.current.venues).toHaveLength(2);
  });

  it('matches on symbol when the route carries no venue', () => {
    setMarkets(group(lighter));

    const { result } = renderHook(() =>
      usePerpsTradeVenue({ routeMarket: { symbol: 'ETH' } }),
    );

    expect(result.current.venues).toEqual([lighter]);
    expect(result.current.tradeVenueId).toBe('lighter');
    expect(result.current.orderProviderId).toBe('lighter');
  });

  it('starts on the default venue when a venue-less route is on both', () => {
    setMarkets(group(lighter, hl));

    const { result } = renderHook(() =>
      usePerpsTradeVenue({ routeMarket: { symbol: 'ETH' } }),
    );

    expect(result.current.venues).toHaveLength(2);
    expect(result.current.tradeVenueId).toBe('hyperliquid');
  });

  it('returns no venues before the catalog has the market', () => {
    setMarkets();

    const { result } = renderHook(() =>
      usePerpsTradeVenue({ routeMarket: ethRoute }),
    );

    expect(result.current.venues).toEqual([]);
  });
});

describe('usePerpsTradeVenue', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setMultiProvider(true);
    setMarkets(group(hl, lighter));
  });

  describe('resolution order', () => {
    it('prefers a route provider that lists the market', () => {
      const { result } = renderHook(() =>
        usePerpsTradeVenue({
          routeMarket: ethRoute,
          routeProviderId: 'lighter',
        }),
      );

      expect(result.current.tradeVenueId).toBe('lighter');
      expect(result.current.selectedVenueMarket).toBe(lighter);
    });

    it('opens on the venue of the routed market row, such as a list filtered to Lighter', () => {
      const { result } = renderHook(() =>
        usePerpsTradeVenue({
          routeMarket: { symbol: 'ETH', providerId: 'lighter' },
        }),
      );

      expect(result.current.tradeVenueId).toBe('lighter');
      expect(result.current.selectedVenueMarket).toBe(lighter);
    });

    it('ignores a route provider that does not list the market', () => {
      setMarkets(group(hl));
      const { result } = renderHook(() =>
        usePerpsTradeVenue({
          routeMarket: ethRoute,
          routeProviderId: 'lighter',
        }),
      );

      expect(result.current.tradeVenueId).toBe('hyperliquid');
    });

    it('falls back to the market venue when the default does not list it', () => {
      setMarkets(group(lighter));
      const { result } = renderHook(() =>
        usePerpsTradeVenue({
          routeMarket: { symbol: 'ETH', providerId: 'lighter' },
        }),
      );

      expect(result.current.tradeVenueId).toBe('lighter');
    });

    it('uses the route market venue before the catalog loads', () => {
      setMarkets();
      const { result } = renderHook(() =>
        usePerpsTradeVenue({
          routeMarket: { symbol: 'ETH', providerId: 'lighter' },
        }),
      );

      expect(result.current.venues).toEqual([]);
      expect(result.current.isSelectorVisible).toBe(false);
      expect(result.current.tradeVenueId).toBe('lighter');
      expect(result.current.selectedVenueMarket).toBeUndefined();
    });
  });

  describe('selector visibility', () => {
    it('shows with two venues and multi-provider mode on', () => {
      const { result } = renderHook(() =>
        usePerpsTradeVenue({ routeMarket: ethRoute }),
      );

      expect(result.current.isSelectorVisible).toBe(true);
    });

    it('hides on a one-venue market and orders on that venue', () => {
      setMarkets(group(lighter));
      const { result } = renderHook(() =>
        usePerpsTradeVenue({
          routeMarket: { symbol: 'ETH', providerId: 'lighter' },
        }),
      );

      expect(result.current.isSelectorVisible).toBe(false);
      expect(result.current.orderProviderId).toBe('lighter');
    });

    it('hides with multi-provider mode off and passes no per-order venue', () => {
      setMultiProvider(false);
      const { result } = renderHook(() =>
        usePerpsTradeVenue({ routeMarket: ethRoute }),
      );

      expect(result.current.isSelectorVisible).toBe(false);
      expect(result.current.orderProviderId).toBeUndefined();
      expect(result.current.selectedVenueMarket).toBeUndefined();
    });
  });

  describe('user selection', () => {
    it('applies a selection and exposes that venue row', () => {
      const { result } = renderHook(() =>
        usePerpsTradeVenue({ routeMarket: ethRoute }),
      );

      act(() => {
        result.current.selectVenue('lighter');
      });

      expect(result.current.tradeVenueId).toBe('lighter');
      expect(result.current.orderProviderId).toBe('lighter');
      expect(result.current.selectedVenueMarket).toBe(lighter);
    });

    it('keeps the pick when the catalog refreshes', () => {
      const { result, rerender } = renderHook(() =>
        usePerpsTradeVenue({ routeMarket: ethRoute }),
      );
      act(() => result.current.selectVenue('lighter'));

      setMarkets(group(lighter, hl));
      rerender({});

      expect(result.current.tradeVenueId).toBe('lighter');
    });

    it('keeps the pick while the catalog is briefly empty', () => {
      const { result, rerender } = renderHook(() =>
        usePerpsTradeVenue({ routeMarket: { symbol: 'ETH' } }),
      );
      act(() => result.current.selectVenue('lighter'));

      setMarkets();
      rerender({});

      expect(result.current.orderProviderId).toBe('lighter');
    });

    it('falls back to the routed row when the route param venue does not list the market', () => {
      setMarkets(group(lighter));
      const { result } = renderHook(() =>
        usePerpsTradeVenue({
          routeMarket: { symbol: 'ETH', providerId: 'lighter' },
          routeProviderId: 'hyperliquid',
        }),
      );

      expect(result.current.tradeVenueId).toBe('lighter');
    });

    it('discards the pick immediately when the market changes', () => {
      const { result, rerender } = renderHook(
        ({ route }: { route: NonNullable<RouteMarket> }) =>
          usePerpsTradeVenue({ routeMarket: route }),
        { initialProps: { route: ethRoute } },
      );
      act(() => result.current.selectVenue('lighter'));

      setMarkets(group(venueRow('hyperliquid', 'BTC')));
      rerender({ route: { symbol: 'BTC', providerId: 'hyperliquid' } });

      expect(result.current.orderProviderId).toBe('hyperliquid');
    });

    it('discards a pick when the venue no longer lists that market', () => {
      const { result, rerender } = renderHook(() =>
        usePerpsTradeVenue({ routeMarket: ethRoute }),
      );
      act(() => result.current.selectVenue('lighter'));

      setMarkets(group(hl));
      rerender({});

      expect(result.current.orderProviderId).toBe('hyperliquid');
    });

    it('resolves a new route provider rather than keeping the last pick', () => {
      const { result, rerender } = renderHook(
        ({ routeProviderId }: { routeProviderId: 'hyperliquid' | 'lighter' }) =>
          usePerpsTradeVenue({ routeMarket: ethRoute, routeProviderId }),
        {
          initialProps: {
            routeProviderId: 'hyperliquid' as 'hyperliquid' | 'lighter',
          },
        },
      );
      act(() => result.current.selectVenue('lighter'));
      rerender({ routeProviderId: 'lighter' });
      expect(result.current.orderProviderId).toBe('lighter');

      rerender({ routeProviderId: 'hyperliquid' });
      expect(result.current.orderProviderId).toBe('hyperliquid');
    });
  });
});
