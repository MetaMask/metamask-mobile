import React from 'react';
import { renderHook, waitFor, act } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSelector } from 'react-redux';
import { useTokenPrice } from './useTokenPrice';
import { TokenI } from '../../Tokens/types';
import { selectSelectedNetworkClientId } from '../../../../selectors/networkController';
import {
  selectCurrentCurrency,
  selectCurrencyRates,
} from '../../../../selectors/currencyRateController';
import { isAssetFromSearch } from '../../../../selectors/tokenSearchDiscoveryDataController';
import { selectTokenMarketData } from '../../../../selectors/tokenRatesController';
import useTokenHistoricalPrices from '../../../hooks/useTokenHistoricalPrices';
import { getTokenExchangeRate } from '../../Bridge/utils/exchange-rates';
import { type MarketDataDetails } from '@metamask/assets-controllers';

jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
}));

jest.mock('../../../../selectors/networkController', () => ({
  selectNativeCurrencyByChainId: jest.fn(),
  selectSelectedNetworkClientId: jest.fn(),
}));

jest.mock('../../../../selectors/currencyRateController', () => ({
  selectCurrentCurrency: jest.fn(),
  selectCurrencyRates: jest.fn(),
}));

jest.mock('../../../../selectors/tokenSearchDiscoveryDataController', () => ({
  isAssetFromSearch: jest.fn(),
  selectTokenDisplayData: jest.fn(),
}));

jest.mock('../../../../selectors/tokenRatesController', () => ({
  selectTokenMarketData: jest.fn(),
}));

jest.mock('../../../hooks/useTokenHistoricalPrices', () => jest.fn());

jest.mock('../../Bridge/utils/exchange-rates', () => ({
  getTokenExchangeRate: jest.fn().mockResolvedValue(undefined),
}));

const renderPriceHook = <Props>(
  hook: (props: Props) => ReturnType<typeof useTokenPrice>,
  options?: { initialProps: Props },
) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  return {
    ...renderHook(hook, {
      ...options,
      wrapper: ({ children }) =>
        React.createElement(
          QueryClientProvider,
          { client: queryClient },
          children,
        ),
    }),
    queryClient,
  };
};

const mockUseSelector = jest.mocked(useSelector);
const mockIsAssetFromSearch = jest.mocked(isAssetFromSearch);
const mockUseTokenHistoricalPrices = jest.mocked(useTokenHistoricalPrices);
const mockGetTokenExchangeRate = jest.mocked(getTokenExchangeRate);

describe('useTokenPrice', () => {
  const defaultCurrencyRates = {
    ETH: { conversionRate: 2000, conversionDate: Date.now() },
  };

  const setupDefaultMocks = (overrides?: {
    tokenMarketData?: Record<string, Record<string, { price: number }>>;
    currencyRates?: typeof defaultCurrencyRates;
    tokenDisplayData?: { found: boolean; price?: { price: number } };
  }) => {
    mockUseSelector.mockImplementation((selector) => {
      if (selector === selectCurrencyRates) {
        return overrides?.currencyRates ?? defaultCurrencyRates;
      }
      if (selector === selectCurrentCurrency) {
        return 'usd';
      }
      if (selector === selectTokenMarketData) {
        return overrides?.tokenMarketData ?? {};
      }
      if (selector === selectSelectedNetworkClientId) {
        return 'mainnet';
      }
      if (typeof selector === 'function') {
        if (overrides?.tokenDisplayData) {
          return overrides.tokenDisplayData;
        }
        return 'ETH';
      }
      return undefined;
    });
  };

  beforeEach(() => {
    jest.clearAllMocks();
    // testSetup mocks Date.now to a constant, and resetAllMocks() below wipes
    // that implementation — re-assert an incrementing one for real duration math.
    let mockNow = 0;
    jest.spyOn(Date, 'now').mockImplementation(() => mockNow++);

    mockIsAssetFromSearch.mockReturnValue(false);
    mockUseTokenHistoricalPrices.mockReturnValue({
      data: [],
      isLoading: false,
      error: undefined,
      hasInsufficientCoverage: false,
      apiDurationMs: undefined,
    });
    setupDefaultMocks();
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  it('returns loading state from historical prices hook', async () => {
    const token = {
      address: '0x6b175474e89094c44da98b954eedeac495271d0f',
      chainId: '0x1',
    } as TokenI;

    mockUseTokenHistoricalPrices.mockReturnValue({
      isLoading: true,
      data: undefined,
      error: undefined,
      hasInsufficientCoverage: false,
      apiDurationMs: undefined,
    });

    const { result } = renderPriceHook(() => useTokenPrice({ token }));

    await waitFor(() => {
      expect(result.current.isLoading).toBe(true);
    });
    expect(result.current.prices).toEqual([]);
  });

  it('returns price data for EVM token with market data rate', async () => {
    const token = {
      address: '0x6b175474e89094c44da98b954eedeac495271d0f',
      chainId: '0x1',
      symbol: 'DAI',
    } as TokenI;

    setupDefaultMocks({
      tokenMarketData: {
        '0x1': {
          '0x6B175474E89094C44Da98b954EedeAC495271d0F': { price: 0.0005 },
        },
      },
    });

    mockUseTokenHistoricalPrices.mockReturnValue({
      data: [
        ['1700000000', 0.99],
        ['1700001000', 1.0],
      ],
      isLoading: false,
      error: undefined,
      hasInsufficientCoverage: false,
      apiDurationMs: undefined,
    });

    const { result } = renderPriceHook(() => useTokenPrice({ token }));

    await waitFor(() => {
      expect(result.current.currentPrice).toBe(1);
    });
    expect(result.current.comparePrice).toBe(0.99);
    expect(result.current.currentCurrency).toBe('usd');
    expect(result.current.chartNavigationButtons).toEqual([
      '1d',
      '1w',
      '1m',
      '3m',
      '1y',
      '3y',
    ]);
  });

  it('returns price from search result when token is from search', async () => {
    const token = {
      address: '0xabc123',
      chainId: '0x1',
      isFromSearch: true,
    } as unknown as TokenI;

    mockIsAssetFromSearch.mockReturnValue(true);

    setupDefaultMocks({
      tokenDisplayData: { found: true, price: { price: 123.45 } },
    });

    const { result } = renderPriceHook(() => useTokenPrice({ token }));

    await waitFor(() => {
      expect(result.current.currentPrice).toBe(123.45);
    });
  });

  it('returns different chart navigation buttons for non-EVM tokens', async () => {
    const token = {
      address: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token:abc123',
      chainId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
    } as TokenI;

    const { result } = renderPriceHook(() => useTokenPrice({ token }));

    await waitFor(() => {
      expect(result.current.chartNavigationButtons).toEqual([
        '1d',
        '1w',
        '1m',
        '3m',
        '1y',
        'all',
      ]);
    });
  });

  it('uses multichain asset rates for non-EVM tokens', async () => {
    const token = {
      address: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token:abc123',
      chainId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
    } as TokenI;

    const multichainAssetRates = {
      rate: 150.5,
      marketData: undefined,
    };

    mockUseTokenHistoricalPrices.mockReturnValue({
      data: [['1700000000', 145.0]],
      isLoading: false,
      error: undefined,
      hasInsufficientCoverage: false,
      apiDurationMs: undefined,
    });

    const { result } = renderPriceHook(() =>
      useTokenPrice({ token, multichainAssetRates }),
    );

    await waitFor(() => {
      expect(result.current.currentPrice).toBe(150.5);
    });
    expect(result.current.comparePrice).toBe(145.0);
    expect(result.current.priceDiff).toBe(5.5);
  });

  it('forwards hasInsufficientCoverage from the historical prices hook', async () => {
    const token = {
      address: '0x6b175474e89094c44da98b954eedeac495271d0f',
      chainId: '0x1',
    } as TokenI;

    mockUseTokenHistoricalPrices.mockReturnValue({
      data: [['1700000000', 1.0]],
      isLoading: false,
      error: undefined,
      hasInsufficientCoverage: true,
      apiDurationMs: undefined,
    });

    const { result } = renderPriceHook(() => useTokenPrice({ token }));

    await waitFor(() => {
      expect(result.current.hasInsufficientCoverage).toBe(true);
    });
  });

  it('clears stale fetchedMarketData when token changes', async () => {
    const tokenA = {
      address: '0xaaaa',
      chainId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
    } as TokenI;
    const tokenB = {
      address: '0xbbbb',
      chainId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
    } as TokenI;

    setupDefaultMocks();
    mockUseTokenHistoricalPrices.mockReturnValue({
      data: [],
      isLoading: false,
      error: undefined,
      hasInsufficientCoverage: false,
      apiDurationMs: undefined,
    });

    let resolveA!: (v: unknown) => void;
    let resolveB!: (v: unknown) => void;

    mockGetTokenExchangeRate
      .mockImplementationOnce(
        () =>
          new Promise((r) => {
            resolveA = r as (v: unknown) => void;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise((r) => {
            resolveB = r as (v: unknown) => void;
          }),
      );

    const { rerender, result } = renderPriceHook(
      ({ token }: { token: TokenI }) => useTokenPrice({ token }),
      { initialProps: { token: tokenA } },
    );

    rerender({ token: tokenB });

    await act(async () => {
      resolveA({ price: 999, pricePercentChange1d: 50 });
    });

    expect(result.current.currentPrice).toBe(0);

    await act(async () => {
      resolveB({ price: 42, pricePercentChange1d: 5 });
    });

    await waitFor(() => {
      expect(result.current.currentPrice).toBe(42);
    });
  });

  it('forwards historicalPricesApiMs from the historical prices hook', async () => {
    const token = {
      address: '0x6b175474e89094c44da98b954eedeac495271d0f',
      chainId: '0x1',
    } as TokenI;

    mockUseTokenHistoricalPrices.mockReturnValue({
      data: [['1700000000', 1.0]],
      isLoading: false,
      error: undefined,
      hasInsufficientCoverage: false,
      apiDurationMs: 42,
    });

    const { result } = renderPriceHook(() => useTokenPrice({ token }));

    await waitFor(() => {
      expect(result.current.historicalPricesApiMs).toBe(42);
    });
  });

  it('sets exchangeRateApiMs once the exchange-rate fetch resolves for a non-imported token', async () => {
    const token = {
      address: '0x6b175474e89094c44da98b954eedeac495271d0f',
      chainId: '0x1',
    } as TokenI;

    // No market data in Redux -> the exchange-rate fetch is not skipped.
    setupDefaultMocks({ tokenMarketData: {} });
    mockGetTokenExchangeRate.mockResolvedValue({
      price: 1,
      pricePercentChange1d: 0,
    } as unknown as MarketDataDetails);

    const { result } = renderPriceHook(() => useTokenPrice({ token }));

    await waitFor(() => {
      expect(result.current.exchangeRateApiMs).not.toBeUndefined();
    });
    expect(result.current.exchangeRateApiMs).toBeGreaterThanOrEqual(0);
  });

  it('leaves exchangeRateApiMs undefined when the exchange-rate fetch is skipped (market data already in Redux)', async () => {
    const token = {
      address: '0x6b175474e89094c44da98b954eedeac495271d0f',
      chainId: '0x1',
    } as TokenI;

    setupDefaultMocks({
      tokenMarketData: {
        '0x1': {
          '0x6B175474E89094C44Da98b954EedeAC495271d0F': { price: 0.0005 },
        },
      },
    });

    const { result } = renderPriceHook(() => useTokenPrice({ token }));

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    expect(result.current.exchangeRateApiMs).toBeUndefined();
    expect(mockGetTokenExchangeRate).not.toHaveBeenCalled();
  });

  it('sets exchangeRateApiMs even when the exchange-rate fetch fails', async () => {
    const token = {
      address: '0x6b175474e89094c44da98b954eedeac495271d0f',
      chainId: '0x1',
    } as TokenI;

    setupDefaultMocks({ tokenMarketData: {} });
    mockGetTokenExchangeRate.mockRejectedValue(new Error('network error'));

    const { result } = renderPriceHook(() => useTokenPrice({ token }));

    await waitFor(() => {
      expect(result.current.exchangeRateApiMs).not.toBeUndefined();
    });
    expect(result.current.exchangeRateApiMs).toBeGreaterThanOrEqual(0);
  });

  it('keeps the previously fetched price when a refetch fails', async () => {
    const token = {
      address: '0x6b175474e89094c44da98b954eedeac495271d0f',
      chainId: '0x1',
    } as TokenI;

    setupDefaultMocks({ tokenMarketData: {} });
    mockGetTokenExchangeRate.mockResolvedValueOnce({
      price: 1.5,
      pricePercentChange1d: 0,
    } as unknown as MarketDataDetails);

    const { result, queryClient } = renderPriceHook(() =>
      useTokenPrice({ token }),
    );

    await waitFor(() => {
      expect(result.current.currentPrice).toBe(1.5);
    });

    mockGetTokenExchangeRate.mockRejectedValueOnce(new Error('network error'));
    await act(async () => {
      await queryClient.refetchQueries({
        queryKey: ['token-details', 'spot-price'],
      });
    });

    expect(result.current.currentPrice).toBe(1.5);
    expect(result.current.isLoading).toBe(false);
    expect(mockGetTokenExchangeRate).toHaveBeenCalledTimes(2);
  });

  describe('token on a network without a native conversion rate', () => {
    const baseToken = {
      address: '0x532f27101965dd16442e59d40670faf5ebb142e4',
      chainId: '0x2105',
      symbol: 'BRETT',
    } as TokenI;

    it('prices the token from the fiat spot price', async () => {
      setupDefaultMocks({
        tokenMarketData: {},
        currencyRates: {} as typeof defaultCurrencyRates,
      });
      mockUseTokenHistoricalPrices.mockReturnValue({
        data: [
          ['1', 0.0025],
          ['2', 0.0026],
        ],
        isLoading: false,
        error: undefined,
        hasInsufficientCoverage: false,
        apiDurationMs: undefined,
      });
      mockGetTokenExchangeRate.mockResolvedValue({
        price: 0.0026,
      } as unknown as MarketDataDetails);

      const { result } = renderPriceHook(() =>
        useTokenPrice({ token: baseToken }),
      );

      await waitFor(() => {
        expect(result.current.currentPrice).toBe(0.0026);
      });
      expect(mockGetTokenExchangeRate).toHaveBeenCalledWith(
        expect.objectContaining({ chainId: '0x2105', currency: 'usd' }),
      );
      expect(result.current.comparePrice).toBe(0.0025);
      expect(result.current.priceDiff).toBeCloseTo(0.0001);
    });

    it('reports no change when the fiat spot price has no historical reference', async () => {
      setupDefaultMocks({
        tokenMarketData: {},
        currencyRates: {} as typeof defaultCurrencyRates,
      });
      mockGetTokenExchangeRate.mockResolvedValue({
        price: 0.0026,
      } as unknown as MarketDataDetails);

      const { result } = renderPriceHook(() =>
        useTokenPrice({ token: baseToken }),
      );

      await waitFor(() => {
        expect(result.current.currentPrice).toBe(0.0026);
      });
      expect(result.current.comparePrice).toBe(0);
      expect(result.current.priceDiff).toBe(0);
    });

    it('reports no change rather than -100% while there is no price', async () => {
      setupDefaultMocks({
        tokenMarketData: {},
        currencyRates: {} as typeof defaultCurrencyRates,
      });
      mockUseTokenHistoricalPrices.mockReturnValue({
        data: [['1', 0.0025]],
        isLoading: false,
        error: undefined,
        hasInsufficientCoverage: false,
        apiDurationMs: undefined,
      });
      mockGetTokenExchangeRate.mockResolvedValue(undefined);

      const { result } = renderPriceHook(() =>
        useTokenPrice({ token: baseToken }),
      );

      await waitFor(() => {
        expect(mockGetTokenExchangeRate).toHaveBeenCalled();
      });
      expect(result.current.currentPrice).toBe(0);
      expect(result.current.priceDiff).toBe(0);
    });
  });

  describe('pricePercentChange1d', () => {
    const token = {
      address: '0x6b175474e89094c44da98b954eedeac495271d0f',
      chainId: '0x1',
    } as TokenI;

    it('returns the polled 24h change of a token in state, whatever the range', async () => {
      setupDefaultMocks({
        tokenMarketData: {
          '0x1': {
            '0x6B175474E89094C44Da98b954EedeAC495271d0F': {
              price: 0.0005,
              pricePercentChange1d: 2.48,
              pricePercentChange7d: 7.14,
            } as unknown as { price: number },
          },
        },
      });

      const { result } = renderPriceHook(() => useTokenPrice({ token }));
      act(() => {
        result.current.setTimePeriod('1w');
      });

      await waitFor(() => {
        expect(result.current.timePeriod).toBe('1w');
      });
      expect(result.current.pricePercentChange1d).toBe(2.48);
    });

    it('returns the spot 24h change of a token not in state', async () => {
      setupDefaultMocks({ tokenMarketData: {} });
      mockGetTokenExchangeRate.mockResolvedValue({
        price: 1,
        pricePercentChange1d: -1.06,
      } as unknown as MarketDataDetails);

      const { result } = renderPriceHook(() => useTokenPrice({ token }));

      await waitFor(() => {
        expect(result.current.pricePercentChange1d).toBe(-1.06);
      });
    });
  });
});
