import { renderHook } from '@testing-library/react-native';
import {
  groupMarketsByMarketKey,
  type PerpsMarketData,
  type PerpsProviderType,
  type Position,
} from '@metamask/perps-controller';

import { usePerpsOtherVenueMarket } from './usePerpsOtherVenueMarket';
import { usePerpsMarkets } from './usePerpsMarkets';
import { usePerpsLivePositions } from './stream';
import { selectAvailableProviderIds } from '../selectors/marketListPreferences';

jest.mock('./usePerpsMarkets', () => ({
  usePerpsMarkets: jest.fn(),
}));
jest.mock('./stream', () => ({
  usePerpsLivePositions: jest.fn(),
}));
const mockAvailableSelector = selectAvailableProviderIds;
jest.mock('react-redux', () => ({
  useSelector: jest.fn((selector: unknown) =>
    selector === mockAvailableSelector ? ['hyperliquid', 'lighter'] : undefined,
  ),
}));

const mockUsePerpsMarkets = jest.mocked(usePerpsMarkets);
const mockUsePerpsLivePositions = jest.mocked(usePerpsLivePositions);

const venueRow = (
  providerId: PerpsProviderType,
  symbol: string,
  identity: { marketKey?: string; priceScale?: number } = {
    marketKey: 'btc',
    priceScale: 1,
  },
): PerpsMarketData =>
  ({
    symbol,
    name: symbol,
    providerId,
    maxLeverage: '20x',
    ...identity,
  }) as PerpsMarketData;

const position = (providerId: PerpsProviderType, symbol: string): Position =>
  ({ symbol, providerId, size: '1' }) as Position;

const setMarkets = (...rows: PerpsMarketData[]) => {
  mockUsePerpsMarkets.mockReturnValue({
    markets: groupMarketsByMarketKey(rows, 'hyperliquid'),
  } as unknown as ReturnType<typeof usePerpsMarkets>);
};

const setPositions = (...positions: Position[]) => {
  mockUsePerpsLivePositions.mockReturnValue({
    positions,
  } as unknown as ReturnType<typeof usePerpsLivePositions>);
};

const hlBtc = venueRow('hyperliquid', 'BTC');
const lighterBtc = venueRow('lighter', 'BTC');

describe('usePerpsOtherVenueMarket', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setPositions();
  });

  it('returns the other venue and its position for the same market key', () => {
    setMarkets(hlBtc, lighterBtc);
    setPositions(position('hyperliquid', 'BTC'));

    const { result } = renderHook(() =>
      usePerpsOtherVenueMarket({
        market: { symbol: 'BTC', providerId: 'lighter' },
      }),
    );

    expect(result.current.marketKey).toBe('btc');
    expect(result.current.otherVenueMarket?.providerId).toBe('hyperliquid');
    expect(result.current.otherVenuePosition?.providerId).toBe('hyperliquid');
  });

  it('ignores a position on the current venue', () => {
    setMarkets(hlBtc, lighterBtc);
    setPositions(position('lighter', 'BTC'));

    const { result } = renderHook(() =>
      usePerpsOtherVenueMarket({
        market: { symbol: 'BTC', providerId: 'lighter' },
      }),
    );

    expect(result.current.otherVenueMarket?.providerId).toBe('hyperliquid');
    expect(result.current.otherVenuePosition).toBeUndefined();
  });

  it('does not match venues that share only a symbol', () => {
    setMarkets(
      venueRow('hyperliquid', 'BTC', { marketKey: 'btc', priceScale: 1 }),
      venueRow('lighter', 'BTC', { marketKey: 'btc-other', priceScale: 1 }),
    );
    setPositions(position('hyperliquid', 'BTC'));

    const { result } = renderHook(() =>
      usePerpsOtherVenueMarket({
        market: { symbol: 'BTC', providerId: 'lighter' },
      }),
    );

    expect(result.current.otherVenueMarket).toBeUndefined();
    expect(result.current.otherVenuePosition).toBeUndefined();
  });

  it('does not match a venue with a different price scale', () => {
    setMarkets(
      venueRow('hyperliquid', 'NOT', { marketKey: 'not', priceScale: 1 }),
      venueRow('lighter', '1000NOT', { marketKey: 'not', priceScale: 1000 }),
    );
    setPositions(position('hyperliquid', 'NOT'));

    const { result } = renderHook(() =>
      usePerpsOtherVenueMarket({
        market: { symbol: '1000NOT', providerId: 'lighter' },
      }),
    );

    expect(result.current.marketKey).toBeUndefined();
    expect(result.current.otherVenueMarket).toBeUndefined();
    expect(result.current.otherVenuePosition).toBeUndefined();
  });

  it('returns nothing when the market is on one venue only', () => {
    setMarkets(hlBtc);
    setPositions(position('hyperliquid', 'BTC'));

    const { result } = renderHook(() =>
      usePerpsOtherVenueMarket({
        market: { symbol: 'BTC', providerId: 'hyperliquid' },
      }),
    );

    expect(result.current.otherVenueMarket).toBeUndefined();
    expect(result.current.otherVenuePosition).toBeUndefined();
  });

  it('returns nothing without a market', () => {
    setMarkets(hlBtc, lighterBtc);

    const { result } = renderHook(() =>
      usePerpsOtherVenueMarket({ market: undefined }),
    );

    expect(result.current).toEqual({
      marketKey: undefined,
      otherVenueMarket: undefined,
      otherVenuePosition: undefined,
    });
  });
});
