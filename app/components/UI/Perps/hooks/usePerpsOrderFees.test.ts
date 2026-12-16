/* eslint-disable react/no-children-prop */
import React from 'react';
import { renderHook, waitFor, act } from '@testing-library/react-native';
import { Provider, useSelector } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import {
  usePerpsOrderFees,
  formatFeeRate,
  clearRewardsCaches,
} from './usePerpsOrderFees';
import {
  BASIS_POINTS_DIVISOR,
  BUILDER_FEE_CONFIG,
  type FeeCalculationResult,
  type PerpsFeeSource,
  type PerpsFeeRates,
  type PerpsProviderType,
  type SubscribeFeeRatesParams,
} from '@metamask/perps-controller';
import { applyFeeResolution } from '@metamask/perps-controller/utils/subscriptionFeeWaiver';
import { formatCombinedFeePercentage } from '../utils/feeDiscount';

// Import existing mocks
import {
  createMockEngineContext,
  TEST_CONSTANTS,
} from '../__mocks__/perpsMocks';

// Use shared Engine context mock
const mockEngineContext = createMockEngineContext();

const mockControllerMessenger = {
  call: jest.fn(),
};

jest.mock('../../../../core/Engine', () => ({
  controllerMessenger: mockControllerMessenger,
  context: mockEngineContext,
}));

jest.mock(
  '../../../../selectors/multichainAccounts/accountTreeController',
  () => ({
    selectSelectedAccountGroupEvmInternalAccount: jest.fn().mockReturnValue({
      address: '0x1234567890123456789012345678901234567890',
    }),
  }),
);

jest.mock('../../../../selectors/networkController', () => ({
  selectChainId: jest.fn().mockReturnValue('0xa4b1'),
}));

// Mock Redux store and selectors
jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(),
}));

const mockUseSelector = useSelector as jest.MockedFunction<typeof useSelector>;

type DeliveredFeeRates = PerpsFeeRates;

interface FeeRatesSubscriber extends Omit<SubscribeFeeRatesParams, 'callback'> {
  callback: (rates: DeliveredFeeRates | null) => void;
  onError?: (error: Error) => void;
}

jest.mock('../providers/PerpsStreamManager', () => {
  const subscribers = new Map<number, FeeRatesSubscriber>();
  const subscribeToFeeRates = jest.fn((params: FeeRatesSubscriber) => {
    const id = subscribers.size + 1;
    subscribers.set(id, params);
    return () => {
      subscribers.delete(id);
    };
  });
  return {
    getStreamManagerInstance: () => ({
      feeRates: { subscribeToFeeRates },
    }),
    __feeRatesSubscribers: subscribers,
    __subscribeToFeeRates: subscribeToFeeRates,
  };
});

const streamManagerMock: {
  __feeRatesSubscribers: Map<number, FeeRatesSubscriber>;
  __subscribeToFeeRates: jest.Mock;
} = jest.requireMock('../providers/PerpsStreamManager');
const feeRatesSubscribers = streamManagerMock.__feeRatesSubscribers;
const subscribeToFeeRates = streamManagerMock.__subscribeToFeeRates;

const lastSubscriber = (): FeeRatesSubscriber => {
  const entries = [...feeRatesSubscribers.values()];
  const subscriber = entries[entries.length - 1];
  if (!subscriber) {
    throw new Error('No fee-rates subscriber is active');
  }
  return subscriber;
};

const deliverRates = (
  taker: FeeCalculationResult,
  maker: FeeCalculationResult,
): void => {
  act(() => {
    lastSubscriber().callback({
      symbol: lastSubscriber().symbol,
      taker,
      maker,
    });
  });
};

const deliverError = (message: string): void => {
  act(() => {
    lastSubscriber().onError?.(new Error(message));
  });
};

const deliverContextReset = (): void => {
  act(() => {
    lastSubscriber().callback(null);
  });
};

const quote = (
  overrides: Partial<FeeCalculationResult> = {},
): FeeCalculationResult =>
  ({
    feeRate: 0.00045,
    feeAmount: 45,
    protocolFeeRate: 0.00045,
    metamaskFeeRate: 0,
    ...overrides,
  }) as FeeCalculationResult;

// Test wrapper with Redux Provider
const createWrapper = () => {
  const mockStore = configureStore({
    reducer: {
      // Minimal reducer for testing
      test: (state = {}) => state,
    },
  });
  return function TestWrapper({ children }: { children: React.ReactNode }) {
    return React.createElement(Provider, { store: mockStore, children });
  };
};

describe('usePerpsOrderFees', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    clearRewardsCaches();
    feeRatesSubscribers.clear();

    mockUseSelector.mockImplementation((selectorFn) => {
      // Create a mock state that the selectors can use
      const mockState = {
        engine: {
          backgroundState: {
            RemoteFeatureFlagController: {
              remoteFeatureFlags: {
                ENABLE_REWARDS: true,
                vipProgramEnabled: {
                  enabled: true,
                  minimumVersion: '0.0.0',
                },
              },
              cacheTimestamp: 0,
            },
            AccountsController: {
              internalAccounts: {
                accounts: {
                  [TEST_CONSTANTS.MOCK_ACCOUNT_ID]: {
                    address: TEST_CONSTANTS.MOCK_ADDRESS,
                    id: TEST_CONSTANTS.MOCK_ACCOUNT_ID,
                    metadata: { name: 'Test Account' },
                  },
                },
                selectedAccount: TEST_CONSTANTS.MOCK_ACCOUNT_ID,
              },
            },
            NetworkController: {
              selectedNetworkClientId: 'arbitrum',
              networkConfigurationsByChainId: {
                '0xa4b1': { chainId: '0xa4b1' },
              },
            },
          },
        },
      };

      // Call the actual selector with our mock state
      try {
        return selectorFn(mockState);
      } catch (error) {
        // Fallback for selectors that don't match our mock structure
        // Return sensible defaults based on common selector patterns
        const selectorStr = selectorFn.toString();
        if (
          selectorStr.includes('rewards') ||
          selectorStr.includes('Rewards')
        ) {
          return true; // rewards-related selectors default to enabled
        }
        if (
          selectorStr.includes('address') ||
          selectorStr.includes('Address')
        ) {
          return TEST_CONSTANTS.MOCK_ADDRESS; // selectedAddress
        }
        if (selectorStr.includes('chain') || selectorStr.includes('Chain')) {
          return '0xa4b1'; // chainId
        }
        return undefined;
      }
    });
  });

  describe('fee subscription', () => {
    it('streams rates for this order market, amount and route', () => {
      renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'limit',
            amount: '1000',
            symbol: 'BTC',
            providerId: 'lighter',
          }),
        { wrapper: createWrapper() },
      );

      expect(subscribeToFeeRates).toHaveBeenCalledWith(
        expect.objectContaining({
          symbol: 'BTC',
          amount: '1000',
          providerId: 'lighter',
        }),
      );
    });

    it('resubscribes with the new amount when the order amount changes', async () => {
      const { result, rerender } = renderHook(
        ({ amount }: { amount: string }) =>
          usePerpsOrderFees({ orderType: 'market', amount }),
        {
          initialProps: { amount: '100000' },
          wrapper: createWrapper(),
        },
      );

      deliverRates(quote(), quote());
      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });
      const callsAfterFirstLoad = subscribeToFeeRates.mock.calls.length;

      rerender({ amount: '200000' });

      await waitFor(() => {
        expect(subscribeToFeeRates.mock.calls.length).toBeGreaterThan(
          callsAfterFirstLoad,
        );
      });
      expect(subscribeToFeeRates).toHaveBeenLastCalledWith(
        expect.objectContaining({ amount: '200000' }),
      );
    });

    it('passes the order type to the stream so pricing matches the order', () => {
      renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'twap',
            amount: '1000',
            symbol: 'BTC',
          }),
        { wrapper: createWrapper() },
      );

      expect(subscribeToFeeRates).toHaveBeenCalledWith(
        expect.objectContaining({ orderType: 'twap' }),
      );
    });

    it('resets the quoted rates when the venue, market or side changes', async () => {
      const { result, rerender } = renderHook(
        ({ providerId }: { providerId: PerpsProviderType | undefined }) =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
            symbol: 'BTC',
            providerId,
          }),
        {
          initialProps: {
            providerId: 'hyperliquid' as PerpsProviderType | undefined,
          },
          wrapper: createWrapper(),
        },
      );

      deliverRates(
        quote({ protocolFeeRate: 0.00045, metamaskFeeRate: 0.001 }),
        quote({ protocolFeeRate: 0.00045, metamaskFeeRate: 0.001 }),
      );
      await waitFor(() => {
        expect(result.current.totalFeeRate).toBeCloseTo(0.00145);
      });

      // Switching venue prices a different account's tier: the previous
      // venue's rates must not survive it.
      rerender({ providerId: 'lighter' });

      expect(result.current.totalFeeRate).toBeUndefined();
      expect(result.current.protocolFeeRate).toBeUndefined();
      expect(result.current.isLoadingMetamaskFee).toBe(true);
      // The new identity's read is what re-fills the quote.
      deliverRates(
        quote({ protocolFeeRate: 0.0001, metamaskFeeRate: 0.001 }),
        quote({ protocolFeeRate: 0.0001, metamaskFeeRate: 0.001 }),
      );
      await waitFor(() => {
        expect(result.current.totalFeeRate).toBeCloseTo(0.0011);
      });
    });

    it('keeps the quoted rate across amount changes instead of restarting loading', async () => {
      const { result, rerender } = renderHook(
        ({ amount }: { amount: string }) =>
          usePerpsOrderFees({ orderType: 'market', amount }),
        {
          initialProps: { amount: '100000' },
          wrapper: createWrapper(),
        },
      );

      deliverRates(
        quote({ protocolFeeRate: 0.00045, metamaskFeeRate: 0.001 }),
        quote({ protocolFeeRate: 0.00045, metamaskFeeRate: 0.001 }),
      );
      await waitFor(() => {
        expect(result.current.totalFeeRate).toBeCloseTo(0.00145);
      });

      // A new amount re-reads through the same stream context; the quoted
      // rate stays current until the fresh delivery replaces it.
      rerender({ amount: '200000' });

      expect(result.current.isLoadingMetamaskFee).toBe(false);
      expect(result.current.totalFeeRate).toBeCloseTo(0.00145);
    });
  });

  describe('Fee calculation', () => {
    it('should calculate fees for market orders', async () => {
      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
          }),
        { wrapper: createWrapper() },
      );

      // Initial loading state
      expect(result.current.isLoadingMetamaskFee).toBe(true);
      expect(result.current.error).toBeNull();

      deliverRates(
        quote({ protocolFeeRate: 0.00045, metamaskFeeRate: 0 }),
        quote({ protocolFeeRate: 0.00045, metamaskFeeRate: 0 }),
      );

      // Wait for async calculation
      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      // Verify calculated fees
      expect(result.current.protocolFeeRate).toBe(0.00045);
      expect(result.current.protocolFee).toBe(45); // 100000 * 0.00045
      expect(result.current.metamaskFeeRate).toBe(0); // 0% currently
      expect(result.current.metamaskFee).toBe(0); // 100000 * 0
      expect(result.current.totalFee).toBe(45); // protocol + metamask
    });

    it('routes TWAP fee quotes to the selected provider', async () => {
      renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'twap',
            amount: '1000',
            symbol: 'BTC',
            providerId: 'hyperliquid',
          }),
        { wrapper: createWrapper() },
      );

      expect(subscribeToFeeRates).toHaveBeenCalledWith(
        expect.objectContaining({
          symbol: 'BTC',
          providerId: 'hyperliquid',
        }),
      );

      deliverRates(quote(), quote());
    });

    it('derives total fees from protocol and MetaMask rates when provider fee amount is stale', async () => {
      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '120',
          }),
        { wrapper: createWrapper() },
      );

      deliverRates(
        quote({
          feeRate: 0.0005,
          feeAmount: 999,
          protocolFeeRate: 0.00045,
          metamaskFeeRate: 0.00005,
        }),
        quote({
          feeRate: 0.0005,
          feeAmount: 999,
          protocolFeeRate: 0.00045,
          metamaskFeeRate: 0.00005,
        }),
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(result.current.protocolFee).toBeCloseTo(0.054, 10);
      expect(result.current.metamaskFee).toBeCloseTo(0.006, 10);
      expect(result.current.totalFee).toBeCloseTo(0.06, 10);
    });

    it('prices the order own side: a maker limit order takes the maker quote', async () => {
      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'limit',
            amount: '100000',
            limitPrice: '49500',
            direction: 'long',
            currentAskPrice: 50001,
            currentBidPrice: 49999,
          }),
        { wrapper: createWrapper() },
      );

      deliverRates(
        quote({ protocolFeeRate: 0.00045, metamaskFeeRate: 0 }),
        quote({ protocolFeeRate: 0.00015, metamaskFeeRate: 0 }),
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(result.current.protocolFeeRate).toBe(0.00015);
      expect(result.current.protocolFee).toBeCloseTo(15, 10);
    });

    it('prices a post-only chase order at the maker quote', async () => {
      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'chase',
            amount: '100000',
            direction: 'long',
          }),
        { wrapper: createWrapper() },
      );

      deliverRates(
        quote({ protocolFeeRate: 0.00045, metamaskFeeRate: 0 }),
        quote({ protocolFeeRate: 0.00015, metamaskFeeRate: 0 }),
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(result.current.protocolFeeRate).toBe(0.00015);
    });

    it('should calculate fees for limit orders as taker', async () => {
      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'limit',
            amount: '100000',
          }),
        { wrapper: createWrapper() },
      );

      deliverRates(
        quote({ protocolFeeRate: 0.00045, metamaskFeeRate: 0 }),
        quote({ protocolFeeRate: 0.00015, metamaskFeeRate: 0 }),
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(result.current.protocolFeeRate).toBe(0.00045);
      expect(result.current.protocolFee).toBe(45);
    });

    it('should handle zero amount', async () => {
      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '0',
          }),
        { wrapper: createWrapper() },
      );

      deliverRates(quote(), quote());

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(result.current.protocolFee).toBe(0);
      expect(result.current.metamaskFee).toBe(0);
      expect(result.current.totalFee).toBe(0);
    });

    it('should handle empty amount string', async () => {
      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '',
          }),
        { wrapper: createWrapper() },
      );

      deliverRates(quote(), quote());

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(result.current.protocolFee).toBe(0);
      expect(result.current.metamaskFee).toBe(0);
      expect(result.current.totalFee).toBe(0);
    });
  });

  describe('Error handling', () => {
    it('should handle undefined fee rates from the provider', async () => {
      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
          }),
        { wrapper: createWrapper() },
      );

      deliverRates(
        { feeRate: 0.001, feeAmount: 100 },
        { feeRate: 0.001, feeAmount: 100 },
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(result.current.metamaskFee).toBeUndefined();
      expect(result.current.totalFee).toBeUndefined();
      expect(result.current.metamaskFeeRate).toBeUndefined();
      expect(result.current.protocolFeeRate).toBeUndefined();
    });

    it('keeps the fee unavailable instead of a zero when the first read fails', async () => {
      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
          }),
        { wrapper: createWrapper() },
      );

      deliverError('Network error');

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(result.current.error).toBe('Network error');
      expect(result.current.protocolFeeRate).toBeUndefined(); // unknown, never a zero
      expect(result.current.metamaskFeeRate).toBeUndefined();
      expect(result.current.totalFeeRate).toBeUndefined();
      expect(result.current.protocolFee).toBeUndefined();
      expect(result.current.metamaskFee).toBeUndefined();
      expect(result.current.totalFee).toBeUndefined();
      expect(result.current.undiscountedTotalFee).toBeUndefined();
    });

    it('should handle non-Error rejection', async () => {
      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
          }),
        { wrapper: createWrapper() },
      );

      deliverError('non-error value');

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(result.current.error).toBe('non-error value');
      expect(result.current.protocolFeeRate).toBeUndefined(); // unknown, never a zero
      expect(result.current.totalFee).toBeUndefined();
    });

    it('releases the close path: the read failure settles loading without a retry loop', async () => {
      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
          }),
        { wrapper: createWrapper() },
      );

      deliverError('Lighter fee quote unavailable');

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      // Core owns the re-reads; the hook settles unavailable on the failure
      // and must not keep restarting into loading on its own.
      expect(result.current.isLoadingMetamaskFee).toBe(false);
      expect(result.current.error).toBe('Lighter fee quote unavailable');
    });

    it('keeps the quoted fee and notes the error when a re-read fails', async () => {
      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
          }),
        { wrapper: createWrapper() },
      );

      deliverRates(
        quote({ protocolFeeRate: 0.00045, metamaskFeeRate: 0.001 }),
        quote({ protocolFeeRate: 0.00045, metamaskFeeRate: 0.001 }),
      );
      await waitFor(() => {
        expect(result.current.totalFeeRate).toBeCloseTo(0.00145);
      });

      deliverError('re-read failed');

      expect(result.current.error).toBe('re-read failed');
      expect(result.current.totalFeeRate).toBeCloseTo(0.00145);
    });

    it('recovers the quote when a read succeeds after a failure', async () => {
      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
          }),
        { wrapper: createWrapper() },
      );

      deliverError('Lighter fee quote unavailable');
      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      deliverRates(
        quote({ protocolFeeRate: 0.00005, metamaskFeeRate: 0.001 }),
        quote({ protocolFeeRate: 0.00005, metamaskFeeRate: 0.001 }),
      );

      await waitFor(() => {
        expect(result.current.protocolFeeRate).toBe(0.00005);
      });
      expect(result.current.error).toBeNull();
      expect(result.current.metamaskFeeRate).toBe(0.001);
      expect(result.current.totalFeeRate).toBeCloseTo(0.00105);
    });

    it('clears the quoted rates when the stream moves to another account', async () => {
      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
          }),
        { wrapper: createWrapper() },
      );

      deliverRates(
        quote({ protocolFeeRate: 0.00045, metamaskFeeRate: 0.001 }),
        quote({ protocolFeeRate: 0.00045, metamaskFeeRate: 0.001 }),
      );
      await waitFor(() => {
        expect(result.current.totalFeeRate).toBeCloseTo(0.00145);
      });

      deliverContextReset();

      expect(result.current.totalFeeRate).toBeUndefined();
      expect(result.current.protocolFeeRate).toBeUndefined();
      expect(result.current.isLoadingMetamaskFee).toBe(true);
>>>>>>> origin/main
    });

    it('should handle zero amount', async () => {
      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '0',
          }),
        { wrapper: createWrapper() },
      );

      deliverRates(quote(), quote());

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(result.current.totalFee).toBe(0);
      expect(result.current.protocolFee).toBe(0);
      expect(result.current.estimatedPoints).toBeUndefined();
    });

    it('should handle rewards enabled', async () => {
      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
          }),
        { wrapper: createWrapper() },
      );

      deliverRates(
        quote({ protocolFeeRate: 0.00045, metamaskFeeRate: 0.00045 }),
        quote({ protocolFeeRate: 0.00045, metamaskFeeRate: 0.00045 }),
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      // Comprehensive assertions to ensure reward paths are covered
      expect(result.current.totalFee).toBe(90); // 45 protocol + 45 metamask
      expect(result.current.protocolFee).toBe(45);
      expect(result.current.metamaskFee).toBe(45);
      expect(result.current.feeDiscountPercentage).toBeUndefined();
      expect(result.current.estimatedPoints).toBeUndefined();
      expect(result.current.bonusBips).toBeUndefined();
      expect(result.current.originalMetamaskFeeRate).toBe(0.00045);
    });
  });

  describe('Resolved fee from the fee-rates stream', () => {
    // The file-level Engine mock factory runs before mockEngineContext is
    // initialized, leaving Engine.context undefined. Wire it in for these
    // tests so the RewardsController calls are observable.
    const engineMock = jest.requireMock<{ context: unknown }>(
      '../../../../core/Engine',
    );
    let originalEngineContext: unknown;

    beforeEach(() => {
      originalEngineContext = engineMock.context;
      engineMock.context = mockEngineContext;
    });

    afterEach(() => {
      engineMock.context = originalEngineContext;
    });

    const renderOrderFees = () =>
      renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '10000',
          }),
        { wrapper: createWrapper() },
      );

    it('previews the rewards-discounted MetaMask rate without discounting it again', async () => {
      // calculateFees already repriced the 10 bip builder fee with a 20% VIP discount
      mockEngineContext.RewardsController.getPerpsDiscountForAccount.mockResolvedValue(
        2000,
      );
      const resolved = {
        feeRate: 0.00125,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0.0008,
        chargesMetamaskBuilderFee: true,
        feeSource: 'rewards',
        metamaskFeeDiscountBips: 2000,
        undiscountedMetamaskFeeRate: BUILDER_FEE_CONFIG.MaxFeeDecimal,
      } as FeeCalculationResult;

      const { result } = renderOrderFees();
      deliverRates(resolved, resolved);
      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(result.current.metamaskFeeRate).toBe(0.0008);
      expect(result.current.metamaskFee).toBeCloseTo(8);
      expect(result.current.originalMetamaskFeeRate).toBe(
        BUILDER_FEE_CONFIG.MaxFeeDecimal,
      );
      expect(result.current.feeDiscountPercentage).toBe(20);
      expect(result.current.totalFee).toBeCloseTo(12.5);
      expect(result.current.undiscountedTotalFee).toBeCloseTo(14.5);
      expect(
        mockEngineContext.RewardsController.getPerpsDiscountForAccount,
      ).not.toHaveBeenCalled();
    });

    it('releases the order button when rates arrive, before the points estimate', async () => {
      // The points estimate is presentation-only: the quoted fee must enable
      // the order button as soon as rates land, not wait for the estimate.
      let resolvePoints: (value: {
        pointsEstimate: number;
        bonusBips: number;
      }) => void = () => undefined;
      mockEngineContext.RewardsController.estimatePoints.mockImplementation(
        async () =>
          new Promise((resolve) => {
            resolvePoints = resolve;
          }),
      );
      const resolved = {
        feeRate: 0.00125,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0.0008,
        chargesMetamaskBuilderFee: true,
      } as FeeCalculationResult;

      const { result } = renderOrderFees();
      deliverRates(resolved, resolved);

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });
      expect(result.current.totalFee).toBeCloseTo(12.5);
      expect(result.current.estimatedPoints).toBeUndefined();

      await act(async () => {
        resolvePoints({ pointsEstimate: 120, bonusBips: 0 });
      });
      expect(result.current.estimatedPoints).toBe(120);
    });

    it('estimates points from the previewed MetaMask fee', async () => {
      mockEngineContext.RewardsController.getPerpsDiscountForAccount.mockResolvedValue(
        0,
      );
      const resolved = {
        feeRate: 0.00125,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0.0008,
        chargesMetamaskBuilderFee: true,
      } as FeeCalculationResult;

      const { result } = renderOrderFees();
      deliverRates(resolved, resolved);
      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      await waitFor(() => {
        expect(
          mockEngineContext.RewardsController.estimatePoints,
        ).toHaveBeenCalledWith(
          expect.objectContaining({
            activityContext: {
              perpsContext: expect.objectContaining({
                usdFeeValue: String(result.current.metamaskFee),
              }),
            },
          }),
        );
      });
    });

    it.each([
      { waiver: 'full', metamaskFeeRate: 0, discount: 100 },
      { waiver: 'partial', metamaskFeeRate: 0.0004, discount: 60 },
    ])(
      'previews a $waiver subscription waiver at the rate the stream returns',
      async ({ metamaskFeeRate, discount }) => {
        const resolved = {
          feeRate: 0.00045 + metamaskFeeRate,
          protocolFeeRate: 0.00045,
          metamaskFeeRate,
          chargesMetamaskBuilderFee: true,
          feeSource: 'subscription',
          metamaskFeeDiscountBips: discount * 100,
          undiscountedMetamaskFeeRate: BUILDER_FEE_CONFIG.MaxFeeDecimal,
        } as FeeCalculationResult;

        const { result } = renderOrderFees();
        deliverRates(resolved, resolved);
        await waitFor(() => {
          expect(result.current.isLoadingMetamaskFee).toBe(false);
        });

        expect(result.current.metamaskFeeRate).toBe(metamaskFeeRate);
        expect(result.current.metamaskFee).toBeCloseTo(10000 * metamaskFeeRate);
        expect(result.current.feeDiscountPercentage).toBe(discount);
        expect(result.current.feeDiscountKind).toBe('member');
        expect(result.current.originalMetamaskFeeRate).toBe(
          BUILDER_FEE_CONFIG.MaxFeeDecimal,
        );
      },
    );

    it('previews the default builder fee unchanged when no discount applies', async () => {
      const resolved = {
        feeRate: 0.00145,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: BUILDER_FEE_CONFIG.MaxFeeDecimal,
        chargesMetamaskBuilderFee: true,
        feeSource: 'default',
        metamaskFeeDiscountBips: 0,
        undiscountedMetamaskFeeRate: BUILDER_FEE_CONFIG.MaxFeeDecimal,
      } as FeeCalculationResult;

      const { result } = renderOrderFees();
      deliverRates(resolved, resolved);
      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(result.current.metamaskFeeRate).toBe(
        BUILDER_FEE_CONFIG.MaxFeeDecimal,
      );
      expect(result.current.metamaskFee).toBeCloseTo(10);
      expect(result.current.feeDiscountPercentage).toBe(0);
      expect(result.current.totalFee).toBe(result.current.undiscountedTotalFee);
    });

    it('reports no discount when the placement carries no builder fee', async () => {
      const resolved = {
        feeRate: 0.00045,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0,
        chargesMetamaskBuilderFee: false,
      } as FeeCalculationResult;

      const { result } = renderOrderFees();
      deliverRates(resolved, resolved);
      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(result.current.metamaskFeeRate).toBe(0);
      expect(result.current.originalMetamaskFeeRate).toBe(0);
      expect(result.current.feeDiscountPercentage).toBeUndefined();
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
        const resolved = {
          feeRate: 0.00095,
          protocolFeeRate: 0.00045,
          metamaskFeeRate: 0.0005,
          chargesMetamaskBuilderFee,
        } as FeeCalculationResult;

        const { result } = renderOrderFees();
        deliverRates(resolved, resolved);
        await waitFor(() => {
          expect(result.current.isLoadingMetamaskFee).toBe(false);
        });

        expect(result.current.metamaskFeeRate).toBe(0.0005);
        expect(result.current.metamaskFee).toBeCloseTo(5);
        expect(result.current.feeDiscountPercentage).toBeUndefined();
        expect(result.current.originalMetamaskFeeRate).toBe(0.0005);
        expect(result.current.undiscountedTotalFee).toBe(
          result.current.totalFee,
        );
      },
    );

    it('shows the applied discount when the venue floors the charged rate', async () => {
      // 3333 bips off 10 bips is 6.667 bips, floored to the 6.6 bips the venue
      // charges: the rates imply 34% while the resolver applied 33.33%
      const fees = applyFeeResolution({
        fees: {
          protocolFeeRate: 0.00045,
          metamaskFeeRate: BUILDER_FEE_CONFIG.MaxFeeDecimal,
          chargesMetamaskBuilderFee: true,
        },
        resolution: {
          source: 'subscription',
          discountBips: 3333,
          feeBips: 6.667,
          subscription: { eligible: true, reason: 'eligible' },
        },
        amount: '10000',
        chargesBuilderFee: true,
      });

      const { result } = renderOrderFees();
      deliverRates(fees, fees);
      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(result.current.metamaskFeeRate).toBe(0.00066);
      expect(result.current.feeDiscountPercentage).toBe(33.33);
      expect(result.current.originalMetamaskFeeRate).toBe(
        BUILDER_FEE_CONFIG.MaxFeeDecimal,
      );
      expect(result.current.undiscountedTotalFee).toBeCloseTo(14.5);
      expect(result.current.totalFee).toBeCloseTo(11.1);
    });

    describe('discount reported by the stream', () => {
      // The rate-based derivation the hook used before perps-controller 20
      // reported the discount (TAT-4055), kept to prove the two agree.
      const deriveDiscountFromRate = (fees: FeeCalculationResult) => {
        const rate = fees.metamaskFeeRate ?? 0;
        const undiscounted = fees.chargesMetamaskBuilderFee
          ? BUILDER_FEE_CONFIG.MaxFeeDecimal
          : rate;
        return {
          originalMetamaskFeeRate: undiscounted,
          feeDiscountPercentage: fees.chargesMetamaskBuilderFee
            ? Math.round((1 - rate / undiscounted) * BASIS_POINTS_DIVISOR) / 100
            : undefined,
        };
      };

      // A 10 bip Hyperliquid quote repriced by the controller's own resolver step
      const quoteFrom = (
        source: PerpsFeeSource,
        discountBips: number | undefined,
      ) =>
        applyFeeResolution({
          fees: {
            protocolFeeRate: 0.00045,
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
          amount: '10000',
          chargesBuilderFee: true,
        });

      it.each([
        { label: 'default', source: 'default', discountBips: undefined },
        {
          label: 'rewards with no discount',
          source: 'rewards',
          discountBips: 0,
        },
        { label: 'rewards partial', source: 'rewards', discountBips: 2000 },
        { label: 'rewards full', source: 'rewards', discountBips: 10000 },
        {
          label: 'subscription partial',
          source: 'subscription',
          discountBips: 6000,
        },
        {
          label: 'subscription full',
          source: 'subscription',
          discountBips: 10000,
        },
      ] as const)(
        'matches the rate-derived fee preview for $label',
        async ({ source, discountBips }) => {
          const fees = quoteFrom(source, discountBips);
          const derived = deriveDiscountFromRate(fees);

          const { result } = renderOrderFees();
          deliverRates(fees, fees);
          await waitFor(() => {
            expect(result.current.isLoadingMetamaskFee).toBe(false);
          });

          expect(fees.feeSource).toBe(source);
          expect(result.current.feeDiscountPercentage).toBe(
            (fees.metamaskFeeDiscountBips ?? 0) / 100,
          );
          expect(result.current.feeDiscountPercentage).toBe(
            derived.feeDiscountPercentage,
          );
          expect(result.current.originalMetamaskFeeRate).toBe(
            fees.undiscountedMetamaskFeeRate,
          );
          expect(result.current.originalMetamaskFeeRate).toBe(
            derived.originalMetamaskFeeRate,
          );
          expect(result.current.undiscountedTotalFee).toBeCloseTo(
            10000 * (0.00045 + (fees.undiscountedMetamaskFeeRate ?? 0)),
          );
          expect(result.current.metamaskFeeRate).toBe(fees.metamaskFeeRate);
          expect(result.current.totalFee).toBeCloseTo(fees.feeAmount ?? 0);
          expect(
            mockEngineContext.RewardsController.estimatePoints,
          ).toHaveBeenCalledWith(
            expect.objectContaining({
              activityContext: {
                perpsContext: expect.objectContaining({
                  usdFeeValue: (10000 * (fees.metamaskFeeRate ?? 0)).toString(),
                }),
              },
            }),
          );
        },
      );
    });
  });

  describe('Fee Rate Breakdown', () => {
    it('does not set taker/maker rates, and leaves them undefined, when includeFeeRateBreakdown is omitted', async () => {
      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
          }),
        { wrapper: createWrapper() },
      );

      deliverRates(
        quote({ protocolFeeRate: 0.00045, metamaskFeeRate: 0.0001 }),
        quote({ protocolFeeRate: 0.00015, metamaskFeeRate: 0.0001 }),
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(subscribeToFeeRates).toHaveBeenCalledTimes(1);
      expect(result.current.takerFeeRate).toBeUndefined();
      expect(result.current.makerFeeRate).toBeUndefined();
    });

    it('resolves both taker and maker combined rates from the stream pair when includeFeeRateBreakdown is requested', async () => {
      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'limit',
            amount: '100000',
            includeFeeRateBreakdown: true,
          }),
        { wrapper: createWrapper() },
      );

      deliverRates(
        quote({ protocolFeeRate: 0.00045, metamaskFeeRate: 0.0001 }),
        quote({ protocolFeeRate: 0.00015, metamaskFeeRate: 0.0001 }),
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(subscribeToFeeRates).toHaveBeenCalledTimes(1);
      expect(result.current.takerFeeRate).toBeCloseTo(0.00055);
      expect(result.current.makerFeeRate).toBeCloseTo(0.00025);
      // The primary $ fee still reflects only this order's resolved side.
      expect(result.current.totalFeeRate).toBeCloseTo(0.00055);
    });

    it('maps this order side to makerFeeRate for a maker order', async () => {
      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'limit',
            amount: '100000',
            limitPrice: '49500',
            direction: 'long',
            currentAskPrice: 50001,
            currentBidPrice: 49999,
            includeFeeRateBreakdown: true,
          }),
        { wrapper: createWrapper() },
      );

      deliverRates(
        quote({ protocolFeeRate: 0.00045, metamaskFeeRate: 0 }),
        quote({ protocolFeeRate: 0.00015, metamaskFeeRate: 0 }),
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(result.current.makerFeeRate).toBeCloseTo(0.00015);
      expect(result.current.takerFeeRate).toBeCloseTo(0.00045);
    });

    it('drops the maker rate while the market quote is pending', async () => {
      mockCalculateFees
        .mockResolvedValueOnce({
          feeRate: 0.00015,
          protocolFeeRate: 0.00015,
          metamaskFeeRate: 0,
        })
        .mockReturnValueOnce(new Promise(() => undefined));
      const { result, rerender } = renderHook(
        (props: { orderType: 'market' | 'limit' }) =>
          usePerpsOrderFees({
            ...props,
            amount: '1000',
            direction: 'long',
            limitPrice: '49000',
            currentAskPrice: 50000,
            currentBidPrice: 49900,
          }),
        {
          initialProps: { orderType: 'limit' as 'market' | 'limit' },
          wrapper: createWrapper(),
        },
      );
      await waitFor(() => {
        expect(result.current.totalFeeRate).toBe(0.00015);
      });
      expect(mockCalculateFees).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ orderType: 'limit', isMaker: true }),
      );

      rerender({ orderType: 'market' });

      expect(result.current.totalFeeRate).toBeUndefined();
      expect(result.current.totalFee).toBeUndefined();
    });

    it('keeps the rate while an amount change is re-quoted', async () => {
      mockCalculateFees
        .mockResolvedValueOnce({
          feeRate: 0.00045,
          protocolFeeRate: 0.00045,
          metamaskFeeRate: 0,
        })
        .mockReturnValueOnce(new Promise(() => undefined));
      const { result, rerender } = renderHook(
        ({ amount }) => usePerpsOrderFees({ orderType: 'market', amount }),
        { initialProps: { amount: '1000' }, wrapper: createWrapper() },
      );
      await waitFor(() => {
        expect(result.current.totalFeeRate).toBe(0.00045);
      });

      rerender({ amount: '2000' });

      expect(result.current.totalFeeRate).toBe(0.00045);
    });
  });

  describe('MetaMask fee integration', () => {
    it('should include MetaMask fees in total calculation', async () => {
      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
          }),
        { wrapper: createWrapper() },
      );

      deliverRates(
        quote({ protocolFeeRate: 0.00045, metamaskFeeRate: 0.01 }),
        quote({ protocolFeeRate: 0.00045, metamaskFeeRate: 0.01 }),
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(result.current.metamaskFeeRate).toBe(0.01);
      expect(result.current.metamaskFee).toBe(1000); // 100000 * 0.01
      expect(result.current.totalFee).toBe(1045); // 45 + 1000
    });
  });
});

describe('formatFeeRate', () => {
  it('should format fee rate as percentage', () => {
    expect(formatFeeRate(0.00045)).toBe('0.045%');
    expect(formatFeeRate(0.00015)).toBe('0.015%');
    expect(formatFeeRate(0.01)).toBe('1.000%');
    expect(formatFeeRate(0)).toBe('0.000%');
  });

  it('should handle very small fee rates', () => {
    expect(formatFeeRate(0.000001)).toBe('0.000%');
    expect(formatFeeRate(0.00001)).toBe('0.001%');
  });

  it('should handle large fee rates', () => {
    expect(formatFeeRate(0.1)).toBe('10.000%');
    expect(formatFeeRate(1)).toBe('100.000%');
  });

  it('should handle invalid values', () => {
    expect(formatFeeRate(undefined)).toBe('--%');
    expect(formatFeeRate(null)).toBe('--%');
    expect(formatFeeRate(NaN)).toBe('--%');
  });
});

describe('clearRewardsCaches', () => {
  it('should clear all rewards caches', () => {
    // Act
    clearRewardsCaches();

    // Assert - Function should execute without throwing errors
    // The cache clearing is tested implicitly through hook behavior
    expect(true).toBe(true);
  });
});
  describe('usePerpsOrderFees - Maker/Taker Determination', () => {
    // The fee-rates stream delivers both sides at once; the hook derives the
    // order's side from the order inputs and prices from that side's quote.
    const deliverTwoSidedQuote = (): void => {
      deliverRates(
        quote({ protocolFeeRate: 0.00045, metamaskFeeRate: 0 }),
        quote({ protocolFeeRate: 0.00015, metamaskFeeRate: 0 }),
      );
    };

    it('treats market orders as taker regardless of price', async () => {
      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
            direction: 'long',
            currentAskPrice: 50001,
            currentBidPrice: 49999,
          }),
        { wrapper: createWrapper() },
      );

      deliverTwoSidedQuote();
      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(result.current.protocolFeeRate).toBe(0.00045);
    });

    it('uses maker pricing for post-only Chase orders', async () => {
      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'chase',
            amount: '100000',
            direction: 'long',
            providerId: 'hyperliquid',
          }),
        { wrapper: createWrapper() },
      );

      expect(subscribeToFeeRates).toHaveBeenCalledWith(
        expect.objectContaining({
          symbol: 'BTC',
          providerId: 'hyperliquid',
        }),
      );

      deliverTwoSidedQuote();
      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(result.current.protocolFeeRate).toBe(0.00015);
    });

    it.each([
      [
        'treats buy limit above ask as taker when price would execute immediately',
        { limitPrice: '50100' },
      ],
      ['treats buy limit at ask price as taker', { limitPrice: '50001' }],
      [
        'treats buy limit below ask as maker when price goes to order book',
        { limitPrice: '49500' },
      ],
    ] as const)(
      '%s (long direction)',
      async (_name, { limitPrice }) => {
        const { result } = renderHook(
          () =>
            usePerpsOrderFees({
              orderType: 'limit',
              amount: '100000',
              limitPrice,
              direction: 'long',
              currentAskPrice: 50001,
              currentBidPrice: 49999,
            }),
          { wrapper: createWrapper() },
        );

        deliverTwoSidedQuote();
        await waitFor(() => {
          expect(result.current.isLoadingMetamaskFee).toBe(false);
        });

        expect(result.current.protocolFeeRate).toBe(
          limitPrice === '49500' ? 0.00015 : 0.00045,
        );
      },
    );

    it.each([
      [
        'treats sell limit below bid as taker when price would execute immediately',
        { limitPrice: '49900' },
      ],
      ['treats sell limit at bid price as taker', { limitPrice: '49999' }],
      [
        'treats sell limit above bid as maker when price goes to order book',
        { limitPrice: '50500' },
      ],
    ] as const)(
      '%s (short direction)',
      async (_name, { limitPrice }) => {
        const { result } = renderHook(
          () =>
            usePerpsOrderFees({
              orderType: 'limit',
              amount: '100000',
              limitPrice,
              direction: 'short',
              currentAskPrice: 50001,
              currentBidPrice: 49999,
            }),
          { wrapper: createWrapper() },
        );

        deliverTwoSidedQuote();
        await waitFor(() => {
          expect(result.current.isLoadingMetamaskFee).toBe(false);
        });

        expect(result.current.protocolFeeRate).toBe(
          limitPrice === '50500' ? 0.00015 : 0.00045,
        );
      },
    );

    it.each([
      ['defaults to taker when currentPrice is missing', {}],
      [
        'defaults to taker when limitPrice is empty string',
        { limitPrice: '' },
      ],
      ['defaults to taker when limitPrice is NaN', { limitPrice: 'invalid' }],
      ['defaults to taker when limitPrice is zero', { limitPrice: '0' }],
      ['defaults to taker when limitPrice is negative', { limitPrice: '-1000' }],
      ['defaults to taker when direction is missing', { limitPrice: '49500' }],
      [
        'defaults to taker when bid and ask are unavailable',
        { limitPrice: '49500', direction: 'long' as const },
      ],
    ] as const)('%s', async (_name, params) => {
      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'limit',
            amount: '100000',
            ...params,
          }),
        { wrapper: createWrapper() },
      );

      deliverTwoSidedQuote();
      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(result.current.protocolFeeRate).toBe(0.00045);
    });

    it('applies maker and taker fee rates from the streamed pair', async () => {
      const { result, rerender } = renderHook(
        ({ amount }: { amount: string }) =>
          usePerpsOrderFees({
            orderType: 'limit',
            amount,
            limitPrice: '49500',
            direction: 'long',
            currentAskPrice: 50001,
            currentBidPrice: 49999,
          }),
        {
          initialProps: { amount: '500000' },
          wrapper: createWrapper(),
        },
      );

      deliverTwoSidedQuote();
      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(result.current.protocolFeeRate).toBe(0.00015);
      expect(result.current.protocolFee).toBeCloseTo(75, 10); // 500000 * 0.00015

      // The same streamed rate reprices with the amount.
      rerender({ amount: '100000' });
      expect(result.current.protocolFee).toBeCloseTo(15, 10);
    });

    it('re-derives the order side when the limit price changes', async () => {
      const { result, rerender } = renderHook(
        ({ limitPrice }: { limitPrice: string }) =>
          usePerpsOrderFees({
            orderType: 'limit',
            amount: '100000',
            limitPrice,
            direction: 'long',
            currentAskPrice: 50001,
            currentBidPrice: 49999,
          }),
        {
          initialProps: { limitPrice: '49500' },
          wrapper: createWrapper(),
        },
      );

      deliverTwoSidedQuote();
      await waitFor(() => {
        expect(result.current.protocolFeeRate).toBe(0.00015);
      });

      // The side change resubscribes; the re-read delivers the fresh pair.
      rerender({ limitPrice: '50100' });
      deliverTwoSidedQuote();
      await waitFor(() => {
        expect(result.current.protocolFeeRate).toBe(0.00045);
      });
    });
  });

  describe('usePerpsOrderFees - rewards interplay', () => {
    beforeEach(() => {
      mockControllerMessenger.call.mockReset();
    });

    it('calculates fees without crashing when rewards estimation succeeds', async () => {
      mockControllerMessenger.call.mockImplementation((method: string) => {
        if (method === 'RewardsController:getPerpsDiscountForAccount') {
          return Promise.resolve(0);
        }
        if (method === 'RewardsController:estimatePoints') {
          return Promise.resolve({ pointsEstimate: 100, bonusBips: 200 });
        }
        return Promise.resolve();
      });

      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
          }),
        { wrapper: createWrapper() },
      );

      deliverRates(
        quote({ protocolFeeRate: 0.00045, metamaskFeeRate: 0.00045 }),
        quote({ protocolFeeRate: 0.00045, metamaskFeeRate: 0.00045 }),
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(result.current.error).toBeNull();
      expect(result.current.totalFee).toBeGreaterThan(0);
    });

    it('handles edge case rewards data without crashing', async () => {
      mockControllerMessenger.call.mockImplementation((method: string) => {
        if (method === 'RewardsController:getPerpsDiscountForAccount') {
          return Promise.resolve(0);
        }
        if (method === 'RewardsController:estimatePoints') {
          return Promise.resolve({ pointsEstimate: 100, bonusBips: -10000 });
        }
        return Promise.resolve();
      });

      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
          }),
        { wrapper: createWrapper() },
      );

      deliverRates(
        quote({ protocolFeeRate: 0.00045, metamaskFeeRate: 0.00045 }),
        quote({ protocolFeeRate: 0.00045, metamaskFeeRate: 0.00045 }),
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(result.current.error).toBeNull();
      expect(result.current.totalFee).toBeGreaterThan(0);
    });

    it('keeps the quoted fees when the points estimation API fails', async () => {
      mockControllerMessenger.call.mockImplementation((method: string) => {
        if (method === 'RewardsController:getPerpsDiscountForAccount') {
          return Promise.resolve(0);
        }
        if (method === 'RewardsController:estimatePoints') {
          return Promise.reject(new Error('Points estimation failed'));
        }
        return Promise.resolve();
      });

      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
          }),
        { wrapper: createWrapper() },
      );

      deliverRates(
        quote({ protocolFeeRate: 0.00045, metamaskFeeRate: 0.00045 }),
        quote({ protocolFeeRate: 0.00045, metamaskFeeRate: 0.00045 }),
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(result.current.error).toBeNull();
      expect(result.current.totalFee).toBe(90);
      expect(result.current.estimatedPoints).toBeUndefined();
    });

    it('handles invalid points calculation gracefully', async () => {
      mockControllerMessenger.call.mockImplementation((method: string) => {
        if (method === 'RewardsController:getPerpsDiscountForAccount') {
          return Promise.resolve(0);
        }
        if (method === 'RewardsController:estimatePoints') {
          return Promise.resolve({
            pointsEstimate: Number.NaN, // Invalid points estimate
            bonusBips: 200,
          });
        }
        return Promise.resolve();
      });

      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
          }),
        { wrapper: createWrapper() },
      );

      deliverRates(
        quote({ protocolFeeRate: 0.00045, metamaskFeeRate: 0.00045 }),
        quote({ protocolFeeRate: 0.00045, metamaskFeeRate: 0.00045 }),
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(result.current.estimatedPoints).toBeUndefined();
      expect(result.current.totalFee).toBe(90); // Core functionality still works
    });

    it('should handle invalid cached basePointsPerDollar gracefully', async () => {
      mockControllerMessenger.call.mockImplementation((method: string) => {
        if (method === 'RewardsController:estimatePoints') {
          return Promise.resolve({
            pointsEstimate: 100,
            bonusBips: 200,
          });
        }
        return Promise.resolve();
      });

      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
          }),
        { wrapper: createWrapper() },
      );

      deliverRates(
        quote({ protocolFeeRate: 0.00045, metamaskFeeRate: 0.00045 }),
        quote({ protocolFeeRate: 0.00045, metamaskFeeRate: 0.00045 }),
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      // Non-finite derived rates never reach the cache: the next quote
      // re-estimates instead of trusting an unusable base rate.
      expect(result.current.estimatedPoints).toBeDefined();
    });

    it('clears the points cache on component mount and handles unmount cleanly', async () => {
      const first = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
          }),
        { wrapper: createWrapper() },
      );

      deliverRates(
        quote({ protocolFeeRate: 0.00045, metamaskFeeRate: 0.00045 }),
        quote({ protocolFeeRate: 0.00045, metamaskFeeRate: 0.00045 }),
      );
      await waitFor(() => {
        expect(first.result.current.isLoadingMetamaskFee).toBe(false);
      });

      first.unmount();

      const second = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
          }),
        { wrapper: createWrapper() },
      );

      deliverRates(
        quote({ protocolFeeRate: 0.00045, metamaskFeeRate: 0.00045 }),
        quote({ protocolFeeRate: 0.00045, metamaskFeeRate: 0.00045 }),
      );
      await waitFor(() => {
        expect(second.result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(second.result.current.totalFee).toBeGreaterThan(0);
    });

    it('should handle invalid amount for points estimation', async () => {
      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '0', // Invalid amount - no points estimation
          }),
        { wrapper: createWrapper() },
      );

      deliverRates(
        quote({ protocolFeeRate: 0.00045, metamaskFeeRate: 0.00045 }),
        quote({ protocolFeeRate: 0.00045, metamaskFeeRate: 0.00045 }),
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(result.current.estimatedPoints).toBeUndefined();
      expect(result.current.totalFee).toBe(0);
    });
  });

