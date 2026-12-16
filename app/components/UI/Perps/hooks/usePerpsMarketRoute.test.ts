import { renderHook } from '@testing-library/react-native';
import type {
  PerpsMarketData,
  PerpsProviderType,
} from '@metamask/perps-controller';
import { PROVIDER_CONFIG } from '../constants/perpsConfig';
import { usePerpsMarketRoute } from './usePerpsMarketRoute';

const HYPERLIQUID = 'hyperliquid' as PerpsProviderType;
const LIGHTER = PROVIDER_CONFIG.LighterProvider as PerpsProviderType;

const mockUsePerpsMarkets = jest.fn();
let mockOrderProvider: PerpsProviderType | null = null;

jest.mock('./usePerpsMarkets', () => ({
  usePerpsMarkets: (options: unknown) => mockUsePerpsMarkets(options),
}));
jest.mock('react-redux', () => ({
  useSelector: () => mockOrderProvider,
}));

const buildMarket = (
  overrides: Partial<PerpsMarketData> = {},
): PerpsMarketData =>
  ({
    symbol: 'BTC',
    name: 'Bitcoin',
    maxLeverage: '40x',
    price: '$100',
    providerId: HYPERLIQUID,
    ...overrides,
  }) as PerpsMarketData;

describe('usePerpsMarketRoute', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockOrderProvider = null;
    mockUsePerpsMarkets.mockReturnValue({
      markets: [],
      isLoading: false,
      error: null,
      hasResolvedInitialData: true,
    });
  });

  it('skips the catalog fetch for a complete route market', () => {
    renderHook(() => usePerpsMarketRoute({ routeMarket: buildMarket() }));

    expect(mockUsePerpsMarkets).toHaveBeenCalledWith({
      fullCatalog: true,
      skipInitialFetch: true,
    });
  });

  it('fetches the catalog for a partial route market', () => {
    renderHook(() => usePerpsMarketRoute({ routeMarket: { symbol: 'BTC' } }));

    expect(mockUsePerpsMarkets).toHaveBeenCalledWith({
      fullCatalog: true,
      skipInitialFetch: false,
    });
  });

  it('fetches the catalog when the caller asks for it', () => {
    renderHook(() =>
      usePerpsMarketRoute({
        routeMarket: buildMarket(),
        alsoFetchCatalog: true,
      }),
    );

    expect(mockUsePerpsMarkets).toHaveBeenCalledWith({
      fullCatalog: true,
      skipInitialFetch: false,
    });
  });

  it('fetches the catalog when the route names another exchange', () => {
    renderHook(() =>
      usePerpsMarketRoute({
        routeMarket: buildMarket(),
        routeProviderId: LIGHTER,
      }),
    );

    expect(mockUsePerpsMarkets).toHaveBeenCalledWith({
      fullCatalog: true,
      skipInitialFetch: false,
    });
  });

  it('ignores the route exchange when useRouteProvider is false', () => {
    const routed = buildMarket();
    mockUsePerpsMarkets.mockReturnValue({
      markets: [buildMarket({ providerId: LIGHTER })],
      isLoading: false,
      error: null,
      hasResolvedInitialData: true,
    });

    const { result } = renderHook(() =>
      usePerpsMarketRoute({
        routeMarket: routed,
        routeProviderId: LIGHTER,
        useRouteProvider: false,
      }),
    );

    expect(mockUsePerpsMarkets).toHaveBeenCalledWith({
      fullCatalog: true,
      skipInitialFetch: true,
    });
    expect(result.current.venueMarket).toBe(routed);
    expect(result.current.providerId).toBe(HYPERLIQUID);
  });

  it('uses the order provider as the default exchange', () => {
    mockOrderProvider = LIGHTER;
    const lighterRow = buildMarket({ providerId: LIGHTER });
    mockUsePerpsMarkets.mockReturnValue({
      markets: [buildMarket(), lighterRow],
      isLoading: false,
      error: null,
      hasResolvedInitialData: true,
    });

    const { result } = renderHook(() =>
      usePerpsMarketRoute({ routeMarket: { symbol: 'BTC' } }),
    );

    expect(result.current.defaultProviderId).toBe(LIGHTER);
    expect(result.current.venueMarket).toBe(lighterRow);
  });

  it('falls back to the built-in default exchange', () => {
    const { result } = renderHook(() =>
      usePerpsMarketRoute({ routeMarket: { symbol: 'BTC' } }),
    );

    expect(result.current.defaultProviderId).toBe(
      PROVIDER_CONFIG.DefaultProvider,
    );
  });

  it('passes catalog status through', () => {
    mockUsePerpsMarkets.mockReturnValue({
      markets: [],
      isLoading: true,
      error: 'boom',
      hasResolvedInitialData: false,
    });

    const { result } = renderHook(() =>
      usePerpsMarketRoute({ routeMarket: { symbol: 'BTC' } }),
    );

    expect(result.current).toEqual(
      expect.objectContaining({
        isLoading: true,
        error: 'boom',
        hasResolvedInitialData: false,
      }),
    );
  });
});
