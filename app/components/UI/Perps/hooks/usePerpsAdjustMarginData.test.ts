import { renderHook } from '@testing-library/react-hooks';
import { usePerpsAdjustMarginData } from './usePerpsAdjustMarginData';
import {
  usePerpsLivePositions,
  usePerpsLiveAccount,
  usePerpsLivePrices,
} from './stream';
import { usePerpsMarkets } from './usePerpsMarkets';

// Mock the dependencies
jest.mock('./stream', () => ({
  usePerpsLivePositions: jest.fn(),
  usePerpsLiveAccount: jest.fn(),
  usePerpsLivePrices: jest.fn(),
}));

jest.mock('./usePerpsMarkets', () => ({
  usePerpsMarkets: jest.fn(),
}));

const mockUsePerpsLivePositions = usePerpsLivePositions as jest.MockedFunction<
  typeof usePerpsLivePositions
>;
const mockUsePerpsLiveAccount = usePerpsLiveAccount as jest.MockedFunction<
  typeof usePerpsLiveAccount
>;
const mockUsePerpsLivePrices = usePerpsLivePrices as jest.MockedFunction<
  typeof usePerpsLivePrices
>;
const mockUsePerpsMarkets = usePerpsMarkets as jest.MockedFunction<
  typeof usePerpsMarkets
>;

describe('usePerpsAdjustMarginData', () => {
  const mockPosition = {
    symbol: 'BTC',
    size: '0.5',
    entryPrice: '100000',
    liquidationPrice: '80000',
    marginUsed: '5000',
    positionValue: '50000',
    unrealizedPnl: '500',
    returnOnEquity: '10',
    leverage: { value: 10, type: 'isolated' as const },
    maxLeverage: 50,
    cumulativeFunding: {
      allTime: '0',
      sinceOpen: '0',
      sinceChange: '0',
    },
    takeProfitCount: 0,
    stopLossCount: 0,
  };

  const mockAccount = {
    spendableBalance: '10000',
    withdrawableBalance: '10000',
    totalBalance: '15000',
    marginUsed: '5000',
    unrealizedPnl: '500',
    returnOnEquity: '10',
  };

  const mockMarkets = [
    {
      symbol: 'BTC',
      name: 'Bitcoin',
      maxLeverage: '50x',
      price: '$100,000',
      change24h: '+$2,500',
      change24hPercent: '2.5%',
      volume: '$1B',
      openInterest: '$500M',
      volumeNumber: 1000000000,
    },
  ];

  beforeEach(() => {
    jest.clearAllMocks();

    mockUsePerpsLivePositions.mockReturnValue({
      positions: [mockPosition],
      isInitialLoading: false,
    });

    mockUsePerpsLiveAccount.mockReturnValue({
      account: mockAccount,
      isInitialLoading: false,
    });

    mockUsePerpsLivePrices.mockReturnValue({
      BTC: {
        price: '100000',
        symbol: 'BTC',
        timestamp: Date.now(),
        isTradable: true,
      },
    });

    mockUsePerpsMarkets.mockReturnValue({
      markets: mockMarkets,
      isLoading: false,
      error: null,
      refresh: jest.fn(),
      isRefreshing: false,
    });
  });

  describe('position lookup', () => {
    it('returns the live position for the given coin', () => {
      const { result } = renderHook(() =>
        usePerpsAdjustMarginData({
          symbol: 'BTC',
          mode: 'remove',
          inputAmount: 0,
        }),
      );

      expect(result.current.position).toEqual(mockPosition);
      expect(result.current.isLoading).toBe(false);
      expect(result.current.hasValidPositionData).toBe(true);
    });

    it('uses the position on the requested venue', () => {
      mockUsePerpsLivePositions.mockReturnValue({
        positions: [
          { ...mockPosition, providerId: 'hyperliquid', marginUsed: '111' },
          { ...mockPosition, providerId: 'lighter', marginUsed: '222' },
        ],
        isInitialLoading: false,
      });

      const { result } = renderHook(() =>
        usePerpsAdjustMarginData({
          symbol: mockPosition.symbol,
          providerId: 'lighter',
          mode: 'remove',
          inputAmount: 0,
        }),
      );

      expect(result.current.position?.providerId).toBe('lighter');
      expect(result.current.position?.marginUsed).toBe('222');
    });

    it('returns null when position is not found', () => {
      const { result } = renderHook(() =>
        usePerpsAdjustMarginData({
          symbol: 'ETH',
          mode: 'remove',
          inputAmount: 0,
        }),
      );

      expect(result.current.position).toBeNull();
    });

    it('accepts a position without a liquidation price', () => {
      mockUsePerpsLivePositions.mockReturnValue({
        positions: [{ ...mockPosition, liquidationPrice: null }],
        isInitialLoading: false,
      });

      const { result } = renderHook(() =>
        usePerpsAdjustMarginData({
          symbol: 'BTC',
          mode: 'remove',
          inputAmount: 0,
        }),
      );

      expect(result.current.hasValidPositionData).toBe(true);
      expect(result.current.currentLiquidationPrice).toBe(0);
    });

    it('returns isLoading true when positions are loading', () => {
      mockUsePerpsLivePositions.mockReturnValue({
        positions: [],
        isInitialLoading: true,
      });

      const { result } = renderHook(() =>
        usePerpsAdjustMarginData({
          symbol: 'BTC',
          mode: 'remove',
          inputAmount: 0,
        }),
      );

      expect(result.current.isLoading).toBe(true);
    });
  });

  describe('margin values', () => {
    it('uses the allocated margin as the current margin when the venue reports it', () => {
      mockUsePerpsLivePositions.mockReturnValue({
        positions: [{ ...mockPosition, allocatedMargin: '5200' }],
        isInitialLoading: false,
      });

      const { result } = renderHook(() =>
        usePerpsAdjustMarginData({
          symbol: 'BTC',
          mode: 'add',
          inputAmount: 0,
        }),
      );

      expect(result.current.currentMargin).toBe(5200);
    });

    it('returns current margin from live position', () => {
      const { result } = renderHook(() =>
        usePerpsAdjustMarginData({
          symbol: 'BTC',
          mode: 'remove',
          inputAmount: 0,
        }),
      );

      expect(result.current.currentMargin).toBe(5000);
    });

    it('returns position value from live position', () => {
      const { result } = renderHook(() =>
        usePerpsAdjustMarginData({
          symbol: 'BTC',
          mode: 'remove',
          inputAmount: 0,
        }),
      );

      expect(result.current.positionValue).toBe(50000);
    });

    it('returns available balance from live account', () => {
      const { result } = renderHook(() =>
        usePerpsAdjustMarginData({
          symbol: 'BTC',
          mode: 'add',
          inputAmount: 0,
        }),
      );

      expect(result.current.spendableBalance).toBe(10000);
    });

    it('uses safe finite values when live numeric data is malformed', () => {
      mockUsePerpsLivePositions.mockReturnValue({
        positions: [
          {
            ...mockPosition,
            marginUsed: 'invalid',
            positionValue: 'Infinity',
            liquidationPrice: 'NaN',
            size: 'invalid',
            entryPrice: 'invalid',
            leverage: { value: Number.NaN, type: 'isolated' },
          },
        ],
        isInitialLoading: false,
      });
      mockUsePerpsLiveAccount.mockReturnValue({
        account: {
          ...mockAccount,
          spendableBalance: 'Infinity',
        },
        isInitialLoading: false,
      });
      mockUsePerpsLivePrices.mockReturnValue({
        BTC: {
          price: 'invalid',
          symbol: 'BTC',
          timestamp: Date.now(),
          isTradable: true,
        },
      });

      const { result } = renderHook(() =>
        usePerpsAdjustMarginData({
          symbol: 'BTC',
          mode: 'add',
          inputAmount: 100,
        }),
      );

      expect(result.current.currentMargin).toBe(0);
      expect(result.current.positionValue).toBe(0);
      expect(result.current.currentLiquidationPrice).toBe(0);
      expect(result.current.currentPrice).toBe(0);
      expect(result.current.spendableBalance).toBe(0);
      expect(result.current.maxAmount).toBe(0);
      expect(Number.isFinite(result.current.positionLeverage)).toBe(true);
      expect(result.current.hasValidPositionData).toBe(false);
    });

    it.each([
      { marginUsed: '0' },
      { marginUsed: '100abc' },
      { positionValue: '0' },
      { size: '0' },
      { entryPrice: 'Infinity' },
      { leverage: { value: 0, type: 'isolated' as const } },
    ])('rejects incomplete authoritative position data: %o', (overrides) => {
      mockUsePerpsLivePositions.mockReturnValue({
        positions: [{ ...mockPosition, ...overrides }],
        isInitialLoading: false,
      });

      const { result } = renderHook(() =>
        usePerpsAdjustMarginData({
          symbol: 'BTC',
          mode: 'add',
          inputAmount: 0,
        }),
      );

      expect(result.current.hasValidPositionData).toBe(false);
    });
  });

  describe('max amount calculation', () => {
    it('returns available balance as max for add mode', () => {
      const { result } = renderHook(() =>
        usePerpsAdjustMarginData({
          symbol: 'BTC',
          mode: 'add',
          inputAmount: 0,
        }),
      );

      expect(result.current.maxAmount).toBe(10000);
      expect(result.current.isAddMode).toBe(true);
    });

    it("limits the add max to the position venue's balance", () => {
      mockUsePerpsLivePositions.mockReturnValue({
        positions: [{ ...mockPosition, providerId: 'lighter' }],
        isInitialLoading: false,
      });
      mockUsePerpsLiveAccount.mockReturnValue({
        account: {
          ...mockAccount,
          spendableBalance: '13000',
          providerStates: {
            hyperliquid: {
              status: 'available',
              providerId: 'hyperliquid',
              state: { ...mockAccount, spendableBalance: '10000' },
            },
            lighter: {
              status: 'available',
              providerId: 'lighter',
              state: { ...mockAccount, spendableBalance: '3000' },
            },
          },
        },
        isInitialLoading: false,
      });

      const { result } = renderHook(() =>
        usePerpsAdjustMarginData({
          symbol: 'BTC',
          providerId: 'lighter',
          mode: 'add',
          inputAmount: 0,
        }),
      );

      expect(result.current.spendableBalance).toBe(3000);
      expect(result.current.maxAmount).toBe(3000);
    });

    it('offers no add max while the position venue has not reported', () => {
      mockUsePerpsLivePositions.mockReturnValue({
        positions: [{ ...mockPosition, providerId: 'lighter' }],
        isInitialLoading: false,
      });
      mockUsePerpsLiveAccount.mockReturnValue({
        account: {
          ...mockAccount,
          providerStates: {
            hyperliquid: {
              status: 'available',
              providerId: 'hyperliquid',
              state: mockAccount,
            },
            lighter: { status: 'pending', providerId: 'lighter' },
          },
        },
        isInitialLoading: false,
      });

      const { result } = renderHook(() =>
        usePerpsAdjustMarginData({
          symbol: 'BTC',
          providerId: 'lighter',
          mode: 'add',
          inputAmount: 0,
        }),
      );

      expect(result.current.maxAmount).toBe(0);
    });

    it('calculates max removable margin for remove mode', () => {
      const { result } = renderHook(() =>
        usePerpsAdjustMarginData({
          symbol: 'BTC',
          mode: 'remove',
          inputAmount: 0,
        }),
      );

      // positionValue = 50000, leverage = 10
      // initialMarginRequired = 50000 / 10 = 5000
      // tenPercentMargin = 50000 * 0.1 = 5000
      // transferMarginRequired = max(5000, 5000) = 5000
      // maxRemovable = 5000 - 5000 = 0
      expect(result.current.maxAmount).toBe(0);
      expect(result.current.isAddMode).toBe(false);
    });

    it('calculates positive max removable when margin exceeds requirement', () => {
      mockUsePerpsLivePositions.mockReturnValue({
        positions: [
          {
            ...mockPosition,
            marginUsed: '8000', // Extra margin
          },
        ],
        isInitialLoading: false,
      });

      const { result } = renderHook(() =>
        usePerpsAdjustMarginData({
          symbol: 'BTC',
          mode: 'remove',
          inputAmount: 0,
        }),
      );

      // marginUsed = 8000
      // transferMarginRequired = 5000 (same as before)
      // priceMoveBuffer = 50000 * 0.01 = 500
      // maxRemovable = 8000 - 5000 - 500 = 2500
      expect(result.current.maxAmount).toBe(2500);
      // The exchange itself accepts up to 8000 - 5000 = 3000
      expect(result.current.exchangeMaxAmount).toBe(3000);
    });
  });

  describe('liquidation price calculation', () => {
    it('returns current liquidation price from live position', () => {
      const { result } = renderHook(() =>
        usePerpsAdjustMarginData({
          symbol: 'BTC',
          mode: 'remove',
          inputAmount: 0,
        }),
      );

      expect(result.current.currentLiquidationPrice).toBe(80000);
    });

    it('calculates new liquidation price when adding margin', () => {
      const { result } = renderHook(() =>
        usePerpsAdjustMarginData({
          symbol: 'BTC',
          mode: 'add',
          inputAmount: 1000,
        }),
      );

      // Uses anchored + delta approach with maintenance margin factor:
      // marginDelta = 1000, positionSize = 0.5, currentLiqPrice = 80000
      // maintenanceMarginRate = 1/(2*50) = 0.01, denominator = 1 - 0.01 = 0.99
      // For long (direction=-1): newLiqPrice = 80000 + (-1 * 1000 / 0.5) / 0.99 ≈ 77979.80
      expect(result.current.newMargin).toBe(6000);
      expect(result.current.newLiquidationPrice).toBeCloseTo(77979.8, 1);
    });

    it('calculates new liquidation price when removing margin', () => {
      mockUsePerpsLivePositions.mockReturnValue({
        positions: [
          {
            ...mockPosition,
            marginUsed: '8000',
          },
        ],
        isInitialLoading: false,
      });

      const { result } = renderHook(() =>
        usePerpsAdjustMarginData({
          symbol: 'BTC',
          mode: 'remove',
          inputAmount: 1000,
        }),
      );

      // Uses anchored + delta approach with maintenance margin factor:
      // marginDelta = -1000 (removing), positionSize = 0.5, currentLiqPrice = 80000
      // maintenanceMarginRate = 1/(2*50) = 0.01, denominator = 0.99
      // For long (direction=-1): newLiqPrice = 80000 + (-1 * -1000 / 0.5) / 0.99 ≈ 82020.20
      expect(result.current.newMargin).toBe(7000);
      expect(result.current.newLiquidationPrice).toBeCloseTo(82020.2, 1);
    });
  });

  describe('liquidation distance calculation', () => {
    it('calculates current liquidation distance as percentage', () => {
      const { result } = renderHook(() =>
        usePerpsAdjustMarginData({
          symbol: 'BTC',
          mode: 'remove',
          inputAmount: 0,
        }),
      );

      // currentPrice = 100000, liquidationPrice = 80000
      // distance = |100000 - 80000| / 100000 * 100 = 20%
      expect(result.current.currentLiquidationDistance).toBe(20);
    });

    it('returns 0 when current price is 0', () => {
      mockUsePerpsLivePrices.mockReturnValue({
        BTC: {
          price: '0',
          symbol: 'BTC',
          timestamp: Date.now(),
          isTradable: true,
        },
      });

      const { result } = renderHook(() =>
        usePerpsAdjustMarginData({
          symbol: 'BTC',
          mode: 'remove',
          inputAmount: 0,
        }),
      );

      expect(result.current.currentLiquidationDistance).toBe(0);
    });
  });

  describe('24h percent change', () => {
    it('parses the percent change from the live price', () => {
      mockUsePerpsLivePrices.mockReturnValue({
        BTC: {
          price: '100000',
          percentChange24h: '-2.35',
          symbol: 'BTC',
          timestamp: Date.now(),
          isTradable: true,
        },
      });

      const { result } = renderHook(() =>
        usePerpsAdjustMarginData({
          symbol: 'BTC',
          mode: 'add',
          inputAmount: 0,
        }),
      );

      expect(result.current.percentChange24h).toBe(-2.35);
    });

    it.each([
      { percentChange24h: undefined, label: 'missing' },
      { percentChange24h: '', label: 'empty' },
      { percentChange24h: 'abc', label: 'malformed' },
    ])(
      'returns null when the percent change is $label',
      ({ percentChange24h }) => {
        mockUsePerpsLivePrices.mockReturnValue({
          BTC: {
            price: '100000',
            percentChange24h,
            symbol: 'BTC',
            timestamp: Date.now(),
            isTradable: true,
          },
        });

        const { result } = renderHook(() =>
          usePerpsAdjustMarginData({
            symbol: 'BTC',
            mode: 'add',
            inputAmount: 0,
          }),
        );

        expect(result.current.percentChange24h).toBeNull();
      },
    );

    it('returns null when there is no live price for the symbol', () => {
      mockUsePerpsLivePrices.mockReturnValue({});

      const { result } = renderHook(() =>
        usePerpsAdjustMarginData({
          symbol: 'BTC',
          mode: 'add',
          inputAmount: 0,
        }),
      );

      expect(result.current.percentChange24h).toBeNull();
    });
  });

  describe('mode handling', () => {
    it('correctly identifies add mode', () => {
      const { result } = renderHook(() =>
        usePerpsAdjustMarginData({
          symbol: 'BTC',
          mode: 'add',
          inputAmount: 0,
        }),
      );

      expect(result.current.isAddMode).toBe(true);
    });

    it('correctly identifies remove mode', () => {
      const { result } = renderHook(() =>
        usePerpsAdjustMarginData({
          symbol: 'BTC',
          mode: 'remove',
          inputAmount: 0,
        }),
      );

      expect(result.current.isAddMode).toBe(false);
    });
  });

  describe('leverage handling', () => {
    it('uses position leverage when available', () => {
      const { result } = renderHook(() =>
        usePerpsAdjustMarginData({
          symbol: 'BTC',
          mode: 'remove',
          inputAmount: 0,
        }),
      );

      expect(result.current.positionLeverage).toBe(10);
    });

    it('falls back to market max leverage when position leverage value is 0', () => {
      mockUsePerpsLivePositions.mockReturnValue({
        positions: [
          {
            ...mockPosition,
            leverage: { value: 0, type: 'cross' as const },
          },
        ],
        isInitialLoading: false,
      });
      mockUsePerpsMarkets.mockReturnValue({
        markets: [{ ...mockMarkets[0], maxLeverage: '25x' }],
        isLoading: false,
        error: null,
        refresh: jest.fn(),
        isRefreshing: false,
      });

      const { result } = renderHook(() =>
        usePerpsAdjustMarginData({
          symbol: 'BTC',
          mode: 'remove',
          inputAmount: 0,
        }),
      );

      expect(result.current.positionLeverage).toBe(25);
    });

    it("prefers the position venue's market over an untagged row", () => {
      mockUsePerpsLivePositions.mockReturnValue({
        positions: [
          {
            ...mockPosition,
            providerId: 'lighter',
            leverage: { value: 0, type: 'cross' as const },
          },
        ],
        isInitialLoading: false,
      });
      mockUsePerpsMarkets.mockReturnValue({
        markets: [
          { ...mockMarkets[0], maxLeverage: '40x' },
          { ...mockMarkets[0], providerId: 'lighter', maxLeverage: '20x' },
        ],
        isLoading: false,
        error: null,
        refresh: jest.fn(),
        isRefreshing: false,
      });

      const { result } = renderHook(() =>
        usePerpsAdjustMarginData({
          symbol: 'BTC',
          providerId: 'lighter',
          mode: 'remove',
          inputAmount: 0,
        }),
      );

      expect(result.current.positionLeverage).toBe(20);
    });

    it('uses an untagged market when the venue has no row of its own', () => {
      mockUsePerpsLivePositions.mockReturnValue({
        positions: [
          {
            ...mockPosition,
            providerId: 'lighter',
            leverage: { value: 0, type: 'cross' as const },
          },
        ],
        isInitialLoading: false,
      });
      mockUsePerpsMarkets.mockReturnValue({
        markets: [
          { ...mockMarkets[0], providerId: 'hyperliquid', maxLeverage: '40x' },
          { ...mockMarkets[0], maxLeverage: '30x' },
        ],
        isLoading: false,
        error: null,
        refresh: jest.fn(),
        isRefreshing: false,
      });

      const { result } = renderHook(() =>
        usePerpsAdjustMarginData({
          symbol: 'BTC',
          providerId: 'lighter',
          mode: 'remove',
          inputAmount: 0,
        }),
      );

      expect(result.current.positionLeverage).toBe(30);
    });

    it("falls back to the position venue's market from the full catalog", () => {
      mockUsePerpsLivePositions.mockReturnValue({
        positions: [
          {
            ...mockPosition,
            providerId: 'lighter',
            leverage: { value: 0, type: 'cross' as const },
          },
        ],
        isInitialLoading: false,
      });
      mockUsePerpsMarkets.mockReturnValue({
        markets: [
          { ...mockMarkets[0], providerId: 'hyperliquid', maxLeverage: '40x' },
          { ...mockMarkets[0], providerId: 'lighter', maxLeverage: '20x' },
        ],
        isLoading: false,
        error: null,
        refresh: jest.fn(),
        isRefreshing: false,
      });

      const { result } = renderHook(() =>
        usePerpsAdjustMarginData({
          symbol: 'BTC',
          providerId: 'lighter',
          mode: 'remove',
          inputAmount: 0,
        }),
      );

      expect(mockUsePerpsMarkets).toHaveBeenCalledWith({ fullCatalog: true });
      expect(result.current.positionLeverage).toBe(20);
    });
  });
});
