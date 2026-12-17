import { createDeferredPromise } from '@metamask/utils';
import { buildVenueSymbolKey } from '../providers/venueKeys';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import { usePerpsCloseAllCalculations } from './usePerpsCloseAllCalculations';
import { CLOSE_ALL_FEE_QUOTE_REFRESH_MS } from '../constants/perpsConfig';
import Engine from '../../../../core/Engine';
import {
  BASIS_POINTS_DIVISOR,
  BUILDER_FEE_CONFIG,
  type Position,
  type FeeCalculationResult,
  type PerpsFeeSource,
} from '@metamask/perps-controller';
import {
  applyFeeResolution,
  resolveSubscriptionWaiverRate,
} from '@metamask/perps-controller/utils/subscriptionFeeWaiver';
import type { EstimatedPointsDto } from '../../../../core/Engine/controllers/rewards-controller/types';
import { selectSelectedAccountGroupEvmInternalAccount } from '../../../../selectors/multichainAccounts/accountTreeController';
import { selectChainId } from '../../../../selectors/networkController';
import { selectPerpsCrossMarginEnabledFlag } from '../selectors/featureFlags';
import {
  selectPerpsNetwork,
  selectPerpsProvider,
} from '../selectors/perpsController';

/**
 * Note: This test file contains act() warnings from React Testing Library.
 * These warnings occur because the hook uses useEffect with async operations
 * that trigger state updates. The tests properly use waitFor() to handle
 * async behavior, and all assertions pass. This is expected behavior for
 * hooks that perform calculations asynchronously in response to prop changes.
 */

// Mock dependencies
jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
}));

jest.mock('../../../../core/Engine', () => ({
  context: {
    PerpsController: {
      calculateFees: jest.fn(),
    },
    RewardsController: {
      estimatePoints: jest.fn(),
      getPerpsDiscountForAccount: jest.fn(),
    },
  },
}));

const mockUseSelector = useSelector as jest.MockedFunction<typeof useSelector>;

const TEST_ADDRESS = '0x1234567890123456789012345678901234567890';

/** Answer each selector the hook reads by identity, not by call order. */
const mockSelectors = ({
  account = { address: TEST_ADDRESS },
  chainId = '0xa4b1',
  provider = 'hyperliquid',
  network = 'mainnet',
  crossMarginEnabled = false,
}: {
  account?: { address: string } | null;
  chainId?: string | null;
  provider?: string;
  network?: string;
  crossMarginEnabled?: boolean;
} = {}) => {
  mockUseSelector.mockImplementation((selector) => {
    if (selector === selectSelectedAccountGroupEvmInternalAccount) {
      return account;
    }
    if (selector === selectChainId) {
      return chainId;
    }
    if (selector === selectPerpsNetwork) return network;
    if (selector === selectPerpsProvider) {
      return provider;
    }
    if (selector === selectPerpsCrossMarginEnabledFlag) {
      return crossMarginEnabled;
    }
    return undefined;
  });
};

// Test data helpers
const createMockPosition = (overrides: Partial<Position> = {}): Position => ({
  symbol: 'BTC',
  size: '0.5',
  entryPrice: '50000',
  positionValue: '25000',
  unrealizedPnl: '100',
  marginUsed: '1000',
  leverage: { type: 'cross', value: 25 },
  liquidationPrice: '48000',
  maxLeverage: 50,
  returnOnEquity: '10',
  cumulativeFunding: {
    allTime: '0',
    sinceOpen: '0',
    sinceChange: '0',
  },
  takeProfitPrice: undefined,
  stopLossPrice: undefined,
  takeProfitCount: 0,
  stopLossCount: 0,
  ...overrides,
});

const createMockFeeResult = (
  overrides: Partial<FeeCalculationResult> = {},
): FeeCalculationResult => ({
  feeRate: 0.011,
  feeAmount: 275,
  protocolFeeRate: 0.001,
  protocolFeeAmount: 25,
  metamaskFeeRate: 0.01,
  metamaskFeeAmount: 250,
  ...overrides,
});

const createMockPointsResult = (
  overrides: Partial<EstimatedPointsDto> = {},
): EstimatedPointsDto => ({
  pointsEstimate: 100,
  bonusBips: 1000,
  ...overrides,
});

describe('usePerpsCloseAllCalculations', () => {
  const mockCalculateFees = Engine.context.PerpsController
    .calculateFees as jest.Mock;
  const mockEstimatePoints = Engine.context.RewardsController
    .estimatePoints as jest.Mock;
  const mockGetPerpsDiscount = Engine.context.RewardsController
    .getPerpsDiscountForAccount as jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();

    mockSelectors();

    // Setup default Engine mock responses
    mockCalculateFees.mockResolvedValue(createMockFeeResult());
    mockEstimatePoints.mockResolvedValue(createMockPointsResult());
    mockGetPerpsDiscount.mockResolvedValue(0); // Default: no discount
  });

  it('uses Core resolved close fees without applying a second account discount', async () => {
    mockCalculateFees.mockResolvedValue({
      ...createMockFeeResult(),
      feeAmount: 0.7,
      protocolFeeAmount: 0.45,
      metamaskFeeAmount: 0.25,
      metamaskFeeRate: 0.00025,
      protocolFeeRate: 0.00045,
      feeRate: 0.0007,
      feeSource: 'grant',
      metamaskFeeDiscountBips: 7500,
      undiscountedMetamaskFeeRate: BUILDER_FEE_CONFIG.MaxFeeDecimal,
    });
    const positions = [createMockPosition()];
    const { result } = renderHook(() =>
      usePerpsCloseAllCalculations({
        positions,
        priceData: { BTC: { price: '50000' } },
      }),
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    // Core fee: closed notional (0.5 × 50,000) at the quoted rate.
    expect(result.current.totalFees).toBeCloseTo(17.5);
    expect(result.current.avgFeeDiscountPercentage).toBe(75);
    expect(result.current.feeDiscountKind).toBe('promotional');
    expect(mockGetPerpsDiscount).not.toHaveBeenCalled();
  });

  it('retains grant attribution when the builder fee is fully waived', async () => {
    mockCalculateFees.mockResolvedValue({
      feeAmount: 0,
      protocolFeeAmount: 0,
      metamaskFeeAmount: 0,
      metamaskFeeRate: 0,
      protocolFeeRate: 0,
      feeRate: 0,
      feeSource: 'grant',
      chargesMetamaskBuilderFee: true,
      metamaskFeeDiscountBips: 10000,
      undiscountedMetamaskFeeRate: BUILDER_FEE_CONFIG.MaxFeeDecimal,
    });
    const positions = [createMockPosition()];
    const { result } = renderHook(() =>
      usePerpsCloseAllCalculations({
        positions,
        priceData: { BTC: { price: '50000' } },
      }),
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.totalFees).toBe(0);
    expect(result.current.originalTotalFees).toBe(25);
    expect(result.current.avgFeeDiscountPercentage).toBe(100);
    expect(result.current.feeDiscountKind).toBe('promotional');
    expect(mockEstimatePoints).toHaveBeenCalledWith(
      expect.objectContaining({
        activityContext: {
          perpsContext: [
            { type: 'CLOSE_POSITION', usdFeeValue: '0', coin: 'BTC' },
          ],
        },
      }),
    );
  });

  it('uses generic presentation for mixed grant and VIP close fees', async () => {
    mockCalculateFees.mockImplementation(
      async ({ symbol }: { symbol: string }) => ({
        ...createMockFeeResult(),
        feeAmount: 0.7,
        protocolFeeAmount: 0.45,
        metamaskFeeAmount: 0.25,
        metamaskFeeRate: 0.00025,
        protocolFeeRate: 0.00045,
        feeRate: 0.0007,
        feeSource: symbol === 'BTC' ? 'grant' : 'rewards',
        metamaskFeeDiscountBips: 7500,
        undiscountedMetamaskFeeRate: BUILDER_FEE_CONFIG.MaxFeeDecimal,
      }),
    );
    const positions = [
      createMockPosition({ symbol: 'BTC' }),
      createMockPosition({ symbol: 'ETH' }),
    ];
    const { result } = renderHook(() =>
      usePerpsCloseAllCalculations({ positions, priceData: {} }),
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.avgFeeDiscountPercentage).toBe(75);
    expect(result.current.feeDiscountKind).toBe('generic');
    expect(result.current.feeSource).toBeUndefined();
  });

  it('attributes a mixed grant and default summary to the grant discount', async () => {
    mockCalculateFees.mockImplementation(
      async ({ symbol }: { symbol: string }) => {
        const isGrant = symbol === 'BTC';
        const metamaskFeeRate = isGrant ? 0.00025 : 0.001;
        return {
          ...createMockFeeResult(),
          feeAmount: metamaskFeeRate + 0.00045,
          protocolFeeAmount: 0.00045,
          metamaskFeeAmount: metamaskFeeRate,
          metamaskFeeRate,
          protocolFeeRate: 0.00045,
          feeRate: metamaskFeeRate + 0.00045,
          feeSource: isGrant ? 'grant' : 'default',
          metamaskFeeDiscountBips: isGrant ? 7500 : 0,
          undiscountedMetamaskFeeRate: BUILDER_FEE_CONFIG.MaxFeeDecimal,
        };
      },
    );
    const positions = [
      createMockPosition({ symbol: 'BTC' }),
      createMockPosition({ symbol: 'ETH' }),
    ];
    const { result } = renderHook(() =>
      usePerpsCloseAllCalculations({ positions, priceData: {} }),
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.feeDiscountKind).toBe('promotional');
    expect(result.current.feeSource).toBe('grant');
  });

  describe('Initial State', () => {
    it('returns zero values for empty positions array', () => {
      // Arrange
      const positions: Position[] = [];
      const priceData = {};

      // Act
      const { result } = renderHook(() =>
        usePerpsCloseAllCalculations({ positions, priceData }),
      );

      // Assert
      expect(result.current.totalMargin).toBe(0);
      expect(result.current.totalPnl).toBe(0);
      expect(result.current.totalFees).toBe(0);
      expect(result.current.receiveAmount).toBe(0);
      expect(result.current.totalEstimatedPoints).toBeUndefined();
      expect(result.current.avgFeeDiscountPercentage).toBeUndefined();
      expect(result.current.feeSource).toBeUndefined();
      expect(result.current.avgBonusBips).toBeUndefined();
      expect(result.current.avgMetamaskFeeRate).toBeUndefined();
      expect(result.current.avgProtocolFeeRate).toBeUndefined();
      expect(result.current.isLoading).toBe(false);
      expect(result.current.hasError).toBe(false);
      expect(result.current.shouldShowRewards).toBe(false);
    });

    it('initializes loading state correctly', () => {
      // Arrange
      const positions = [createMockPosition()];
      const priceData = { BTC: { price: '51000' } };

      // Act
      const { result } = renderHook(() =>
        usePerpsCloseAllCalculations({ positions, priceData }),
      );

      // Assert - Should start calculating
      expect(result.current.isLoading).toBe(true);
    });

    it('quotes each position on its own venue', async () => {
      // Arrange
      const positions: Position[] = [
        {
          ...createMockPosition({ symbol: 'ETH', size: '0.5' }),
          providerId: 'lighter',
        },
      ];

      // Act
      renderHook(() =>
        usePerpsCloseAllCalculations({ positions, priceData: {} }),
      );

      // Assert
      await waitFor(() => {
        expect(mockCalculateFees).toHaveBeenCalledWith({
          orderType: 'market',
          isMaker: false,
          amount: (0.5 * 50000).toString(),
          symbol: 'ETH',
          providerId: 'lighter',
        });
      });
    });

    it.each(['size', 'account', 'perps network'])(
      'discards the old quote when the %s changes on the same symbol',
      async (change) => {
        const original = createMockPosition();
        const prices = { BTC: { price: '50000' } };
        const oldQuote = createDeferredPromise<FeeCalculationResult>();
        const newQuote = createDeferredPromise<FeeCalculationResult>();
        mockCalculateFees
          .mockReturnValueOnce(oldQuote.promise)
          .mockReturnValueOnce(newQuote.promise);
        const { result, rerender } = renderHook(
          ({ leg }) =>
            usePerpsCloseAllCalculations({
              positions: [leg],
              priceData: prices,
            }),
          { initialProps: { leg: original } },
        );
        if (change === 'account')
          mockSelectors({
            account: { address: '0x0000000000000000000000000000000000000002' },
          });
        if (change === 'perps network') mockSelectors({ network: 'testnet' });
        rerender({
          leg: change === 'size' ? { ...original, size: '1' } : original,
        });
        await act(async () => oldQuote.resolve(createMockFeeResult()));
        expect(result.current.isLoading).toBe(true);
        expect(result.current.totalFees).toBeUndefined();
        await act(async () =>
          newQuote.resolve(createMockFeeResult({ feeRate: 0.001 })),
        );
        expect(result.current.totalFees).toBe(change === 'size' ? 50 : 25);
      },
    );

    it('goes back to loading when the selected exchange changes the positions', async () => {
      // Arrange
      const hyperliquidPosition: Position = {
        ...createMockPosition({ symbol: 'ETH' }),
        providerId: 'hyperliquid',
      };
      const lighterPosition: Position = {
        ...createMockPosition({ symbol: 'ETH' }),
        providerId: 'lighter',
      };
      const priceData = { ETH: { price: '2500' } };
      const { result, rerender } = renderHook(
        ({ positions }: { positions: Position[] }) =>
          usePerpsCloseAllCalculations({ positions, priceData }),
        { initialProps: { positions: [hyperliquidPosition] } },
      );
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      // Act — the next exchange's quote stays pending
      mockCalculateFees.mockReturnValue(new Promise(() => undefined));
      rerender({ positions: [lighterPosition] });

      // Assert — the other exchange's quote is not presented as current
      expect(result.current.isLoading).toBe(true);
      expect(result.current.totalFees).toBeUndefined();
    });
  });

  describe('Close totals from Core estimateCloseReceive', () => {
    // Reference rows: a winning cross long returns its margin without the PnL,
    // since cross margin never holds it; an isolated short's margin already
    // holds its PnL, so it is taken out before the PnL at the close price is
    // added back.
    const crossLong = createMockPosition({
      symbol: 'BTC',
      size: '0.5',
      entryPrice: '50000',
      marginUsed: '1000',
      unrealizedPnl: '500',
      leverage: { type: 'cross', value: 25 },
    });
    const isolatedShort = createMockPosition({
      symbol: 'ETH',
      size: '-0.2',
      entryPrice: '3000',
      marginUsed: '250',
      unrealizedPnl: '-20',
      leverage: { type: 'isolated', value: 3 },
    });
    const livePrices = {
      BTC: { price: '51000' },
      ETH: { price: '3100' },
    };
    // Stable references: the hook recalculates whenever its inputs change, so
    // arrays built inside the render callback would retrigger it every render.
    const crossLongOnly = [crossLong];
    const crossAndIsolated = [crossLong, isolatedShort];
    const btcPriceOnly = { BTC: { price: '51000' } };

    beforeEach(() => {
      mockSelectors({ crossMarginEnabled: true });
      mockCalculateFees.mockResolvedValue(
        createMockFeeResult({ feeRate: 0.00145 }),
      );
    });

    it('keeps a cross position margin with its PnL while the flag is off', async () => {
      mockSelectors();

      const { result } = renderHook(() =>
        usePerpsCloseAllCalculations({
          positions: crossLongOnly,
          priceData: livePrices,
        }),
      );

      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.totalMargin).toBe(1500);
      expect(result.current.summaryMarginMode).toBeUndefined();
    });

    it('returns a winning cross position margin without its PnL', async () => {
      const { result } = renderHook(() =>
        usePerpsCloseAllCalculations({
          positions: crossLongOnly,
          priceData: livePrices,
        }),
      );

      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.totalMargin).toBe(1000);
      expect(result.current.summaryMarginMode).toBe('cross');
      expect(result.current.totalPnl).toBe(500);
      expect(result.current.totalFees).toBeCloseTo(36.975);
      expect(result.current.receiveAmount).toBe(1463.02);
    });

    it('excludes P&L from every margin once any position is cross, so the rows add up to receive', async () => {
      const { result } = renderHook(() =>
        usePerpsCloseAllCalculations({
          positions: crossAndIsolated,
          priceData: livePrices,
        }),
      );

      await waitFor(() => expect(result.current.isLoading).toBe(false));
      // 1000 cross + (250 - -20) isolated
      expect(result.current.totalMargin).toBe(1270);
      expect(result.current.summaryMarginMode).toBe('cross');
      expect(result.current.totalPnl).toBe(480);
      expect(result.current.totalFees).toBeCloseTo(37.874);
      expect(result.current.receiveAmount).toBeCloseTo(1712.12, 10);
      const { totalMargin, totalPnl, totalFees, receiveAmount } =
        result.current;
      expect(
        (totalMargin ?? 0) + (totalPnl ?? 0) - (totalFees ?? 0),
      ).toBeCloseTo(receiveAmount ?? 0, 1);
    });

    it('leaves the price-dependent totals unknown while a position has no live price', async () => {
      const { result } = renderHook(() =>
        usePerpsCloseAllCalculations({
          positions: crossAndIsolated,
          priceData: btcPriceOnly,
        }),
      );

      await waitFor(() => expect(result.current.isLoading).toBe(false));
      // Margin shows the placeholder with the other totals, so the summary
      // never pairs a figure with unknown P&L.
      expect(result.current.totalMargin).toBeUndefined();
      expect(result.current.totalPnl).toBeUndefined();
      expect(result.current.totalFees).toBeUndefined();
      expect(result.current.receiveAmount).toBeUndefined();
    });

    it('leaves the fee and receive unknown until the fee rate is quoted', () => {
      mockCalculateFees.mockReturnValue(new Promise(() => undefined));

      const { result, unmount } = renderHook(() =>
        usePerpsCloseAllCalculations({
          positions: crossLongOnly,
          priceData: livePrices,
        }),
      );

      expect(result.current.totalMargin).toBe(1000);
      expect(result.current.totalFees).toBeUndefined();
      expect(result.current.receiveAmount).toBeUndefined();
      unmount();
    });
  });

  describe('Fee Calculation', () => {
    it('uses the position snapshot notional for the builder rate and live price for the fee', async () => {
      // Arrange
      const positions = [
        createMockPosition({
          symbol: 'BTC',
          size: '0.5',
          entryPrice: '50000',
        }),
      ];
      const priceData = { BTC: { price: '52000' } };
      mockCalculateFees.mockResolvedValue(
        createMockFeeResult({
          feeAmount: 286, // Base total (before discount calculation)
          metamaskFeeAmount: 261, // MetaMask component
          protocolFeeAmount: 25, // Protocol component
        }),
      );

      // Act
      const { result } = renderHook(() =>
        usePerpsCloseAllCalculations({ positions, priceData }),
      );

      // Assert
      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
      expect(mockCalculateFees).toHaveBeenCalledWith({
        orderType: 'market',
        isMaker: false,
        amount: '25000', // Matches the notional used by Core's batch submit path
        symbol: 'BTC',
      });
      // Total recalculated from components (no discount): 261 + 25 = 286
      expect(result.current.totalFees).toBe(286);
    });

    it('still requests the venue rate when a live mark is unavailable', async () => {
      // Arrange
      const positions = [
        createMockPosition({
          symbol: 'BTC',
          size: '0.5',
          entryPrice: '50000',
        }),
      ];
      const priceData = {}; // No price data

      // Act
      const { result } = renderHook(() =>
        usePerpsCloseAllCalculations({ positions, priceData }),
      );

      // Assert
      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
      expect(mockCalculateFees).toHaveBeenCalledWith({
        orderType: 'market',
        isMaker: false,
        amount: '25000',
        symbol: 'BTC',
      });
    });

    it('aggregates fees across multiple positions', async () => {
      // Arrange
      const positions = [
        createMockPosition({ symbol: 'BTC', size: '0.5' }),
        createMockPosition({ symbol: 'ETH', size: '10' }),
      ];
      const priceData = {
        BTC: { price: '52000' },
        ETH: { price: '3000' },
      };
      mockCalculateFees
        .mockResolvedValueOnce(
          createMockFeeResult({
            feeAmount: 286,
            metamaskFeeAmount: 261,
            protocolFeeAmount: 25,
          }),
        )
        .mockResolvedValueOnce(
          createMockFeeResult({
            feeAmount: 330,
            metamaskFeeAmount: 305,
            protocolFeeAmount: 25,
          }),
        );

      // Act
      const { result } = renderHook(() =>
        usePerpsCloseAllCalculations({ positions, priceData }),
      );

      // Assert
      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
      // Total recalculated from components: (261+25) + (305+25) = 616
      expect(result.current.totalFees).toBe(616);
    });

    it('prices two $800 legs against one $1,000 venue allowance', async () => {
      const batch = ['BTC', 'ETH'].map((symbol) =>
        createMockPosition({
          symbol,
          size: '1',
          positionValue: '800',
          entryPrice: '800',
          providerId: 'hyperliquid',
        }),
      );
      const priceData = Object.fromEntries(
        batch.map((leg) => [
          buildVenueSymbolKey(leg.symbol, leg.providerId),
          { price: '800' },
        ]),
      );
      mockCalculateFees.mockImplementation(async ({ amount, symbol }) => {
        const subscription = {
          eligible: true,
          reason: 'eligible' as const,
          remainingNotionalUsd: 1000,
        };
        const { feeBips } = resolveSubscriptionWaiverRate({
          status: subscription,
          maxFeeBips: 10,
          orderNotionalUsd: Number(amount),
        });
        const protocolFeeRate = symbol === 'BTC' ? 0.0002 : 0.0004;
        return Promise.resolve(
          applyFeeResolution({
            fees: {
              protocolFeeRate,
              protocolFeeAmount: protocolFeeRate * Number(amount),
              metamaskFeeRate: 0.001,
            },
            resolution: {
              source: 'subscription',
              feeBips,
              discountBips: (1 - feeBips / 10) * 10000,
              subscription,
            },
            amount,
            chargesBuilderFee: true,
          }),
        );
      });
      const { result } = renderHook(() =>
        usePerpsCloseAllCalculations({ positions: batch, priceData }),
      );
      // 3.75 builder bps floors to 3.7 on the wire. Protocol rates are leg-specific.
      await waitFor(() =>
        expect(result.current.totalFees).toBeCloseTo(1.072, 6),
      );
      const [btc, eth] =
        mockEstimatePoints.mock.calls[0][0].activityContext.perpsContext;
      expect(Number(btc.usdFeeValue)).toBeCloseTo(0.456, 8);
      expect(Number(eth.usdFeeValue)).toBeCloseTo(0.616, 8);
    });

    it('refreshes a settled waiver rate when marks cross the allowance without changing targets', async () => {
      jest.useFakeTimers();
      try {
        const subscription = {
          eligible: true,
          reason: 'eligible' as const,
          remainingNotionalUsd: 1000,
        };
        mockCalculateFees.mockImplementation(async ({ amount }) => {
          const { feeBips } = resolveSubscriptionWaiverRate({
            status: subscription,
            maxFeeBips: 10,
            orderNotionalUsd: Number(amount),
          });
          return applyFeeResolution({
            fees: {
              protocolFeeRate: 0.00045,
              protocolFeeAmount: 0.00045 * Number(amount),
              metamaskFeeRate: 0.001,
            },
            resolution: {
              source: 'subscription',
              feeBips,
              discountBips: (1 - feeBips / 10) * 10000,
              subscription,
            },
            amount,
            chargesBuilderFee: true,
          });
        });
        const leg = (value: string) =>
          createMockPosition({
            symbol: 'BTC',
            size: '1',
            entryPrice: value,
            positionValue: value,
          });
        const prices = (value: string) => ({ BTC: { price: value } });
        mockEstimatePoints
          .mockResolvedValueOnce(createMockPointsResult({ pointsEstimate: 50 }))
          .mockResolvedValueOnce(
            createMockPointsResult({ pointsEstimate: 120 }),
          );
        const flush = async () => {
          await act(async () => {
            for (let i = 0; i < 12; i += 1) {
              await Promise.resolve();
            }
          });
        };
        const { result, rerender, unmount } = renderHook(
          ({ positions, priceData }) =>
            usePerpsCloseAllCalculations({ positions, priceData }),
          {
            initialProps: {
              positions: [leg('950')],
              priceData: prices('950'),
            },
          },
        );
        await flush();
        expect(result.current.isLoading).toBe(false);
        expect(result.current.avgMetamaskFeeRate).toBe(0);
        expect(result.current.totalEstimatedPoints).toBe(50);
        expect(mockCalculateFees).toHaveBeenCalledWith(
          expect.objectContaining({ amount: '950' }),
        );

        // The same position marks up to $1,100, above the $1,000 allowance.
        rerender({ positions: [leg('1100')], priceData: prices('1100') });
        await flush();
        // A tick does not restart the settled quote or skip the allowance check.
        expect(result.current.isLoading).toBe(false);
        expect(result.current.avgMetamaskFeeRate).toBe(0);

        await act(async () => {
          jest.advanceTimersByTime(CLOSE_ALL_FEE_QUOTE_REFRESH_MS);
        });
        await flush();
        expect(mockCalculateFees).toHaveBeenCalledWith(
          expect.objectContaining({ amount: '1100' }),
        );
        expect(result.current.avgMetamaskFeeRate).toBeGreaterThan(0);
        expect(result.current.isLoading).toBe(false);
        // Points were priced from the waived fee, so the refresh re-estimates
        // them against the charged fee instead of reusing stale points.
        expect(mockEstimatePoints).toHaveBeenCalledTimes(2);
        expect(
          Number(
            mockEstimatePoints.mock.calls[1][0].activityContext.perpsContext[0]
              .usdFeeValue,
          ),
        ).toBeGreaterThan(0);
        expect(result.current.totalEstimatedPoints).toBe(120);
        unmount();
      } finally {
        jest.useRealTimers();
      }
    });

    it('handles fee calculation errors gracefully', async () => {
      // Arrange
      const positions = [createMockPosition()];
      const priceData = { BTC: { price: '51000' } };
      mockCalculateFees.mockRejectedValue(new Error('Fee calculation failed'));

      // Act
      const { result } = renderHook(() =>
        usePerpsCloseAllCalculations({ positions, priceData }),
      );

      // Assert
      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
      expect(result.current.hasError).toBe(true);
      // A fee that could not be quoted stays unknown rather than 0.
      expect(result.current.totalFees).toBeUndefined();
      expect(result.current.receiveAmount).toBeUndefined();
    });

    it('does not poll for fee refreshes after the initial quote failed', async () => {
      jest.useFakeTimers();
      try {
        const positions = [createMockPosition()];
        const priceData = { BTC: { price: '51000' } };
        mockCalculateFees.mockRejectedValue(
          new Error('Fee calculation failed'),
        );
        const { result, unmount } = renderHook(() =>
          usePerpsCloseAllCalculations({ positions, priceData }),
        );
        await act(async () => {
          for (let i = 0; i < 12; i += 1) {
            await Promise.resolve();
          }
        });
        expect(result.current.hasError).toBe(true);
        expect(mockCalculateFees).toHaveBeenCalledTimes(1);

        await act(async () => {
          jest.advanceTimersByTime(CLOSE_ALL_FEE_QUOTE_REFRESH_MS * 3);
          for (let i = 0; i < 12; i += 1) {
            await Promise.resolve();
          }
        });
        // A failed quote keeps its error instead of polling against the venue.
        expect(mockCalculateFees).toHaveBeenCalledTimes(1);
        expect(result.current.hasError).toBe(true);
        unmount();
      } finally {
        jest.useRealTimers();
      }
    });

    it('omits aggregate discount attribution when one fee calculation fails', async () => {
      // Arrange
      const positions = [
        createMockPosition({ symbol: 'BTC' }),
        createMockPosition({ symbol: 'ETH' }),
      ];
      const priceData = {
        BTC: { price: '51000' },
        ETH: { price: '3000' },
      };
      mockCalculateFees
        .mockResolvedValueOnce(
          createMockFeeResult({
            feeRate: 0.0007,
            feeAmount: 17.85,
            protocolFeeRate: 0.00045,
            protocolFeeAmount: 11.475,
            metamaskFeeRate: 0.00025,
            metamaskFeeAmount: 6.375,
            chargesMetamaskBuilderFee: true,
            feeSource: 'grant',
            metamaskFeeDiscountBips: 7500,
            undiscountedMetamaskFeeRate: BUILDER_FEE_CONFIG.MaxFeeDecimal,
          }),
        )
        .mockRejectedValueOnce(new Error('Fee calculation failed'));

      // Act
      const { result } = renderHook(() =>
        usePerpsCloseAllCalculations({ positions, priceData }),
      );

      // Assert
      await waitFor(() => {
        expect(result.current.hasError).toBe(true);
      });
      // One position's fee is unknown, so the total is too.
      expect(result.current.totalFees).toBeUndefined();
      expect(result.current.originalTotalFees).toBeUndefined();
      expect(result.current.avgOriginalMetamaskFeeRate).toBeUndefined();
      expect(result.current.avgFeeDiscountPercentage).toBeUndefined();
      expect(result.current.feeSource).toBeUndefined();
      expect(result.current.feeDiscountKind).toBeUndefined();
    });

    it('withholds aggregate discount and points when a fee quote is incomplete', async () => {
      // Arrange
      const positions = [
        createMockPosition({ symbol: 'BTC' }),
        createMockPosition({ symbol: 'ETH' }),
      ];
      const priceData = {
        BTC: { price: '51000' },
        ETH: { price: '3000' },
      };
      mockCalculateFees
        .mockResolvedValueOnce(
          createMockFeeResult({
            feeRate: 0.0007,
            feeAmount: 17.85,
            protocolFeeRate: 0.00045,
            protocolFeeAmount: 11.475,
            metamaskFeeRate: 0.00025,
            metamaskFeeAmount: 6.375,
            chargesMetamaskBuilderFee: true,
            feeSource: 'grant',
            metamaskFeeDiscountBips: 7500,
            undiscountedMetamaskFeeRate: BUILDER_FEE_CONFIG.MaxFeeDecimal,
          }),
        )
        .mockResolvedValueOnce({
          feeSource: 'grant',
          metamaskFeeRate: undefined,
          protocolFeeRate: undefined,
        });

      // Act
      const { result } = renderHook(() =>
        usePerpsCloseAllCalculations({ positions, priceData }),
      );

      // Assert
      await waitFor(() => expect(result.current.isLoading).toBe(false));
      // One position's fee is unknown, so the total is too.
      expect(result.current.totalFees).toBeUndefined();
      expect(result.current.originalTotalFees).toBeUndefined();
      expect(result.current.avgOriginalMetamaskFeeRate).toBeUndefined();
      expect(result.current.avgFeeDiscountPercentage).toBeUndefined();
      expect(result.current.feeSource).toBeUndefined();
      expect(result.current.feeDiscountKind).toBeUndefined();
      expect(result.current.totalEstimatedPoints).toBeUndefined();
      expect(mockEstimatePoints).not.toHaveBeenCalled();
    });
  });

  describe('Resolved fee from calculateFees', () => {
    // 0.5 BTC at 51000: 25500 notional. calculateFees already repriced the
    // 10 bip builder fee with a 20% VIP discount (8 bips).
    const resolvedFees = createMockFeeResult({
      feeRate: 0.00125,
      feeAmount: 31.875,
      protocolFeeRate: 0.00045,
      protocolFeeAmount: 11.475,
      metamaskFeeRate: 0.0008,
      metamaskFeeAmount: 20.4,
      chargesMetamaskBuilderFee: true,
      feeSource: 'rewards',
      metamaskFeeDiscountBips: 2000,
      undiscountedMetamaskFeeRate: BUILDER_FEE_CONFIG.MaxFeeDecimal,
    });
    const positions = [createMockPosition({ symbol: 'BTC' })];
    const priceData = { BTC: { price: '51000' } };

    it('previews the rewards-discounted MetaMask fee without discounting it again', async () => {
      mockGetPerpsDiscount.mockResolvedValue(2000);
      mockCalculateFees.mockResolvedValue(resolvedFees);

      const { result } = renderHook(() =>
        usePerpsCloseAllCalculations({ positions, priceData }),
      );
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      expect(result.current.totalFees).toBeCloseTo(31.875, 6);
      expect(result.current.avgMetamaskFeeRate).toBeCloseTo(0.0008, 8);
      expect(result.current.avgOriginalMetamaskFeeRate).toBeCloseTo(
        BUILDER_FEE_CONFIG.MaxFeeDecimal,
        8,
      );
      expect(result.current.avgFeeDiscountPercentage).toBe(20);
      expect(mockGetPerpsDiscount).not.toHaveBeenCalled();
    });

    it('estimates points from the previewed fee', async () => {
      mockCalculateFees.mockResolvedValue(resolvedFees);

      const { result } = renderHook(() =>
        usePerpsCloseAllCalculations({ positions, priceData }),
      );
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      expect(mockEstimatePoints).toHaveBeenCalledWith(
        expect.objectContaining({
          activityContext: {
            perpsContext: [
              expect.objectContaining({
                usdFeeValue: resolvedFees.feeAmount?.toString(),
              }),
            ],
          },
        }),
      );
    });

    it('averages the discount calculateFees reports across positions', async () => {
      mockCalculateFees.mockResolvedValue(resolvedFees);
      const twoPositions = [
        createMockPosition({ symbol: 'BTC' }),
        createMockPosition({ symbol: 'ETH' }),
      ];
      const twoPrices = { BTC: { price: '51000' }, ETH: { price: '51000' } };

      const { result } = renderHook(() =>
        usePerpsCloseAllCalculations({
          positions: twoPositions,
          priceData: twoPrices,
        }),
      );
      await waitFor(() => expect(result.current.totalFees).toBeDefined());

      expect(result.current.totalFees).toBeCloseTo(63.75, 6);
      expect(result.current.avgFeeDiscountPercentage).toBe(20);
      expect(mockCalculateFees).toHaveBeenCalledTimes(2);
      expect(mockEstimatePoints).toHaveBeenCalledTimes(1);
    });

    it('previews a full subscription waiver at the rate calculateFees returns', async () => {
      mockCalculateFees.mockResolvedValue(
        createMockFeeResult({
          feeRate: 0.00045,
          feeAmount: 11.475,
          protocolFeeRate: 0.00045,
          protocolFeeAmount: 11.475,
          metamaskFeeRate: 0,
          metamaskFeeAmount: 0,
          chargesMetamaskBuilderFee: true,
          feeSource: 'subscription',
          metamaskFeeDiscountBips: 10000,
          undiscountedMetamaskFeeRate: BUILDER_FEE_CONFIG.MaxFeeDecimal,
        }),
      );

      const { result } = renderHook(() =>
        usePerpsCloseAllCalculations({ positions, priceData }),
      );
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      expect(result.current.totalFees).toBeCloseTo(11.475, 6);
      expect(result.current.avgMetamaskFeeRate).toBe(0);
      expect(result.current.avgFeeDiscountPercentage).toBe(100);
    });

    it('reports no discount when calculateFees returns the default builder fee', async () => {
      mockCalculateFees.mockResolvedValue(
        createMockFeeResult({
          feeRate: 0.00145,
          feeAmount: 36.975,
          protocolFeeRate: 0.00045,
          protocolFeeAmount: 11.475,
          metamaskFeeRate: BUILDER_FEE_CONFIG.MaxFeeDecimal,
          metamaskFeeAmount: 25.5,
          chargesMetamaskBuilderFee: true,
          feeSource: 'default',
          metamaskFeeDiscountBips: 0,
          undiscountedMetamaskFeeRate: BUILDER_FEE_CONFIG.MaxFeeDecimal,
        }),
      );

      const { result } = renderHook(() =>
        usePerpsCloseAllCalculations({ positions, priceData }),
      );
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      expect(result.current.totalFees).toBeCloseTo(36.975, 6);
      expect(result.current.avgFeeDiscountPercentage).toBeUndefined();
    });

    it('reports no discount when the placement carries no builder fee', async () => {
      mockCalculateFees.mockResolvedValue(
        createMockFeeResult({
          feeRate: 0.00045,
          feeAmount: 11.475,
          protocolFeeRate: 0.00045,
          protocolFeeAmount: 11.475,
          metamaskFeeRate: 0,
          metamaskFeeAmount: 0,
          chargesMetamaskBuilderFee: false,
        }),
      );

      const { result } = renderHook(() =>
        usePerpsCloseAllCalculations({ positions, priceData }),
      );
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      expect(result.current.avgOriginalMetamaskFeeRate).toBe(0);
      expect(result.current.avgFeeDiscountPercentage).toBeUndefined();
    });

    it.each([
      { label: 'an older controller', chargesMetamaskBuilderFee: undefined },
      {
        label: 'a quote no fee resolution priced',
        chargesMetamaskBuilderFee: true,
      },
    ])(
      'shows no discount when $label reports none',
      async ({ chargesMetamaskBuilderFee }) => {
        // A provider rate below the default builder fee, e.g. left behind by
        // another submit's discount, with no discount fields alongside it
        mockCalculateFees.mockResolvedValue(
          createMockFeeResult({
            feeRate: 0.00095,
            feeAmount: 24.225,
            protocolFeeRate: 0.00045,
            protocolFeeAmount: 11.475,
            metamaskFeeRate: 0.0005,
            metamaskFeeAmount: 12.75,
            chargesMetamaskBuilderFee,
          }),
        );

        const { result } = renderHook(() =>
          usePerpsCloseAllCalculations({ positions, priceData }),
        );
        await waitFor(() => expect(result.current.isLoading).toBe(false));

        expect(result.current.totalFees).toBeCloseTo(24.225, 6);
        expect(result.current.avgMetamaskFeeRate).toBeCloseTo(0.0005, 10);
        expect(result.current.avgOriginalMetamaskFeeRate).toBeCloseTo(
          0.0005,
          10,
        );
        expect(result.current.avgFeeDiscountPercentage).toBeUndefined();
      },
    );

    describe('discount reported by calculateFees', () => {
      // The rate-based derivation the hook used before perps-controller 20
      // reported the discount (TAT-4055), kept to prove the two agree.
      const deriveDiscountFromRates = (
        quotes: FeeCalculationResult[],
        notionalsUsd = quotes.map(() => 25_500),
      ) => {
        let weightedRate = 0;
        let weightedOriginalRate = 0;
        let totalWeight = 0;
        quotes.forEach((fees, index) => {
          const weight = notionalsUsd[index] ?? 0;
          if (weight > 0 && fees.metamaskFeeRate !== undefined) {
            weightedRate += fees.metamaskFeeRate * weight;
            weightedOriginalRate +=
              (fees.chargesMetamaskBuilderFee
                ? BUILDER_FEE_CONFIG.MaxFeeDecimal
                : fees.metamaskFeeRate) * weight;
            totalWeight += weight;
          }
        });
        const avgRate = weightedRate / totalWeight;
        const avgOriginalRate = weightedOriginalRate / totalWeight;
        return {
          avgOriginalMetamaskFeeRate: avgOriginalRate,
          avgFeeDiscountPercentage:
            avgOriginalRate > avgRate
              ? Math.round(
                  (1 - avgRate / avgOriginalRate) * BASIS_POINTS_DIVISOR,
                ) / 100
              : undefined,
        };
      };

      // A 10 bip Hyperliquid close of 0.5 BTC at 51000, repriced by the
      // controller's own resolver step
      const quoteFrom = (
        source: PerpsFeeSource,
        discountBips: number | undefined,
      ) =>
        applyFeeResolution({
          fees: {
            protocolFeeRate: 0.00045,
            protocolFeeAmount: 11.475,
            metamaskFeeRate: BUILDER_FEE_CONFIG.MaxFeeDecimal,
            chargesMetamaskBuilderFee: true,
          },
          resolution: {
            source,
            discountBips,
            feeBips: 10 * (1 - (discountBips ?? 0) / BASIS_POINTS_DIVISOR),
            subscription: {
              eligible: source === 'subscription',
              reason: source === 'subscription' ? 'eligible' : 'no-source',
            },
          },
          amount: '25500',
          chargesBuilderFee: true,
        });

      it.each([
        {
          label: 'default',
          source: 'default',
          discountBips: undefined,
          badge: undefined,
        },
        {
          label: 'rewards with no discount',
          source: 'rewards',
          discountBips: 0,
          badge: undefined,
        },
        {
          label: 'rewards partial',
          source: 'rewards',
          discountBips: 2000,
          badge: 20,
        },
        {
          label: 'rewards full',
          source: 'rewards',
          discountBips: 10000,
          badge: 100,
        },
        {
          label: 'subscription partial',
          source: 'subscription',
          discountBips: 6000,
          badge: 60,
        },
        {
          label: 'subscription full',
          source: 'subscription',
          discountBips: 10000,
          badge: 100,
        },
      ] as const)(
        'matches the rate-derived fee preview for $label',
        async ({ source, discountBips, badge }) => {
          const fees = quoteFrom(source, discountBips);
          const derived = deriveDiscountFromRates([fees]);
          mockCalculateFees.mockResolvedValue(fees);

          const { result } = renderHook(() =>
            usePerpsCloseAllCalculations({ positions, priceData }),
          );
          await waitFor(() => expect(result.current.isLoading).toBe(false));

          expect(fees.feeSource).toBe(source);
          expect(result.current.avgFeeDiscountPercentage).toBe(badge);
          expect(result.current.avgFeeDiscountPercentage).toBe(
            derived.avgFeeDiscountPercentage,
          );
          expect(result.current.avgOriginalMetamaskFeeRate).toBeCloseTo(
            fees.undiscountedMetamaskFeeRate ?? 0,
            10,
          );
          expect(result.current.avgOriginalMetamaskFeeRate).toBeCloseTo(
            derived.avgOriginalMetamaskFeeRate,
            10,
          );
          expect(result.current.totalFees).toBeCloseTo(fees.feeAmount ?? 0, 6);
          expect(
            Number(
              mockEstimatePoints.mock.calls[0][0].activityContext
                .perpsContext[0].usdFeeValue,
            ),
          ).toBeCloseTo(fees.feeAmount ?? 0, 8);
        },
      );

      it('matches the rate-derived discount across positions priced by different sources', async () => {
        const rewardsFees = quoteFrom('rewards', 2000);
        const subscriptionFees = quoteFrom('subscription', 10000);
        const derived = deriveDiscountFromRates([
          rewardsFees,
          subscriptionFees,
        ]);
        mockCalculateFees.mockImplementation(async ({ symbol }) =>
          symbol === 'BTC' ? rewardsFees : subscriptionFees,
        );

        const { result } = renderHook(() =>
          usePerpsCloseAllCalculations({
            positions: [
              createMockPosition({ symbol: 'BTC' }),
              createMockPosition({ symbol: 'ETH' }),
            ],
            priceData: { BTC: { price: '51000' }, ETH: { price: '51000' } },
          }),
        );
        await waitFor(() => expect(result.current.totalFees).toBeDefined());

        // Notional-weighted: (2000 x 25500 + 10000 x 25500) / 51000 = 6000 bips
        expect(result.current.avgFeeDiscountPercentage).toBe(60);
        expect(result.current.avgFeeDiscountPercentage).toBe(
          derived.avgFeeDiscountPercentage,
        );
        expect(result.current.avgOriginalMetamaskFeeRate).toBeCloseTo(
          derived.avgOriginalMetamaskFeeRate,
          10,
        );
      });
    });
  });

  describe('Fee source attribution', () => {
    const twoPositions = [
      createMockPosition({ symbol: 'BTC' }),
      createMockPosition({ symbol: 'ETH' }),
    ];
    const twoPrices = { BTC: { price: '51000' }, ETH: { price: '51000' } };
    const subscriptionFees = createMockFeeResult({
      feeSource: 'subscription',
      metamaskFeeDiscountBips: 10000,
      metamaskFeeRate: 0,
      undiscountedMetamaskFeeRate: BUILDER_FEE_CONFIG.MaxFeeDecimal,
    });
    const rewardsFees = createMockFeeResult({
      feeSource: 'rewards',
      metamaskFeeDiscountBips: 2000,
      metamaskFeeRate: 0.0008,
      undiscountedMetamaskFeeRate: BUILDER_FEE_CONFIG.MaxFeeDecimal,
    });
    const grantFees = createMockFeeResult({
      feeSource: 'grant',
      metamaskFeeDiscountBips: 7500,
      metamaskFeeRate: 0.00025,
      undiscountedMetamaskFeeRate: BUILDER_FEE_CONFIG.MaxFeeDecimal,
    });
    const defaultFees = createMockFeeResult({
      feeSource: 'default',
      metamaskFeeDiscountBips: 0,
      metamaskFeeRate: BUILDER_FEE_CONFIG.MaxFeeDecimal,
      undiscountedMetamaskFeeRate: BUILDER_FEE_CONFIG.MaxFeeDecimal,
    });
    const zeroRewardsFees = createMockFeeResult({
      feeSource: 'rewards',
      metamaskFeeDiscountBips: 0,
      metamaskFeeRate: BUILDER_FEE_CONFIG.MaxFeeDecimal,
      undiscountedMetamaskFeeRate: BUILDER_FEE_CONFIG.MaxFeeDecimal,
    });

    const renderWithFees = async (
      first: FeeCalculationResult,
      second: FeeCalculationResult,
      positions: Position[] = twoPositions,
    ) => {
      mockCalculateFees
        .mockResolvedValueOnce(first)
        .mockResolvedValueOnce(second);
      const hook = renderHook(() =>
        usePerpsCloseAllCalculations({
          positions,
          priceData: twoPrices,
        }),
      );
      await waitFor(() => expect(hook.result.current.isLoading).toBe(false));
      return hook.result;
    };

    it('attributes to subscription when the other position paid the default fee', async () => {
      const result = await renderWithFees(subscriptionFees, defaultFees);

      expect(result.current.feeSource).toBe('subscription');
      expect(result.current.feeDiscountKind).toBe('member');
    });

    it('attributes to rewards when the other position paid the default fee', async () => {
      const result = await renderWithFees(defaultFees, rewardsFees);

      expect(result.current.feeSource).toBe('rewards');
      expect(result.current.feeDiscountKind).toBe('vip');
    });

    it('attributes to subscription when subscription and rewards both discounted', async () => {
      const result = await renderWithFees(rewardsFees, subscriptionFees);

      expect(result.current.feeSource).toBe('subscription');
    });

    it('ignores a rewards win that carried no discount', async () => {
      const result = await renderWithFees(zeroRewardsFees, subscriptionFees);

      expect(result.current.feeSource).toBe('subscription');
    });

    it('reports no source when no position was discounted', async () => {
      const result = await renderWithFees(defaultFees, zeroRewardsFees);

      expect(result.current.feeSource).toBeUndefined();
    });

    it('attributes to rewards when rewards drives most of the averaged discount', async () => {
      const result = await renderWithFees(subscriptionFees, rewardsFees, [
        createMockPosition({ symbol: 'BTC' }),
        createMockPosition({ symbol: 'ETH', size: '5' }),
      ]);

      expect(result.current.feeSource).toBe('rewards');
      expect(result.current.feeDiscountKind).toBe('vip');
    });

    it('attributes to grant when grant drives most of the averaged discount', async () => {
      const result = await renderWithFees(rewardsFees, grantFees);

      expect(result.current.feeSource).toBe('grant');
      expect(result.current.feeDiscountKind).toBe('promotional');
    });

    it('attributes to subscription when contributions tie', async () => {
      const result = await renderWithFees(
        createMockFeeResult({
          feeSource: 'subscription',
          metamaskFeeDiscountBips: 10000,
          metamaskFeeRate: 0,
          undiscountedMetamaskFeeRate: BUILDER_FEE_CONFIG.MaxFeeDecimal,
        }),
        createMockFeeResult({
          feeSource: 'rewards',
          metamaskFeeDiscountBips: 2000,
          metamaskFeeRate: 0.0008,
          undiscountedMetamaskFeeRate: BUILDER_FEE_CONFIG.MaxFeeDecimal,
        }),
        [
          createMockPosition({ symbol: 'BTC' }),
          createMockPosition({ symbol: 'ETH', size: '2.5' }),
        ],
      );

      expect(result.current.feeSource).toBe('subscription');
    });

    it('ignores a discounted position with no fee weight', async () => {
      const result = await renderWithFees(subscriptionFees, rewardsFees, [
        createMockPosition({ symbol: 'BTC', size: '0' }),
        createMockPosition({ symbol: 'ETH' }),
      ]);

      expect(result.current.feeSource).toBe('rewards');
    });
  });

  describe('Points Estimation', () => {
    it('estimates points for single position with correct coin parameter', async () => {
      // Arrange
      const positions = [createMockPosition({ symbol: 'BTC' })];
      const priceData = { BTC: { price: '51000' } };
      mockCalculateFees.mockResolvedValue(
        createMockFeeResult({ feeAmount: 275 }),
      );
      mockEstimatePoints.mockResolvedValue(
        createMockPointsResult({ pointsEstimate: 150, bonusBips: 1000 }),
      );

      // Act
      const { result } = renderHook(() =>
        usePerpsCloseAllCalculations({ positions, priceData }),
      );

      // Assert
      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
      // Now uses batch API format (array of positions)
      // Note: EstimatePerpsContextDto uses 'coin' field (external API terminology)
      expect(mockEstimatePoints).toHaveBeenCalledWith(
        expect.objectContaining({
          activityType: 'PERPS',
          activityContext: expect.objectContaining({
            perpsContext: [
              {
                type: 'CLOSE_POSITION',
                coin: 'BTC', // External API uses 'coin'
                usdFeeValue: '280.5',
              },
            ],
          }),
        }),
      );
      // Batch API returns aggregated total, use directly (not summed)
      expect(result.current.totalEstimatedPoints).toBe(150);
      expect(result.current.avgBonusBips).toBe(1000);
    });

    it('aggregates points across multiple positions with different coins', async () => {
      // Arrange
      const positions = [
        createMockPosition({ symbol: 'BTC' }),
        createMockPosition({ symbol: 'ETH' }),
      ];
      const priceData = {
        BTC: { price: '51000' },
        ETH: { price: '3000' },
      };
      mockCalculateFees.mockResolvedValue(
        createMockFeeResult({ feeAmount: 275 }),
      );
      // Batch API returns single aggregated response for all positions
      mockEstimatePoints.mockResolvedValue(
        createMockPointsResult({
          pointsEstimate: 250, // Total for both positions
          bonusBips: 1200, // Average bonus
        }),
      );

      // Act
      const { result } = renderHook(() =>
        usePerpsCloseAllCalculations({ positions, priceData }),
      );

      // Assert
      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
      // Batch API returns aggregated total (not per-position)
      expect(result.current.totalEstimatedPoints).toBe(250);
      expect(result.current.avgBonusBips).toBe(1200);
      expect(mockEstimatePoints).toHaveBeenCalledTimes(1); // Single batch call
    });

    it('handles points estimation errors without failing entire calculation', async () => {
      // Arrange
      const positions = [createMockPosition()];
      const priceData = { BTC: { price: '51000' } };
      mockCalculateFees.mockResolvedValue(
        createMockFeeResult({ feeAmount: 275 }),
      );
      mockEstimatePoints.mockRejectedValue(new Error('Points API failed'));

      // Act
      const { result } = renderHook(() =>
        usePerpsCloseAllCalculations({ positions, priceData }),
      );

      // Assert
      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
      expect(result.current.hasError).toBe(false); // Points error doesn't fail calculation
      expect(result.current.totalFees).toBeGreaterThan(0); // Fees still calculated
      expect(result.current.totalEstimatedPoints).toBeUndefined(); // No points when API fails
      expect(result.current.shouldShowRewards).toBe(false);
    });

    it('sets shouldShowRewards to true when at least one position has valid points', async () => {
      // Arrange
      const positions = [
        createMockPosition({ symbol: 'BTC' }),
        createMockPosition({ symbol: 'ETH' }),
      ];
      const priceData = {
        BTC: { price: '51000' },
        ETH: { price: '3000' },
      };
      mockCalculateFees.mockResolvedValue(createMockFeeResult());
      mockEstimatePoints
        .mockResolvedValueOnce(createMockPointsResult({ pointsEstimate: 150 }))
        .mockRejectedValueOnce(new Error('Failed')); // Second one fails

      // Act
      const { result } = renderHook(() =>
        usePerpsCloseAllCalculations({ positions, priceData }),
      );

      // Assert
      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
      expect(result.current.shouldShowRewards).toBe(true); // One valid result
    });

    it('sets shouldShowRewards to false when all points are zero', async () => {
      // Arrange
      const positions = [createMockPosition()];
      const priceData = { BTC: { price: '51000' } };
      mockCalculateFees.mockResolvedValue(createMockFeeResult());
      mockEstimatePoints.mockResolvedValue(
        createMockPointsResult({ pointsEstimate: 0 }),
      );

      // Act
      const { result } = renderHook(() =>
        usePerpsCloseAllCalculations({ positions, priceData }),
      );

      // Assert
      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
      expect(result.current.shouldShowRewards).toBe(false);
    });
  });

  describe('Average Fee Rates', () => {
    it('calculates weighted average fee rates for multiple positions', async () => {
      // Arrange
      const positions = [
        createMockPosition({ symbol: 'BTC' }),
        createMockPosition({ symbol: 'ETH' }),
      ];
      const priceData = {
        BTC: { price: '51000' },
        ETH: { price: '3000' },
      };
      mockCalculateFees
        .mockResolvedValueOnce(
          createMockFeeResult({
            feeAmount: 300,
            metamaskFeeRate: 0.01,
            metamaskFeeAmount: 270, // Component for weighting
            protocolFeeRate: 0.001,
            protocolFeeAmount: 30,
          }),
        )
        .mockResolvedValueOnce(
          createMockFeeResult({
            feeAmount: 200,
            metamaskFeeRate: 0.008,
            metamaskFeeAmount: 180, // Component for weighting
            protocolFeeRate: 0.0012,
            protocolFeeAmount: 20,
          }),
        );

      // Act
      const { result } = renderHook(() =>
        usePerpsCloseAllCalculations({ positions, priceData }),
      );

      // Assert
      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      // Weighted average MetaMask fee rate uses position notional:
      // (25500*0.01 + 1500*0.008) / 27000 = 0.009888...
      expect(result.current.avgMetamaskFeeRate).toBeCloseTo(
        (25_500 * 0.01 + 1_500 * 0.008) / 27_000,
        10,
      );

      // Weighted average protocol fee rate uses position notional:
      // (25500*0.001 + 1500*0.0012) / 27000 = 0.001011...
      expect(result.current.avgProtocolFeeRate).toBeCloseTo(
        (25_500 * 0.001 + 1_500 * 0.0012) / 27_000,
        10,
      );
    });

    it('returns undefined average rates for empty positions', () => {
      // Arrange
      const positions: Position[] = [];
      const priceData = {};

      // Act
      const { result } = renderHook(() =>
        usePerpsCloseAllCalculations({ positions, priceData }),
      );

      // Assert
      expect(result.current.avgMetamaskFeeRate).toBeUndefined();
      expect(result.current.avgProtocolFeeRate).toBeUndefined();
    });
  });

  describe('Loading and Error States', () => {
    it('sets loading to false after successful calculation', async () => {
      // Arrange
      const positions = [createMockPosition()];
      const priceData = { BTC: { price: '51000' } };

      // Act
      const { result } = renderHook(() =>
        usePerpsCloseAllCalculations({ positions, priceData }),
      );

      // Assert
      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
    });

    it('sets hasError to true when fee calculation fails', async () => {
      // Arrange
      const positions = [createMockPosition()];
      const priceData = { BTC: { price: '51000' } };
      mockCalculateFees.mockRejectedValue(new Error('Network error'));

      // Act
      const { result } = renderHook(() =>
        usePerpsCloseAllCalculations({ positions, priceData }),
      );

      // Assert
      await waitFor(() => {
        expect(result.current.hasError).toBe(true);
      });
    });

    it('sets hasError to true when account information missing', async () => {
      // Arrange
      mockSelectors({ account: null }); // No selected address
      const positions = [createMockPosition()];
      const priceData = { BTC: { price: '51000' } };

      // Act
      const { result } = renderHook(() =>
        usePerpsCloseAllCalculations({ positions, priceData }),
      );

      // Assert
      await waitFor(() => {
        expect(result.current.hasError).toBe(true);
      });
    });

    it('sets hasError to true when some position calculations fail', async () => {
      // Arrange
      const positions = [
        createMockPosition({ symbol: 'BTC' }),
        createMockPosition({ symbol: 'ETH' }),
      ];
      const priceData = {
        BTC: { price: '51000' },
        ETH: { price: '3000' },
      };
      mockCalculateFees
        .mockResolvedValueOnce(createMockFeeResult()) // First succeeds
        .mockRejectedValueOnce(new Error('Failed')); // Second fails

      // Act
      const { result } = renderHook(() =>
        usePerpsCloseAllCalculations({ positions, priceData }),
      );

      // Assert
      await waitFor(() => {
        expect(result.current.hasError).toBe(true);
      });
    });
  });

  describe('Edge Cases', () => {
    it('handles positions with zero size', async () => {
      // Arrange
      const positions = [
        createMockPosition({
          size: '0',
          positionValue: '0',
          marginUsed: '0',
          unrealizedPnl: '0',
        }),
      ];
      const priceData = { BTC: { price: '51000' } };

      // Act
      const { result } = renderHook(() =>
        usePerpsCloseAllCalculations({ positions, priceData }),
      );

      // Assert
      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
      expect(mockCalculateFees).toHaveBeenCalledWith({
        orderType: 'market',
        isMaker: false,
        amount: '0',
        symbol: 'BTC',
      });
    });

    it('handles positions with negative size (short positions)', async () => {
      // Arrange
      const positions = [
        createMockPosition({
          size: '-0.5',
          positionValue: '-25000',
          entryPrice: '50000',
        }),
      ];
      const priceData = { BTC: { price: '51000' } };

      // Act
      const { result } = renderHook(() =>
        usePerpsCloseAllCalculations({ positions, priceData }),
      );

      // Assert
      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
      expect(mockCalculateFees).toHaveBeenCalledWith({
        orderType: 'market',
        isMaker: false,
        amount: '25000',
        symbol: 'BTC',
      });
    });

    it('handles invalid numeric values gracefully', () => {
      // Arrange
      const positions = [
        createMockPosition({
          marginUsed: 'invalid',
          unrealizedPnl: 'NaN',
        }),
      ];
      const priceData = { BTC: { price: '51000' } };

      // Act
      const { result } = renderHook(() =>
        usePerpsCloseAllCalculations({ positions, priceData }),
      );

      // Assert - an unreadable margin shows as unavailable, never 0 or NaN
      expect(result.current.totalMargin).toBeUndefined();
      expect(result.current.receiveAmount).toBeUndefined();
    });

    it('DOES recalculate when positions array changes (reset freeze)', async () => {
      // Arrange - The freeze mechanism resets when positions change
      // This ensures accurate calculations for new positions
      const initialPositions = [createMockPosition({ symbol: 'BTC' })];
      const updatedPositions = [
        createMockPosition({ symbol: 'BTC' }),
        createMockPosition({ symbol: 'ETH' }),
      ];
      const priceData = {
        BTC: { price: '51000' },
        ETH: { price: '3000' },
      };

      // Act
      const { result, rerender } = renderHook(
        ({ positions }) =>
          usePerpsCloseAllCalculations({ positions, priceData }),
        {
          initialProps: { positions: initialPositions },
        },
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      const initialCallCount = mockCalculateFees.mock.calls.length;

      // Act - Change positions (add ETH position)
      rerender({ positions: updatedPositions });

      await waitFor(() => {
        // Should recalculate with new positions
        expect(mockCalculateFees.mock.calls.length).toBeGreaterThan(
          initialCallCount,
        );
      });

      // Assert - Freeze resets on position change, allowing recalculation
      expect(mockCalculateFees.mock.calls.length).toBe(initialCallCount + 2); // 1 BTC + 1 ETH
    });

    it('does not recalculate when only price data changes', async () => {
      // Arrange
      const positions = [createMockPosition()];
      const initialPriceData = { BTC: { price: '51000' } };
      const updatedPriceData = { BTC: { price: '52000' } };

      // Act
      const { result, rerender } = renderHook(
        ({ priceData }) =>
          usePerpsCloseAllCalculations({ positions, priceData }),
        {
          initialProps: { priceData: initialPriceData },
        },
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      const callCountAfterInitial = mockCalculateFees.mock.calls.length;

      // Act - Change price data
      rerender({ priceData: updatedPriceData });

      // Small delay to ensure no recalculation triggered
      await new Promise((resolve) => setTimeout(resolve, 50));

      // Assert - Should not recalculate
      expect(mockCalculateFees.mock.calls.length).toBe(callCountAfterInitial);
    });
  });

  describe('Account and Chain Requirements', () => {
    it('handles missing chain ID', async () => {
      // Arrange
      mockSelectors({ chainId: null }); // Missing chainId
      const positions = [createMockPosition()];
      const priceData = { BTC: { price: '51000' } };

      // Act
      const { result } = renderHook(() =>
        usePerpsCloseAllCalculations({ positions, priceData }),
      );

      // Assert
      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
      expect(result.current.hasError).toBe(true);
    });
  });
});
