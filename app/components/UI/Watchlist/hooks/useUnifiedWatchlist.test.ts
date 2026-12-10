import { act, renderHook } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import { usePerpsMarkets } from '../../Perps/hooks';
import { selectPerpsWatchlistMarkets } from '../../Perps/selectors/perpsController';
import {
  selectIsUnifiedWatchlistActive,
  selectTokenWatchlistEnabled,
} from '../../Assets/selectors/featureFlags';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import { getHardwareTier } from '../../../../util/deviceCapability';
import { useTokenWatchlistQuery } from '../../Assets/watchlist/hooks/useTokenWatchlistQuery';
import { useTokenWatchlistMembershipQuery } from '../../Assets/watchlist/hooks/useTokenWatchlist';
import { useUnifiedWatchlist } from './useUnifiedWatchlist';
import { useWatchlistOrder } from './useWatchlistOrder';

jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
}));

const mockInvalidateQueries = jest.fn().mockResolvedValue(undefined);
jest.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: mockInvalidateQueries }),
}));

jest.mock('../../Perps/hooks', () => ({
  usePerpsMarkets: jest.fn(),
}));

jest.mock('../../Perps/selectors/perpsController', () => ({
  selectPerpsWatchlistMarkets: jest.fn(),
}));

jest.mock('../../Assets/selectors/featureFlags', () => ({
  selectTokenWatchlistEnabled: jest.fn(),
  selectIsUnifiedWatchlistActive: jest.fn(),
}));

jest.mock('../../../../hooks/useNetworkTier', () => ({
  useNetworkTier: jest.fn(),
}));

jest.mock('../../../../util/deviceCapability', () => ({
  getHardwareTier: jest.fn(),
}));

jest.mock('../../Assets/watchlist/hooks/useTokenWatchlistQuery', () => ({
  useTokenWatchlistQuery: jest.fn(),
}));

jest.mock('../../Assets/watchlist/hooks/useTokenWatchlist', () => ({
  useTokenWatchlistMembershipQuery: jest.fn(),
}));

jest.mock('./useWatchlistOrder', () => ({
  useWatchlistOrder: jest.fn(),
}));

const mockedUseSelector = jest.mocked(useSelector);
const mockedUsePerpsMarkets = jest.mocked(usePerpsMarkets);
const mockedUseNetworkTier = jest.mocked(useNetworkTier);
const mockedGetHardwareTier = jest.mocked(getHardwareTier);
const mockedUseTokenWatchlistQuery = jest.mocked(useTokenWatchlistQuery);
const mockedUseTokenWatchlistMembershipQuery = jest.mocked(
  useTokenWatchlistMembershipQuery,
);
const mockedUseWatchlistOrder = jest.mocked(useWatchlistOrder);
const mockRefetchTokenMembership = jest.fn().mockResolvedValue(undefined);
const mockRefetchTokens = jest.fn().mockResolvedValue(undefined);
const mockRefreshPerps = jest.fn().mockResolvedValue(undefined);

const mockPerpsMarkets = (
  overrides: Partial<ReturnType<typeof usePerpsMarkets>> = {},
): ReturnType<typeof usePerpsMarkets> => ({
  markets: [],
  isLoading: false,
  error: null,
  refresh: mockRefreshPerps,
  isRefreshing: false,
  hasResolvedInitialData: true,
  ...overrides,
});

const mockSelectorValues = ({
  tokenWatchlistEnabled = true,
  unifiedWatchlistActive = true,
  perpsWatchlistMarkets = ['BTC'],
}: {
  tokenWatchlistEnabled?: boolean;
  unifiedWatchlistActive?: boolean;
  perpsWatchlistMarkets?: string[];
} = {}) => {
  mockedUseSelector.mockImplementation((selector: unknown) => {
    if (selector === selectTokenWatchlistEnabled) {
      return tokenWatchlistEnabled;
    }
    if (selector === selectIsUnifiedWatchlistActive) {
      return unifiedWatchlistActive;
    }
    if (selector === selectPerpsWatchlistMarkets) {
      return perpsWatchlistMarkets;
    }
    return undefined;
  });
};

describe('useUnifiedWatchlist', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockInvalidateQueries.mockResolvedValue(undefined);
    mockSelectorValues();
    mockedUseNetworkTier.mockReturnValue('WIFI');
    mockedGetHardwareTier.mockReturnValue('HIGH');
    mockedUseTokenWatchlistMembershipQuery.mockReturnValue({
      data: { assets: [], version: 1 },
      isLoading: false,
      error: null,
      refetch: mockRefetchTokenMembership,
    } as unknown as ReturnType<typeof useTokenWatchlistMembershipQuery>);
    mockedUseTokenWatchlistQuery.mockReturnValue({
      data: [],
      isLoading: false,
      error: null,
      refetch: mockRefetchTokens,
    } as unknown as ReturnType<typeof useTokenWatchlistQuery>);
    mockedUsePerpsMarkets.mockReturnValue(mockPerpsMarkets());
    mockedUseWatchlistOrder.mockImplementation((items) => ({
      orderedItems: [...items],
      isLoading: false,
      isReady: true,
      error: null,
      retry: jest.fn().mockResolvedValue(undefined),
      persistOrder: jest.fn().mockResolvedValue(undefined),
      appendOrderKey: jest.fn().mockResolvedValue(undefined),
    }));
  });

  it('keeps membership asset IDs for deduplication without surfacing a false error when some stored tokens have no API metadata', () => {
    const hydratedAssetId = 'eip155:1/erc20:0xhydrated';
    const missingAssetId = 'eip155:1/erc20:0xmissing';
    mockedUseTokenWatchlistMembershipQuery.mockReturnValue({
      data: { assets: [hydratedAssetId, missingAssetId], version: 1 },
      isLoading: false,
      error: null,
      refetch: mockRefetchTokenMembership,
    } as unknown as ReturnType<typeof useTokenWatchlistMembershipQuery>);
    mockedUseTokenWatchlistQuery.mockReturnValue({
      data: [
        {
          assetId: hydratedAssetId,
          symbol: 'HYD',
          name: 'Hydrated',
          decimals: 18,
          balance: '0',
          isInWallet: false,
        },
      ],
      isLoading: false,
      error: null,
      refetch: mockRefetchTokens,
    } as unknown as ReturnType<typeof useTokenWatchlistQuery>);

    const { result } = renderHook(() => useUnifiedWatchlist());

    expect(result.current.tokenMembershipAssetIds).toEqual([
      hydratedAssetId,
      missingAssetId,
    ]);
    expect(result.current.tokenCount).toBe(1);
    expect(result.current.tokens.error).toBeNull();
  });

  it('keeps Perps items empty while Perps initial snapshot is pending but exposes membership symbols', () => {
    mockedUsePerpsMarkets.mockReturnValue(
      mockPerpsMarkets({ isLoading: true, hasResolvedInitialData: false }),
    );

    const { result } = renderHook(() => useUnifiedWatchlist());

    expect(result.current.perps.items).toEqual([]);
    expect(result.current.perpsMembershipSymbols).toEqual(['BTC']);
    expect(result.current.isInitialLoading).toBe(true);
  });

  it('exposes persisted ordered items from the presentation-order hook', () => {
    mockedUseWatchlistOrder.mockImplementation((items) => ({
      orderedItems: [...items].reverse(),
      isLoading: false,
      isReady: true,
      error: null,
      retry: jest.fn().mockResolvedValue(undefined),
      persistOrder: jest.fn().mockResolvedValue(undefined),
      appendOrderKey: jest.fn().mockResolvedValue(undefined),
    }));

    const { result } = renderHook(() => useUnifiedWatchlist());

    expect(result.current.items.map((item) => item.key)).toEqual(['perp:btc']);
  });

  it('disables presentation-order ownership in token-only mode', () => {
    mockSelectorValues({ unifiedWatchlistActive: false });

    renderHook(() => useUnifiedWatchlist());

    expect(mockedUseWatchlistOrder).toHaveBeenLastCalledWith(
      expect.any(Array),
      expect.objectContaining({ enabled: false }),
    );
  });

  it('retries a visible order error through the shared refresh', async () => {
    const retryOrder = jest.fn().mockResolvedValue(undefined);
    mockedUseWatchlistOrder.mockImplementation((items) => ({
      orderedItems: [...items],
      isLoading: false,
      isReady: false,
      error: 'Order storage unavailable',
      retry: retryOrder,
      persistOrder: jest.fn().mockResolvedValue(undefined),
      appendOrderKey: jest.fn().mockResolvedValue(undefined),
    }));

    const { result } = renderHook(() => useUnifiedWatchlist());
    await act(async () => {
      await result.current.refresh();
    });

    expect(result.current.orderError).toBe('Order storage unavailable');
    expect(retryOrder).toHaveBeenCalledTimes(1);
  });

  it('invalidates the blob cache before refetching tokens during refresh', async () => {
    const { result } = renderHook(() => useUnifiedWatchlist());

    await act(async () => {
      await result.current.refresh();
    });

    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: ['tokenWatchlist', 'blob'],
    });
    expect(mockRefetchTokens).toHaveBeenCalled();
  });
});
