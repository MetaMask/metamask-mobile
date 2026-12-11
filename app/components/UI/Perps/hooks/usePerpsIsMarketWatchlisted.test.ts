import { renderHook } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import type { PerpsMarketData } from '@metamask/perps-controller';
import { usePerpsIsMarketWatchlisted } from './usePerpsIsMarketWatchlisted';

jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
}));

jest.mock('../selectors/perpsController', () => ({
  selectPerpsControllerState: jest.fn(),
}));

const mockUseSelector = useSelector as jest.Mock;

const createMarket = (
  overrides: Partial<PerpsMarketData>,
): PerpsMarketData => ({
  symbol: 'BTC',
  name: 'Bitcoin',
  maxLeverage: '50x',
  price: '$50,000',
  change24h: '+$1',
  change24hPercent: '+2%',
  volume: '$1M',
  ...overrides,
});

const mockWatchlist = (mainnet: string[], isTestnet = false) => {
  mockUseSelector.mockReturnValue({
    isTestnet,
    watchlistMarkets: { mainnet, testnet: [] },
  });
};

describe('usePerpsIsMarketWatchlisted', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('matches a legacy symbol reference', () => {
    mockWatchlist(['BTC']);
    const { result } = renderHook(() => usePerpsIsMarketWatchlisted());

    expect(result.current(createMarket({ symbol: 'BTC' }))).toBe(true);
    expect(result.current(createMarket({ symbol: 'ETH' }))).toBe(false);
  });

  it('matches a grouped row saved under its market key', () => {
    mockWatchlist(['market-key:btc-usd']);
    const { result } = renderHook(() => usePerpsIsMarketWatchlisted());

    expect(
      result.current(createMarket({ symbol: 'BTC-USD', marketKey: 'btc-usd' })),
    ).toBe(true);
  });

  it('matches a grouped row saved by the venue that is not its display symbol', () => {
    mockWatchlist(['venue:lighter:BTC-USD']);
    const { result } = renderHook(() => usePerpsIsMarketWatchlisted());
    const row = {
      ...createMarket({ symbol: 'BTC', marketKey: 'btc-usd' }),
      venues: [
        createMarket({
          symbol: 'BTC',
          providerId: 'hyperliquid',
          marketKey: 'btc-usd',
          priceScale: 1,
        }),
        createMarket({
          symbol: 'BTC-USD',
          providerId: 'lighter',
          marketKey: 'btc-usd',
          priceScale: 1,
        }),
      ],
    };

    expect(result.current(row)).toBe(true);
  });

  it('returns false when the controller state is not available', () => {
    mockUseSelector.mockReturnValue(undefined);
    const { result } = renderHook(() => usePerpsIsMarketWatchlisted());

    expect(result.current(createMarket({ symbol: 'BTC' }))).toBe(false);
  });
});
