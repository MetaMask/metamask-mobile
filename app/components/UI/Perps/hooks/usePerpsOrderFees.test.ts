/* eslint-disable react/no-children-prop */
import React from 'react';
import { renderHook, waitFor } from '@testing-library/react-native';
import { Provider, useSelector } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { usePerpsTrading } from './usePerpsTrading';
import {
  usePerpsOrderFees,
  formatFeeRate,
  clearRewardsCaches,
} from './usePerpsOrderFees';
import {
  BASIS_POINTS_DIVISOR,
  BUILDER_FEE_CONFIG,
  type FeeCalculationParams,
  type FeeCalculationResult,
  type PerpsFeeSource,
} from '@metamask/perps-controller';
import { applyFeeResolution } from '@metamask/perps-controller/utils/subscriptionFeeWaiver';
import { formatCombinedFeePercentage } from '../utils/feeDiscount';

jest.mock('./usePerpsTrading');

// Retry delays are policy, not a subject of these tests: collapse them so
// the bounded retry settles inside the default test timeout.
jest.mock('../utils/feeQuoteRetry', () => ({
  ...jest.requireActual('../utils/feeQuoteRetry'),
  FEE_QUOTE_RETRY_DELAY_MS: 0,
}));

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

jest.mock('../../../../selectors/accountsController', () => ({
  selectSelectedInternalAccountFormattedAddress: jest
    .fn()
    .mockReturnValue('0x1234567890123456789012345678901234567890'),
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

const mockUsePerpsTrading = usePerpsTrading as jest.MockedFunction<
  typeof usePerpsTrading
>;
const mockUseSelector = useSelector as jest.MockedFunction<typeof useSelector>;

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

/**
 * Split plan (follow-up; this file predates the current size warning):
 * 1. Keep base fee calculation plus `formatFeeRate` in this file.
 * 2. Move maker/taker determination to `usePerpsOrderFees.makerTaker.test.ts`.
 * 3. Move enhanced errors, cache TTL, and lifecycle coverage to `usePerpsOrderFees.resilience.test.ts`.
 *
 * Shared controller/Redux builders should move to a sibling test helper first
 * so each suite can keep isolated AAA setup without duplicating mocks.
 */
describe('usePerpsOrderFees', () => {
  const mockCalculateFees = jest.fn<
    Promise<FeeCalculationResult>,
    [FeeCalculationParams]
  >();

  it('uses the resolved Core fee once and preserves grant attribution', async () => {
    mockCalculateFees.mockResolvedValue({
      feeRate: 0.0007,
      feeAmount: 0.7,
      protocolFeeRate: 0.00045,
      protocolFeeAmount: 0.45,
      metamaskFeeRate: 0.00025,
      metamaskFeeAmount: 0.25,
      feeSource: 'grant',
      metamaskFeeDiscountBips: 7500,
      undiscountedMetamaskFeeRate: 0.001,
    });
    const { result } = renderHook(() =>
      usePerpsOrderFees({ orderType: 'market', amount: '1000', symbol: 'BTC' }),
    );

    await waitFor(() =>
      expect(result.current.isLoadingMetamaskFee).toBe(false),
    );
    expect(result.current.metamaskFee).toBe(0.25);
    expect(result.current.totalFee).toBeCloseTo(0.7);
    expect(result.current.undiscountedTotalFee).toBeCloseTo(1.45);
    expect(result.current.feeDiscountPercentage).toBe(75);
    expect(result.current.feeSource).toBe('grant');
    expect(result.current.feeDiscountKind).toBe('promotional');
    expect(
      mockEngineContext.RewardsController.getPerpsDiscountForAccount,
    ).not.toHaveBeenCalled();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    clearRewardsCaches();

    // Mock Redux state selectors correctly based on the selector function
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
    mockUsePerpsTrading.mockReturnValue({
      calculateFees: mockCalculateFees,
      placeOrder: jest.fn(),
      cancelOrder: jest.fn(),
      editOrder: jest.fn(),
      closePosition: jest.fn(),
      getMarkets: jest.fn(),
      getPositions: jest.fn(),
      getAccountState: jest.fn(),
      subscribeToPrices: jest.fn(),
      subscribeToPositions: jest.fn(),
      subscribeToOrderFills: jest.fn(),
      depositWithConfirmation: jest.fn(),
      depositWithOrder: jest.fn(),
      clearDepositResult: jest.fn(),
      withdraw: jest.fn(),
      calculateLiquidationPrice: jest.fn(),
      previewPositionModify: jest.fn(),
      calculateMaintenanceMargin: jest.fn(),
      getMaxLeverage: jest.fn(),
      updatePositionTPSL: jest.fn(),
      updateMargin: jest.fn(),
      flipPosition: jest.fn(),
      validateOrder: jest.fn(),
      validateClosePosition: jest.fn(),
      validateWithdrawal: jest.fn(),
      getFunding: jest.fn(),
      getOrders: jest.fn(),
      getOrderFills: jest.fn(),
    });
  });

  describe('Fee calculation', () => {
    it('should calculate fees for market orders', async () => {
      const mockFeeResult: FeeCalculationResult = {
        feeRate: 0.00045, // 0.045% total
        feeAmount: 45,
        protocolFeeRate: 0.00045, // 0.045% protocol
        metamaskFeeRate: 0, // 0% MetaMask currently
      };
      mockCalculateFees.mockResolvedValue(mockFeeResult);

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

      // Wait for async calculation
      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      // Verify calculated fees
      expect(mockCalculateFees).toHaveBeenCalledWith({
        orderType: 'market',
        isMaker: false,
        amount: '100000',
        symbol: 'ETH',
      });
      expect(result.current.protocolFeeRate).toBe(0.00045);
      expect(result.current.protocolFee).toBe(45); // 100000 * 0.00045
      expect(result.current.metamaskFeeRate).toBe(0); // 0% currently
      expect(result.current.metamaskFee).toBe(0); // 100000 * 0
      expect(result.current.totalFee).toBe(45); // protocol + metamask
    });

    it('routes TWAP fee quotes to the selected provider', async () => {
      mockCalculateFees.mockResolvedValue({
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0,
      });

      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'twap',
            amount: '1000',
            symbol: 'BTC',
            providerId: 'hyperliquid',
          }),
        { wrapper: createWrapper() },
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(mockCalculateFees).toHaveBeenCalledWith({
        orderType: 'twap',
        isMaker: false,
        amount: '1000',
        symbol: 'BTC',
        providerId: 'hyperliquid',
      });
      expect(result.current.protocolFeeRate).toBe(0.00045);
      expect(result.current.metamaskFeeRate).toBe(0);
    });

    it('uses controller default routing for strategy fees without a provider route', async () => {
      mockCalculateFees.mockResolvedValue({
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0,
      });
      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'twap',
            amount: '1000',
            symbol: 'BTC',
          }),
        { wrapper: createWrapper() },
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(mockCalculateFees).toHaveBeenCalledWith({
        orderType: 'twap',
        isMaker: false,
        amount: '1000',
        symbol: 'BTC',
      });
      expect(result.current.protocolFeeRate).toBe(0.00045);
      expect(result.current.metamaskFeeRate).toBe(0);
    });

    it('derives total fees from protocol and MetaMask rates when provider fee amount is stale', async () => {
      const mockFeeResult: FeeCalculationResult = {
        feeRate: 0.0005,
        feeAmount: 999,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0.00005,
      };
      mockCalculateFees.mockResolvedValue(mockFeeResult);

      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '120',
          }),
        { wrapper: createWrapper() },
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(result.current.protocolFee).toBeCloseTo(0.054, 10);
      expect(result.current.metamaskFee).toBeCloseTo(0.006, 10);
      expect(result.current.totalFee).toBeCloseTo(0.06, 10);
    });

    it('calculates fees for limit orders as maker', async () => {
      const mockFeeResult: FeeCalculationResult = {
        feeRate: 0.00015, // 0.015% total
        feeAmount: 15,
        protocolFeeRate: 0.00015, // 0.015% protocol
        metamaskFeeRate: 0, // 0% MetaMask currently
      };
      mockCalculateFees.mockResolvedValue(mockFeeResult);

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

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(mockCalculateFees).toHaveBeenCalledWith({
        orderType: 'limit',
        isMaker: true,
        amount: '100000',
        symbol: 'ETH',
      });
      expect(result.current.protocolFeeRate).toBe(0.00015);
      expect(result.current.protocolFee).toBeCloseTo(15, 10);
    });

    it('should calculate fees for limit orders as taker', async () => {
      const mockFeeResult: FeeCalculationResult = {
        feeRate: 0.00045, // 0.045% total
        feeAmount: 45,
        protocolFeeRate: 0.00045, // 0.045% protocol
        metamaskFeeRate: 0, // 0% MetaMask currently
      };
      mockCalculateFees.mockResolvedValue(mockFeeResult);

      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'limit',
            amount: '100000',
          }),
        { wrapper: createWrapper() },
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(mockCalculateFees).toHaveBeenCalledWith({
        orderType: 'limit',
        isMaker: false,
        amount: '100000',
        symbol: 'ETH',
      });
      expect(result.current.protocolFeeRate).toBe(0.00045);
      expect(result.current.protocolFee).toBe(45);
    });

    it('should handle zero amount', async () => {
      const mockFeeResult: FeeCalculationResult = {
        feeRate: 0.00045,
        feeAmount: 0,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0,
      };
      mockCalculateFees.mockResolvedValue(mockFeeResult);

      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '0',
          }),
        { wrapper: createWrapper() },
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(result.current.protocolFee).toBe(0);
      expect(result.current.metamaskFee).toBe(0);
      expect(result.current.totalFee).toBe(0);
    });

    it('should handle empty amount string', async () => {
      const mockFeeResult: FeeCalculationResult = {
        feeRate: 0.00045,
        feeAmount: 0,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0,
      };
      mockCalculateFees.mockResolvedValue(mockFeeResult);

      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '',
          }),
        { wrapper: createWrapper() },
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(result.current.protocolFee).toBe(0);
      expect(result.current.metamaskFee).toBe(0);
      expect(result.current.totalFee).toBe(0);
    });
  });

  describe('Error handling', () => {
    it('should handle undefined fee rates from provider', async () => {
      mockCalculateFees.mockResolvedValue({
        feeRate: 0.001,
        feeAmount: 100,
        metamaskFeeRate: undefined,
        protocolFeeRate: undefined,
      });

      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
          }),
        { wrapper: createWrapper() },
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(result.current.metamaskFee).toBe(0);
      expect(result.current.totalFee).toBe(0);
      expect(result.current.metamaskFeeRate).toBeUndefined();
      expect(result.current.protocolFeeRate).toBeUndefined();
    });

    it('keeps the fee unavailable instead of a zero when the quote fails', async () => {
      mockCalculateFees.mockRejectedValue(new Error('Network error'));

      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
          }),
        { wrapper: createWrapper() },
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(result.current.error).toBe('Network error');
      expect(result.current.protocolFeeRate).toBeUndefined(); // unknown, never a zero
      expect(result.current.metamaskFeeRate).toBeUndefined();
      expect(result.current.totalFeeRate).toBeUndefined();
    });

    it('should handle non-Error rejection', async () => {
      mockCalculateFees.mockRejectedValue('Unknown error');

      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
          }),
        { wrapper: createWrapper() },
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(result.current.error).toBe('Failed to fetch fees');
      expect(result.current.protocolFeeRate).toBeUndefined(); // unknown, never a zero
    });

    it('stops at the bounded attempt budget and settles unavailable', async () => {
      mockCalculateFees.mockRejectedValue(
        new Error('Lighter fee quote unavailable'),
      );

      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
          }),
        { wrapper: createWrapper() },
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(mockCalculateFees).toHaveBeenCalledTimes(3);
      expect(result.current.error).toBe('Lighter fee quote unavailable');
      expect(result.current.protocolFeeRate).toBeUndefined();
      expect(result.current.metamaskFeeRate).toBeUndefined();
      expect(result.current.totalFeeRate).toBeUndefined();
      expect(result.current.takerFeeRate).toBeUndefined();
      expect(result.current.makerFeeRate).toBeUndefined();
    });

    it('retries the quote and recovers when the venue becomes ready', async () => {
      mockCalculateFees
        .mockRejectedValueOnce(new Error('Lighter fee quote unavailable'))
        .mockResolvedValueOnce({
          feeRate: 0.00105,
          protocolFeeRate: 0.00005,
          metamaskFeeRate: 0.001,
          chargesMetamaskBuilderFee: true,
        });

      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
          }),
        { wrapper: createWrapper() },
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(mockCalculateFees).toHaveBeenCalledTimes(2);
      expect(result.current.error).toBeNull();
      expect(result.current.protocolFeeRate).toBe(0.00005);
      expect(result.current.metamaskFeeRate).toBe(0.001);
      expect(result.current.totalFeeRate).toBeCloseTo(0.00105);
    });

    it('prices the Lighter integrator fee into the combined caption rate', async () => {
      // A MetaMask-tier Lighter quote: the account's venue taker fee plus the
      // 10 bps MetaMask integrator fee, the shape calculateFees resolves.
      mockCalculateFees.mockResolvedValue({
        feeRate: 0.00105,
        protocolFeeRate: 0.00005,
        metamaskFeeRate: 0.001,
        chargesMetamaskBuilderFee: true,
        feeSource: 'default',
        metamaskFeeDiscountBips: 0,
        undiscountedMetamaskFeeRate: 0.001,
      });

      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
            providerId: 'lighter',
          }),
        { wrapper: createWrapper() },
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(result.current.protocolFeeRate).toBe(0.00005);
      expect(result.current.metamaskFeeRate).toBe(0.001);
      expect(result.current.totalFeeRate).toBeCloseTo(0.00105);
      expect(
        formatCombinedFeePercentage(
          result.current.protocolFeeRate,
          result.current.metamaskFeeRate,
        ),
      ).toBe('0.105');
    });

    it('should handle zero amount', async () => {
      const mockFeeResult: FeeCalculationResult = {
        feeRate: 0.00045,
        feeAmount: 0,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0,
      };
      mockCalculateFees.mockResolvedValue(mockFeeResult);

      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '0',
          }),
        { wrapper: createWrapper() },
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(result.current.totalFee).toBe(0);
      expect(result.current.protocolFee).toBe(0);
      expect(result.current.estimatedPoints).toBeUndefined();
    });

    it('should handle rewards enabled', async () => {
      const mockFeeResult: FeeCalculationResult = {
        feeRate: 0.00045,
        feeAmount: 45,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0.00045, // Non-zero to test discount path
      };
      mockCalculateFees.mockResolvedValue(mockFeeResult);

      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
          }),
        { wrapper: createWrapper() },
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

  describe('Resolved fee from calculateFees', () => {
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
      mockCalculateFees.mockResolvedValue({
        feeRate: 0.00125,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0.0008,
        chargesMetamaskBuilderFee: true,
        feeSource: 'rewards',
        metamaskFeeDiscountBips: 2000,
        undiscountedMetamaskFeeRate: BUILDER_FEE_CONFIG.MaxFeeDecimal,
      });

      const { result } = renderOrderFees();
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

    it('estimates points from the previewed MetaMask fee', async () => {
      mockCalculateFees.mockResolvedValue({
        feeRate: 0.00125,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0.0008,
        chargesMetamaskBuilderFee: true,
      });

      const { result } = renderOrderFees();
      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(
        mockEngineContext.RewardsController.estimatePoints,
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          activityContext: {
            perpsContext: expect.objectContaining({
              usdFeeValue: result.current.metamaskFee.toString(),
            }),
          },
        }),
      );
    });

    it.each([
      { waiver: 'full', metamaskFeeRate: 0, discount: 100 },
      { waiver: 'partial', metamaskFeeRate: 0.0004, discount: 60 },
    ])(
      'previews a $waiver subscription waiver at the rate calculateFees returns',
      async ({ metamaskFeeRate, discount }) => {
        mockCalculateFees.mockResolvedValue({
          feeRate: 0.00045 + metamaskFeeRate,
          protocolFeeRate: 0.00045,
          metamaskFeeRate,
          chargesMetamaskBuilderFee: true,
          feeSource: 'subscription',
          metamaskFeeDiscountBips: discount * 100,
          undiscountedMetamaskFeeRate: BUILDER_FEE_CONFIG.MaxFeeDecimal,
        });

        const { result } = renderOrderFees();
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
      mockCalculateFees.mockResolvedValue({
        feeRate: 0.00145,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: BUILDER_FEE_CONFIG.MaxFeeDecimal,
        chargesMetamaskBuilderFee: true,
        feeSource: 'default',
        metamaskFeeDiscountBips: 0,
        undiscountedMetamaskFeeRate: BUILDER_FEE_CONFIG.MaxFeeDecimal,
      });

      const { result } = renderOrderFees();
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
      mockCalculateFees.mockResolvedValue({
        feeRate: 0.00045,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0,
        chargesMetamaskBuilderFee: false,
      });

      const { result } = renderOrderFees();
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
        mockCalculateFees.mockResolvedValue({
          feeRate: 0.00095,
          protocolFeeRate: 0.00045,
          metamaskFeeRate: 0.0005,
          chargesMetamaskBuilderFee,
        });

        const { result } = renderOrderFees();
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
      mockCalculateFees.mockResolvedValue(fees);

      const { result } = renderOrderFees();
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

    describe('discount reported by calculateFees', () => {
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
          mockCalculateFees.mockResolvedValue(fees);

          const { result } = renderOrderFees();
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

  describe('Loading states', () => {
    it('should show loading state during fee calculation', async () => {
      // Create a deferred promise that we can control
      const deferred: {
        promise: Promise<FeeCalculationResult>;
        resolve: (value: FeeCalculationResult) => void;
      } = (() => {
        let resolve: (value: FeeCalculationResult) => void = () => true;
        const promise = new Promise<FeeCalculationResult>((res) => {
          resolve = res;
        });
        return { promise, resolve };
      })();

      mockCalculateFees.mockReturnValue(deferred.promise);

      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
          }),
        { wrapper: createWrapper() },
      );

      // Should be loading initially
      expect(result.current.isLoadingMetamaskFee).toBe(true);

      // Resolve the calculation
      deferred.resolve({
        feeRate: 0.00045,
        feeAmount: 45,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0,
      });

      // Wait for loading to complete
      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });
    });
  });

  describe('Re-calculation on parameter changes', () => {
    it('should recalculate when order type changes', async () => {
      const mockMarketFeeResult: FeeCalculationResult = {
        feeRate: 0.00045,
        feeAmount: 45,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0,
      };
      const mockLimitFeeResult: FeeCalculationResult = {
        feeRate: 0.00015,
        feeAmount: 15,
        protocolFeeRate: 0.00015,
        metamaskFeeRate: 0,
      };

      const updatedMockMarketFeeResult: FeeCalculationResult = {
        ...mockMarketFeeResult,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0,
      };
      const updatedMockLimitFeeResult: FeeCalculationResult = {
        ...mockLimitFeeResult,
        protocolFeeRate: 0.00015,
        metamaskFeeRate: 0,
      };
      mockCalculateFees
        .mockResolvedValueOnce(updatedMockMarketFeeResult)
        .mockResolvedValueOnce(updatedMockLimitFeeResult);

      const { result, rerender } = renderHook(
        (props: {
          orderType: 'market' | 'limit';
          amount: string;
          isMaker: boolean;
        }) => usePerpsOrderFees(props),
        {
          initialProps: {
            orderType: 'market' as 'market' | 'limit',
            amount: '100000',
            isMaker: false,
          },
          wrapper: createWrapper(),
        },
      );

      await waitFor(() => {
        expect(result.current.protocolFeeRate).toBe(0.00045);
      });

      // Change to limit order
      rerender({
        orderType: 'limit' as 'market' | 'limit',
        amount: '100000',
        isMaker: true,
      });

      await waitFor(() => {
        expect(result.current.protocolFeeRate).toBe(0.00015);
      });

      expect(mockCalculateFees).toHaveBeenCalledTimes(2);
    });

    it('should recalculate when amount changes', async () => {
      mockCalculateFees
        .mockResolvedValueOnce({
          feeRate: 0.00045,
          feeAmount: 45,
          protocolFeeRate: 0.00045,
          metamaskFeeRate: 0,
        })
        .mockResolvedValueOnce({
          feeRate: 0.00045,
          feeAmount: 90,
          protocolFeeRate: 0.00045,
          metamaskFeeRate: 0,
        });

      const { result, rerender } = renderHook(
        ({ amount }) => usePerpsOrderFees({ orderType: 'market', amount }),
        {
          initialProps: { amount: '100000' },
          wrapper: createWrapper(),
        },
      );

      await waitFor(() => {
        expect(result.current.protocolFee).toBe(45);
      });

      rerender({ amount: '200000' });

      await waitFor(() => {
        expect(result.current.protocolFee).toBe(90);
      });
    });
  });

  describe('MetaMask fee integration', () => {
    it('should include MetaMask fees in total calculation', async () => {
      const mockFeeResult: FeeCalculationResult = {
        feeRate: 0.01045, // 0.045% protocol + 1% MetaMask = 1.045% total
        feeAmount: 1045,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0.01,
      };
      mockCalculateFees.mockResolvedValue(mockFeeResult);

      // The provider now returns MetaMask fee directly

      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
          }),
        { wrapper: createWrapper() },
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
    expect(formatFeeRate(undefined)).toBe('N/A');
    expect(formatFeeRate(null)).toBe('N/A');
    expect(formatFeeRate(NaN)).toBe('N/A');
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
  const mockCalculateFees = jest.fn<
    Promise<FeeCalculationResult>,
    [FeeCalculationParams]
  >();

  beforeEach(() => {
    jest.clearAllMocks();
    clearRewardsCaches();
    mockControllerMessenger.call.mockReset();
    mockUseSelector.mockImplementation((selectorFn) => {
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

      try {
        return selectorFn(mockState);
      } catch (error) {
        // Fallback to string-based selector detection for mock state
        // eslint-disable-next-line no-console
        console.debug('Selector fallback:', error);
        const selectorStr = selectorFn.toString();
        if (
          selectorStr.includes('rewards') ||
          selectorStr.includes('Rewards')
        ) {
          return true;
        }
        if (
          selectorStr.includes('address') ||
          selectorStr.includes('Address')
        ) {
          return TEST_CONSTANTS.MOCK_ADDRESS;
        }
        if (selectorStr.includes('chain') || selectorStr.includes('Chain')) {
          return '0xa4b1';
        }
        return undefined;
      }
    });
    mockUsePerpsTrading.mockReturnValue({
      calculateFees: mockCalculateFees,
      placeOrder: jest.fn(),
      cancelOrder: jest.fn(),
      editOrder: jest.fn(),
      closePosition: jest.fn(),
      getMarkets: jest.fn(),
      getPositions: jest.fn(),
      getAccountState: jest.fn(),
      subscribeToPrices: jest.fn(),
      subscribeToPositions: jest.fn(),
      subscribeToOrderFills: jest.fn(),
      depositWithConfirmation: jest.fn(),
      depositWithOrder: jest.fn(),
      clearDepositResult: jest.fn(),
      withdraw: jest.fn(),
      calculateLiquidationPrice: jest.fn(),
      previewPositionModify: jest.fn(),
      calculateMaintenanceMargin: jest.fn(),
      getMaxLeverage: jest.fn(),
      updatePositionTPSL: jest.fn(),
      updateMargin: jest.fn(),
      flipPosition: jest.fn(),
      validateOrder: jest.fn(),
      validateClosePosition: jest.fn(),
      validateWithdrawal: jest.fn(),
      getFunding: jest.fn(),
      getOrders: jest.fn(),
      getOrderFills: jest.fn(),
    });
  });

  describe('Market Orders', () => {
    it('treats market orders as taker regardless of price', async () => {
      const mockTakerFeeResult: FeeCalculationResult = {
        feeRate: 0.00045,
        feeAmount: 45,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0,
      };
      mockCalculateFees.mockResolvedValue(mockTakerFeeResult);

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

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(mockCalculateFees).toHaveBeenCalledWith({
        orderType: 'market',
        isMaker: false,
        amount: '100000',
        symbol: 'ETH',
      });
      expect(result.current.protocolFeeRate).toBe(0.00045);
    });
  });

  describe('Chase Orders', () => {
    it('uses maker pricing for post-only Chase orders', async () => {
      mockCalculateFees.mockResolvedValue({
        feeRate: 0.00015,
        feeAmount: 15,
        protocolFeeRate: 0.00015,
        metamaskFeeRate: 0,
      });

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

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });
      expect(mockCalculateFees).toHaveBeenCalledWith({
        orderType: 'chase',
        isMaker: true,
        amount: '100000',
        symbol: 'ETH',
        providerId: 'hyperliquid',
      });
    });
  });

  describe('Limit Orders - Long Direction', () => {
    it('treats buy limit above ask as taker when price would execute immediately', async () => {
      const mockTakerFeeResult: FeeCalculationResult = {
        feeRate: 0.00045,
        feeAmount: 45,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0,
      };
      mockCalculateFees.mockResolvedValue(mockTakerFeeResult);

      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'limit',
            amount: '100000',
            limitPrice: '50100',
            direction: 'long',
            currentAskPrice: 50001,
            currentBidPrice: 49999,
          }),
        { wrapper: createWrapper() },
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(mockCalculateFees).toHaveBeenCalledWith({
        orderType: 'limit',
        isMaker: false,
        amount: '100000',
        symbol: 'ETH',
      });
      expect(result.current.protocolFeeRate).toBe(0.00045);
    });

    it('treats buy limit at ask price as taker', async () => {
      const mockTakerFeeResult: FeeCalculationResult = {
        feeRate: 0.00045,
        feeAmount: 45,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0,
      };
      mockCalculateFees.mockResolvedValue(mockTakerFeeResult);

      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'limit',
            amount: '100000',
            limitPrice: '50001',
            direction: 'long',
            currentAskPrice: 50001,
            currentBidPrice: 49999,
          }),
        { wrapper: createWrapper() },
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(mockCalculateFees).toHaveBeenCalledWith({
        orderType: 'limit',
        isMaker: false,
        amount: '100000',
        symbol: 'ETH',
      });
    });

    it('treats buy limit below ask as maker when price goes to order book', async () => {
      const mockMakerFeeResult: FeeCalculationResult = {
        feeRate: 0.00015,
        feeAmount: 15,
        protocolFeeRate: 0.00015,
        metamaskFeeRate: 0,
      };
      mockCalculateFees.mockResolvedValue(mockMakerFeeResult);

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

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(mockCalculateFees).toHaveBeenCalledWith({
        orderType: 'limit',
        isMaker: true,
        amount: '100000',
        symbol: 'ETH',
      });
      expect(result.current.protocolFeeRate).toBe(0.00015);
    });
  });

  describe('Limit Orders - Short Direction', () => {
    it('treats sell limit below bid as taker when price would execute immediately', async () => {
      const mockTakerFeeResult: FeeCalculationResult = {
        feeRate: 0.00045,
        feeAmount: 45,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0,
      };
      mockCalculateFees.mockResolvedValue(mockTakerFeeResult);

      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'limit',
            amount: '100000',
            limitPrice: '49900',
            direction: 'short',
            currentAskPrice: 50001,
            currentBidPrice: 49999,
          }),
        { wrapper: createWrapper() },
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(mockCalculateFees).toHaveBeenCalledWith({
        orderType: 'limit',
        isMaker: false,
        amount: '100000',
        symbol: 'ETH',
      });
      expect(result.current.protocolFeeRate).toBe(0.00045);
    });

    it('treats sell limit at bid price as taker', async () => {
      const mockTakerFeeResult: FeeCalculationResult = {
        feeRate: 0.00045,
        feeAmount: 45,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0,
      };
      mockCalculateFees.mockResolvedValue(mockTakerFeeResult);

      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'limit',
            amount: '100000',
            limitPrice: '49999',
            direction: 'short',
            currentAskPrice: 50001,
            currentBidPrice: 49999,
          }),
        { wrapper: createWrapper() },
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(mockCalculateFees).toHaveBeenCalledWith({
        orderType: 'limit',
        isMaker: false,
        amount: '100000',
        symbol: 'ETH',
      });
    });

    it('treats sell limit above bid as maker when price goes to order book', async () => {
      const mockMakerFeeResult: FeeCalculationResult = {
        feeRate: 0.00015,
        feeAmount: 15,
        protocolFeeRate: 0.00015,
        metamaskFeeRate: 0,
      };
      mockCalculateFees.mockResolvedValue(mockMakerFeeResult);

      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'limit',
            amount: '100000',
            limitPrice: '50500',
            direction: 'short',
            currentAskPrice: 50001,
            currentBidPrice: 49999,
          }),
        { wrapper: createWrapper() },
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(mockCalculateFees).toHaveBeenCalledWith({
        orderType: 'limit',
        isMaker: true,
        amount: '100000',
        symbol: 'ETH',
      });
      expect(result.current.protocolFeeRate).toBe(0.00015);
    });
  });

  describe('Edge Cases - Invalid Data', () => {
    it('defaults to taker when currentPrice is missing', async () => {
      const mockTakerFeeResult: FeeCalculationResult = {
        feeRate: 0.00045,
        feeAmount: 45,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0,
      };
      mockCalculateFees.mockResolvedValue(mockTakerFeeResult);

      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'limit',
            amount: '100000',
            limitPrice: '49500',
            direction: 'long',
          }),
        { wrapper: createWrapper() },
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(mockCalculateFees).toHaveBeenCalledWith({
        orderType: 'limit',
        isMaker: false,
        amount: '100000',
        symbol: 'ETH',
      });
    });

    it('defaults to taker when limitPrice is empty string', async () => {
      const mockTakerFeeResult: FeeCalculationResult = {
        feeRate: 0.00045,
        feeAmount: 45,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0,
      };
      mockCalculateFees.mockResolvedValue(mockTakerFeeResult);

      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'limit',
            amount: '100000',
            limitPrice: '',
            direction: 'long',
            currentAskPrice: 50001,
            currentBidPrice: 49999,
          }),
        { wrapper: createWrapper() },
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(mockCalculateFees).toHaveBeenCalledWith({
        orderType: 'limit',
        isMaker: false,
        amount: '100000',
        symbol: 'ETH',
      });
    });

    it('defaults to taker when limitPrice is NaN', async () => {
      const mockTakerFeeResult: FeeCalculationResult = {
        feeRate: 0.00045,
        feeAmount: 45,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0,
      };
      mockCalculateFees.mockResolvedValue(mockTakerFeeResult);

      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'limit',
            amount: '100000',
            limitPrice: 'invalid',
            direction: 'long',
            currentAskPrice: 50001,
            currentBidPrice: 49999,
          }),
        { wrapper: createWrapper() },
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(mockCalculateFees).toHaveBeenCalledWith({
        orderType: 'limit',
        isMaker: false,
        amount: '100000',
        symbol: 'ETH',
      });
    });

    it('defaults to taker when limitPrice is zero', async () => {
      const mockTakerFeeResult: FeeCalculationResult = {
        feeRate: 0.00045,
        feeAmount: 45,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0,
      };
      mockCalculateFees.mockResolvedValue(mockTakerFeeResult);

      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'limit',
            amount: '100000',
            limitPrice: '0',
            direction: 'long',
            currentAskPrice: 50001,
            currentBidPrice: 49999,
          }),
        { wrapper: createWrapper() },
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(mockCalculateFees).toHaveBeenCalledWith({
        orderType: 'limit',
        isMaker: false,
        amount: '100000',
        symbol: 'ETH',
      });
    });

    it('defaults to taker when limitPrice is negative', async () => {
      const mockTakerFeeResult: FeeCalculationResult = {
        feeRate: 0.00045,
        feeAmount: 45,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0,
      };
      mockCalculateFees.mockResolvedValue(mockTakerFeeResult);

      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'limit',
            amount: '100000',
            limitPrice: '-1000',
            direction: 'long',
            currentAskPrice: 50001,
            currentBidPrice: 49999,
          }),
        { wrapper: createWrapper() },
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(mockCalculateFees).toHaveBeenCalledWith({
        orderType: 'limit',
        isMaker: false,
        amount: '100000',
        symbol: 'ETH',
      });
    });

    it('defaults to taker when direction is missing', async () => {
      const mockTakerFeeResult: FeeCalculationResult = {
        feeRate: 0.00045,
        feeAmount: 45,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0,
      };
      mockCalculateFees.mockResolvedValue(mockTakerFeeResult);

      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'limit',
            amount: '100000',
            limitPrice: '49500',
            currentAskPrice: 50001,
            currentBidPrice: 49999,
          }),
        { wrapper: createWrapper() },
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(mockCalculateFees).toHaveBeenCalledWith({
        orderType: 'limit',
        isMaker: false,
        amount: '100000',
        symbol: 'ETH',
      });
    });
  });

  describe('No Bid/Ask Data - Conservative Taker', () => {
    it('defaults to taker when bid and ask are unavailable', async () => {
      const mockTakerFeeResult: FeeCalculationResult = {
        feeRate: 0.00045,
        feeAmount: 45,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0,
      };
      mockCalculateFees.mockResolvedValue(mockTakerFeeResult);

      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'limit',
            amount: '100000',
            limitPrice: '49500',
            direction: 'long',
          }),
        { wrapper: createWrapper() },
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(mockCalculateFees).toHaveBeenCalledWith({
        orderType: 'limit',
        isMaker: false,
        amount: '100000',
        symbol: 'ETH',
      });
    });
  });

  describe('Fee Calculations', () => {
    it('applies maker fee rate (0.015%) for maker orders', async () => {
      const mockMakerFeeResult: FeeCalculationResult = {
        feeRate: 0.00015,
        feeAmount: 15,
        protocolFeeRate: 0.00015,
        metamaskFeeRate: 0,
      };
      mockCalculateFees.mockResolvedValue(mockMakerFeeResult);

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

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(result.current.protocolFeeRate).toBe(0.00015);
      expect(result.current.protocolFee).toBeCloseTo(15, 10);
    });

    it('applies taker fee rate (0.045%) for taker orders', async () => {
      const mockTakerFeeResult: FeeCalculationResult = {
        feeRate: 0.00045,
        feeAmount: 45,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0,
      };
      mockCalculateFees.mockResolvedValue(mockTakerFeeResult);

      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'limit',
            amount: '100000',
            limitPrice: '50100',
            direction: 'long',
            currentAskPrice: 50001,
            currentBidPrice: 49999,
          }),
        { wrapper: createWrapper() },
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(result.current.protocolFeeRate).toBe(0.00045);
      expect(result.current.protocolFee).toBe(45);
    });

    it('calculates correct USD fee amount for maker orders', async () => {
      const mockMakerFeeResult: FeeCalculationResult = {
        feeRate: 0.00015,
        feeAmount: 75,
        protocolFeeRate: 0.00015,
        metamaskFeeRate: 0,
      };
      mockCalculateFees.mockResolvedValue(mockMakerFeeResult);

      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'limit',
            amount: '500000',
            limitPrice: '49500',
            direction: 'long',
            currentAskPrice: 50001,
            currentBidPrice: 49999,
          }),
        { wrapper: createWrapper() },
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(result.current.protocolFee).toBe(75);
      expect(result.current.totalFee).toBe(75);
    });
  });

  describe('Hook Integration - useMemo Dependencies', () => {
    it('recalculates maker status when limit price changes', async () => {
      const mockMakerFeeResult: FeeCalculationResult = {
        feeRate: 0.00015,
        feeAmount: 15,
        protocolFeeRate: 0.00015,
        metamaskFeeRate: 0,
      };
      const mockTakerFeeResult: FeeCalculationResult = {
        feeRate: 0.00045,
        feeAmount: 45,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0,
      };

      mockCalculateFees
        .mockResolvedValueOnce(mockMakerFeeResult)
        .mockResolvedValueOnce(mockTakerFeeResult);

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

      await waitFor(() => {
        expect(result.current.protocolFeeRate).toBe(0.00015);
      });

      rerender({ limitPrice: '50100' });

      await waitFor(() => {
        expect(result.current.protocolFeeRate).toBe(0.00045);
      });

      expect(mockCalculateFees).toHaveBeenCalledTimes(2);
    });

    it('does not recalculate maker status when irrelevant props change', async () => {
      const mockMakerFeeResult: FeeCalculationResult = {
        feeRate: 0.00015,
        feeAmount: 15,
        protocolFeeRate: 0.00015,
        metamaskFeeRate: 0,
      };
      mockCalculateFees.mockResolvedValue(mockMakerFeeResult);

      const { result, rerender } = renderHook(
        ({ symbol }: { symbol: string }) =>
          usePerpsOrderFees({
            orderType: 'limit',
            amount: '100000',
            limitPrice: '49500',
            direction: 'long',
            currentAskPrice: 50001,
            currentBidPrice: 49999,
            symbol,
          }),
        {
          initialProps: { symbol: 'BTC' },
          wrapper: createWrapper(),
        },
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      const firstCallCount = mockCalculateFees.mock.calls.length;

      rerender({ symbol: 'ETH' });

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      expect(mockCalculateFees.mock.calls.length).toBeGreaterThan(
        firstCallCount,
      );
    });
  });
});

describe('usePerpsOrderFees - Enhanced Error Handling', () => {
  const mockCalculateFees = jest.fn<
    Promise<FeeCalculationResult>,
    [FeeCalculationParams]
  >();

  beforeEach(() => {
    jest.clearAllMocks();
    clearRewardsCaches();
    // Reset controller messenger mock
    mockControllerMessenger.call.mockReset();
    mockUsePerpsTrading.mockReturnValue({
      calculateFees: mockCalculateFees,
      placeOrder: jest.fn(),
      cancelOrder: jest.fn(),
      editOrder: jest.fn(),
      closePosition: jest.fn(),
      getMarkets: jest.fn(),
      getPositions: jest.fn(),
      getAccountState: jest.fn(),
      subscribeToPrices: jest.fn(),
      subscribeToPositions: jest.fn(),
      subscribeToOrderFills: jest.fn(),
      depositWithConfirmation: jest.fn(),
      depositWithOrder: jest.fn(),
      clearDepositResult: jest.fn(),
      withdraw: jest.fn(),
      calculateLiquidationPrice: jest.fn(),
      previewPositionModify: jest.fn(),
      calculateMaintenanceMargin: jest.fn(),
      getMaxLeverage: jest.fn(),
      updatePositionTPSL: jest.fn(),
      updateMargin: jest.fn(),
      flipPosition: jest.fn(),
      validateOrder: jest.fn(),
      validateClosePosition: jest.fn(),
      validateWithdrawal: jest.fn(),
      getFunding: jest.fn(),
      getOrders: jest.fn(),
      getOrderFills: jest.fn(),
    });
  });

  describe('Error resilience', () => {
    it('calculates fees without crashing when rewards estimation succeeds', async () => {
      // Arrange - Given valid fee calculation and rewards response
      const mockFeeResult: FeeCalculationResult = {
        feeRate: 0.00045,
        feeAmount: 45,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0.00045,
      };
      mockControllerMessenger.call.mockImplementation((method: string) => {
        if (method === 'RewardsController:getPerpsDiscountForAccount') {
          return Promise.resolve(0);
        }
        if (method === 'RewardsController:estimatePoints') {
          return Promise.resolve({ pointsEstimate: 100, bonusBips: 200 });
        }
        return Promise.resolve();
      });
      mockCalculateFees.mockResolvedValue(mockFeeResult);

      // Act - When calculating fees for a trade
      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
          }),
        { wrapper: createWrapper() },
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      // Assert - Then fee calculation completes successfully
      expect(result.current.error).toBeNull();
      expect(result.current.totalFee).toBeGreaterThan(0);
    });

    it('handles edge case rewards data without crashing', async () => {
      // Arrange - Given rewards with extreme bonus values
      const mockFeeResult: FeeCalculationResult = {
        feeRate: 0.00045,
        feeAmount: 45,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0.00045,
      };
      mockControllerMessenger.call.mockImplementation((method: string) => {
        if (method === 'RewardsController:getPerpsDiscountForAccount') {
          return Promise.resolve(0);
        }
        if (method === 'RewardsController:estimatePoints') {
          return Promise.resolve({ pointsEstimate: 100, bonusBips: -10000 });
        }
        return Promise.resolve();
      });
      mockCalculateFees.mockResolvedValue(mockFeeResult);

      // Act - When calculating fees with edge case rewards
      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
          }),
        { wrapper: createWrapper() },
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      // Assert - Then calculation completes without errors
      expect(result.current.error).toBeNull();
      expect(result.current.totalFee).toBeGreaterThan(0);
    });
  });

  describe('Separated error handling', () => {
    it('should show correct fees when core fee calculation succeeds but rewards fails', async () => {
      // Arrange - Mock core fees to succeed, but rewards to fail internally
      const mockFeeResult: FeeCalculationResult = {
        feeRate: 0.00045,
        feeAmount: 45,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0.00045,
      };
      mockCalculateFees.mockResolvedValue(mockFeeResult);

      // Act
      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
          }),
        { wrapper: createWrapper() },
      );

      // Wait for completion
      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      // Assert - Core fees should still be available even if rewards fails
      expect(result.current.error).toBeNull();
      expect(result.current.protocolFeeRate).toBe(0.00045);
      expect(result.current.metamaskFeeRate).toBe(0.00045);
      expect(result.current.totalFee).toBe(90); // protocolFee (45) + metamaskFee (45) = 90
    });

    it('should reset all fees when core fee calculation fails', async () => {
      // Arrange
      mockCalculateFees.mockRejectedValue(new Error('Core calculation failed'));

      // Act
      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
          }),
        { wrapper: createWrapper() },
      );

      // Wait for error handling
      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      // Assert - The failed quote stays unavailable instead of a zero
      expect(result.current.error).toBe('Core calculation failed');
      expect(result.current.protocolFeeRate).toBeUndefined();
      expect(result.current.metamaskFeeRate).toBeUndefined();
      expect(result.current.totalFeeRate).toBeUndefined();
      expect(result.current.totalFee).toBe(0);
      expect(result.current.estimatedPoints).toBeUndefined();
    });
  });

  describe('Cache Management and TTL', () => {
    it('should validate cached basePointsPerDollar is finite', async () => {
      // Arrange
      const mockFeeResult: FeeCalculationResult = {
        feeRate: 0.00045,
        feeAmount: 45,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0.00045,
      };
      mockCalculateFees.mockResolvedValue(mockFeeResult);

      // Mock non-finite basePointsPerDollar response
      mockControllerMessenger.call.mockImplementation((method: string) => {
        if (method === 'RewardsController:estimatePoints') {
          return Promise.resolve({
            pointsEstimate: 100,
            bonusBips: 200,
            basePointsPerDollar: Infinity, // Invalid cached value
          });
        }
        return Promise.resolve();
      });

      // Act
      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
          }),
        { wrapper: createWrapper() },
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      // Assert - Should handle invalid cached basePointsPerDollar gracefully
      expect(result.current.estimatedPoints).toBeUndefined();
    });
  });

  describe('Rewards API Failure Handling', () => {
    it('should handle points estimation API failure gracefully', async () => {
      // Arrange
      const mockFeeResult: FeeCalculationResult = {
        feeRate: 0.00045,
        feeAmount: 45,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0.00045,
      };
      mockCalculateFees.mockResolvedValue(mockFeeResult);

      mockControllerMessenger.call.mockImplementation((method: string) => {
        if (method === 'RewardsController:getPerpsDiscountForAccount') {
          return Promise.resolve(0);
        }
        if (method === 'RewardsController:estimatePoints') {
          return Promise.reject(new Error('Points estimation failed'));
        }
        return Promise.resolve();
      });

      // Act
      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
          }),
        { wrapper: createWrapper() },
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      // Assert - Core functionality should work, points should be undefined
      expect(result.current.error).toBeNull();
      expect(result.current.totalFee).toBe(90);
      expect(result.current.estimatedPoints).toBeUndefined();
    });
  });

  describe('Points Calculation Edge Cases', () => {
    it('should handle invalid points calculation gracefully', async () => {
      // Arrange
      const mockFeeResult: FeeCalculationResult = {
        feeRate: 0.00045,
        feeAmount: 45,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0.00045,
      };
      mockCalculateFees.mockResolvedValue(mockFeeResult);

      mockControllerMessenger.call.mockImplementation((method: string) => {
        if (method === 'RewardsController:getPerpsDiscountForAccount') {
          return Promise.resolve(0); // No discount
        }
        if (method === 'RewardsController:estimatePoints') {
          return Promise.resolve({
            pointsEstimate: NaN, // Invalid points estimate
            bonusBips: 200,
          });
        }
        return Promise.resolve();
      });

      // Act
      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
          }),
        { wrapper: createWrapper() },
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      // Assert - Should handle invalid points gracefully
      expect(result.current.estimatedPoints).toBeUndefined();
      expect(result.current.totalFee).toBe(90); // Core functionality still works
    });
  });

  describe('Component Lifecycle and Cache Management', () => {
    it('should clear points cache on component mount', async () => {
      // Arrange
      const mockFeeResult: FeeCalculationResult = {
        feeRate: 0.00045,
        feeAmount: 45,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0.00045,
      };
      mockCalculateFees.mockResolvedValue(mockFeeResult);

      // Act - Multiple instances should each clear cache
      const { result: result1, unmount: unmount1 } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
          }),
        { wrapper: createWrapper() },
      );

      await waitFor(() => {
        expect(result1.current.isLoadingMetamaskFee).toBe(false);
      });

      unmount1();

      const { result: result2 } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
          }),
        { wrapper: createWrapper() },
      );

      await waitFor(() => {
        expect(result2.current.isLoadingMetamaskFee).toBe(false);
      });

      // Assert - Both instances should work correctly
      expect(result2.current.totalFee).toBeGreaterThan(0);
    });

    it('should handle cleanup when component unmounts during async operations', async () => {
      // Arrange - Delay the API response
      const mockFeeResult: FeeCalculationResult = {
        feeRate: 0.00045,
        feeAmount: 45,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0.00045,
      };

      let resolveCalculateFees:
        | ((value: FeeCalculationResult) => void)
        | undefined;
      const delayedPromise = new Promise<FeeCalculationResult>((resolve) => {
        resolveCalculateFees = resolve;
      });
      mockCalculateFees.mockReturnValue(delayedPromise);

      // Act - Render and unmount before async operation completes
      const { result, unmount } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
          }),
        { wrapper: createWrapper() },
      );

      // Verify loading state
      expect(result.current.isLoadingMetamaskFee).toBe(true);

      // Unmount before promise resolves
      unmount();

      // Complete the async operation
      resolveCalculateFees?.(mockFeeResult);

      // Assert - Should not cause any errors or memory leaks
      // The test passes if no errors are thrown during cleanup
    });

    it('should handle cache TTL expiration correctly', async () => {
      // Arrange
      const mockFeeResult: FeeCalculationResult = {
        feeRate: 0.00045,
        feeAmount: 45,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0.00045,
      };
      mockCalculateFees.mockResolvedValue(mockFeeResult);

      // Act - Test basic caching mechanism by multiple calls
      const { result: result1, unmount: unmount1 } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
          }),
        { wrapper: createWrapper() },
      );

      await waitFor(() => {
        expect(result1.current.isLoadingMetamaskFee).toBe(false);
      });

      unmount1();

      const { result: result2 } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
          }),
        { wrapper: createWrapper() },
      );

      await waitFor(() => {
        expect(result2.current.isLoadingMetamaskFee).toBe(false);
      });

      // Assert - Cache mechanism works
      expect(result2.current.totalFee).toBeGreaterThan(0);
    });

    it('should handle discount validation edge cases', async () => {
      // Arrange
      const mockFeeResult: FeeCalculationResult = {
        feeRate: 0.00045,
        feeAmount: 45,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0.00045,
      };
      mockCalculateFees.mockResolvedValue(mockFeeResult);

      // Act - Test with various discount scenarios
      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
          }),
        { wrapper: createWrapper() },
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      // Assert - Fee calculation works regardless of discount edge cases
      expect(result.current.totalFee).toBeGreaterThan(0);
      expect(result.current.protocolFee).toBe(45);
    });

    it('should handle invalid amount for points estimation', async () => {
      const mockFeeResult: FeeCalculationResult = {
        feeRate: 0.00045,
        feeAmount: 0,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0.00045,
      };
      mockCalculateFees.mockResolvedValue(mockFeeResult);

      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '0', // Invalid amount - targets line 203
          }),
        { wrapper: createWrapper() },
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      // Should not have points estimation for invalid amount
      expect(result.current.estimatedPoints).toBeUndefined();
      expect(result.current.totalFee).toBe(0);
    });

    it('should handle empty coin parameter for points estimation', async () => {
      const mockFeeResult: FeeCalculationResult = {
        feeRate: 0.00045,
        feeAmount: 45,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0.00045,
      };
      mockCalculateFees.mockResolvedValue(mockFeeResult);

      const { result } = renderHook(
        () =>
          usePerpsOrderFees({
            orderType: 'market',
            amount: '100000',
            symbol: '', // Empty symbol - should trigger early return in points estimation
          }),
        { wrapper: createWrapper() },
      );

      await waitFor(() => {
        expect(result.current.isLoadingMetamaskFee).toBe(false);
      });

      // Points estimation should not be available for empty coin
      expect(result.current.estimatedPoints).toBeUndefined();
      expect(result.current.totalFee).toBe(90); // Base fees still calculated
    });
  });
});

describe('usePerpsOrderFees - Fee Rate Breakdown', () => {
  const mockCalculateFees = jest.fn<
    Promise<FeeCalculationResult>,
    [FeeCalculationParams]
  >();

  beforeEach(() => {
    jest.clearAllMocks();
    clearRewardsCaches();
    mockControllerMessenger.call.mockReset();
    mockUseSelector.mockImplementation((selectorFn) => {
      const mockState = {
        engine: {
          backgroundState: {
            RemoteFeatureFlagController: {
              remoteFeatureFlags: {
                ENABLE_REWARDS: true,
                vipProgramEnabled: { enabled: true, minimumVersion: '0.0.0' },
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
      try {
        return selectorFn(mockState);
      } catch {
        return undefined;
      }
    });
    mockUsePerpsTrading.mockReturnValue({
      calculateFees: mockCalculateFees,
      placeOrder: jest.fn(),
      cancelOrder: jest.fn(),
      editOrder: jest.fn(),
      closePosition: jest.fn(),
      getMarkets: jest.fn(),
      getPositions: jest.fn(),
      getAccountState: jest.fn(),
      subscribeToPrices: jest.fn(),
      subscribeToPositions: jest.fn(),
      subscribeToOrderFills: jest.fn(),
      depositWithConfirmation: jest.fn(),
      depositWithOrder: jest.fn(),
      clearDepositResult: jest.fn(),
      withdraw: jest.fn(),
      calculateLiquidationPrice: jest.fn(),
      previewPositionModify: jest.fn(),
      calculateMaintenanceMargin: jest.fn(),
      getMaxLeverage: jest.fn(),
      updatePositionTPSL: jest.fn(),
      updateMargin: jest.fn(),
      flipPosition: jest.fn(),
      validateOrder: jest.fn(),
      validateClosePosition: jest.fn(),
      validateWithdrawal: jest.fn(),
      getFunding: jest.fn(),
      getOrders: jest.fn(),
      getOrderFills: jest.fn(),
    });
  });

  it('does not request the opposite side, and leaves taker/maker rates undefined, when includeFeeRateBreakdown is omitted', async () => {
    mockCalculateFees.mockResolvedValue({
      protocolFeeRate: 0.00045,
      metamaskFeeRate: 0,
    });

    const { result } = renderHook(
      () =>
        usePerpsOrderFees({
          orderType: 'market',
          amount: '100000',
        }),
      { wrapper: createWrapper() },
    );

    await waitFor(() => {
      expect(result.current.isLoadingMetamaskFee).toBe(false);
    });

    expect(mockCalculateFees).toHaveBeenCalledTimes(1);
    expect(result.current.takerFeeRate).toBeUndefined();
    expect(result.current.makerFeeRate).toBeUndefined();
  });

  it('resolves both taker and maker combined rates when includeFeeRateBreakdown is requested for a taker order', async () => {
    mockCalculateFees
      .mockResolvedValueOnce({
        // This order's resolved (taker) side
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0.0001,
      })
      .mockResolvedValueOnce({
        // Opposite (maker) side
        protocolFeeRate: 0.00015,
        metamaskFeeRate: 0.0001,
      });

    const { result } = renderHook(
      () =>
        usePerpsOrderFees({
          orderType: 'limit',
          amount: '100000',
          includeFeeRateBreakdown: true,
        }),
      { wrapper: createWrapper() },
    );

    await waitFor(() => {
      expect(result.current.isLoadingMetamaskFee).toBe(false);
    });

    expect(mockCalculateFees).toHaveBeenCalledTimes(2);
    expect(mockCalculateFees).toHaveBeenNthCalledWith(1, {
      orderType: 'limit',
      isMaker: false,
      amount: '100000',
      symbol: 'ETH',
    });
    expect(mockCalculateFees).toHaveBeenNthCalledWith(2, {
      orderType: 'limit',
      isMaker: true,
      amount: '100000',
      symbol: 'ETH',
    });
    expect(result.current.takerFeeRate).toBeCloseTo(0.00055);
    expect(result.current.makerFeeRate).toBeCloseTo(0.00025);
    // The primary $ fee still reflects only this order's resolved (taker) side.
    expect(result.current.totalFeeRate).toBeCloseTo(0.00055);
  });

  it('resolves both rates for a maker order, mapping this order to makerFeeRate', async () => {
    mockCalculateFees
      .mockResolvedValueOnce({
        // This order's resolved (maker) side
        protocolFeeRate: 0.00015,
        metamaskFeeRate: 0,
      })
      .mockResolvedValueOnce({
        // Opposite (taker) side
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0,
      });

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

    await waitFor(() => {
      expect(result.current.isLoadingMetamaskFee).toBe(false);
    });

    expect(mockCalculateFees).toHaveBeenNthCalledWith(1, {
      orderType: 'limit',
      isMaker: true,
      amount: '100000',
      symbol: 'ETH',
    });
    expect(mockCalculateFees).toHaveBeenNthCalledWith(2, {
      orderType: 'limit',
      isMaker: false,
      amount: '100000',
      symbol: 'ETH',
    });
    expect(result.current.makerFeeRate).toBeCloseTo(0.00015);
    expect(result.current.takerFeeRate).toBeCloseTo(0.00045);
  });

  it("requests the opposite side as a limit execution for a market order, not this order's own forced-taker type", async () => {
    // HyperLiquid charges a market-executing order taker regardless of the
    // `isMaker` flag it is sent. If the opposite-side request re-sent
    // `orderType: 'market'` with `isMaker` flipped, the provider would
    // return this same taker quote again and the maker rate below would be
    // unreachable from a market order. Keying the two mocked responses on
    // `isMaker` (not `orderType`) reproduces that real provider contract and
    // proves the request actually asks for `orderType: 'limit'`.
    mockCalculateFees.mockImplementation(
      (params: FeeCalculationParams): Promise<FeeCalculationResult> =>
        Promise.resolve(
          params.isMaker
            ? { protocolFeeRate: 0.00015, metamaskFeeRate: 0 } // maker
            : { protocolFeeRate: 0.00045, metamaskFeeRate: 0 }, // taker
        ) as Promise<FeeCalculationResult>,
    );

    const { result } = renderHook(
      () =>
        usePerpsOrderFees({
          orderType: 'market',
          amount: '100000',
          includeFeeRateBreakdown: true,
        }),
      { wrapper: createWrapper() },
    );

    await waitFor(() => {
      expect(result.current.isLoadingMetamaskFee).toBe(false);
    });

    expect(mockCalculateFees).toHaveBeenNthCalledWith(1, {
      orderType: 'market',
      isMaker: false,
      amount: '100000',
      symbol: 'ETH',
    });
    expect(mockCalculateFees).toHaveBeenNthCalledWith(2, {
      orderType: 'limit',
      isMaker: true,
      amount: '100000',
      symbol: 'ETH',
    });
    expect(result.current.takerFeeRate).toBeCloseTo(0.00045);
    expect(result.current.makerFeeRate).toBeCloseTo(0.00015);
  });

  it("requests the opposite side as a limit execution for a Chase order, not this order's own forced-maker type", async () => {
    // The mirror image of the market-order contract test above: HyperLiquid
    // charges `chase` maker regardless of `isMaker`, so the opposite-side
    // request must ask for `orderType: 'limit'` to reach the taker rate.
    mockCalculateFees.mockImplementation(
      (params: FeeCalculationParams): Promise<FeeCalculationResult> =>
        Promise.resolve(
          params.isMaker
            ? { protocolFeeRate: 0.00015, metamaskFeeRate: 0 } // maker
            : { protocolFeeRate: 0.00045, metamaskFeeRate: 0 }, // taker
        ) as Promise<FeeCalculationResult>,
    );

    const { result } = renderHook(
      () =>
        usePerpsOrderFees({
          orderType: 'chase',
          amount: '100000',
          direction: 'long',
          includeFeeRateBreakdown: true,
        }),
      { wrapper: createWrapper() },
    );

    await waitFor(() => {
      expect(result.current.isLoadingMetamaskFee).toBe(false);
    });

    expect(mockCalculateFees).toHaveBeenNthCalledWith(1, {
      orderType: 'chase',
      isMaker: true,
      amount: '100000',
      symbol: 'ETH',
    });
    expect(mockCalculateFees).toHaveBeenNthCalledWith(2, {
      orderType: 'limit',
      isMaker: false,
      amount: '100000',
      symbol: 'ETH',
    });
    expect(result.current.makerFeeRate).toBeCloseTo(0.00015);
    expect(result.current.takerFeeRate).toBeCloseTo(0.00045);
  });

  it('keeps the resolved side and leaves the opposite side undefined — never fabricated — when the opposite-side request fails', async () => {
    mockCalculateFees
      .mockResolvedValueOnce({
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0,
      })
      .mockRejectedValueOnce(new Error('Opposite-side quote failed'));

    const { result } = renderHook(
      () =>
        usePerpsOrderFees({
          orderType: 'market',
          amount: '100000',
          includeFeeRateBreakdown: true,
        }),
      { wrapper: createWrapper() },
    );

    await waitFor(() => {
      expect(result.current.isLoadingMetamaskFee).toBe(false);
    });

    // The primary $ fee is unaffected by the breakdown request failing.
    expect(result.current.error).toBeNull();
    expect(result.current.protocolFeeRate).toBe(0.00045);
    // A market order resolves taker — that known, real quote is kept.
    expect(result.current.takerFeeRate).toBeCloseTo(0.00045);
    // The maker side was never actually resolved. Showing the taker rate
    // under the "Maker" label here would present an invented number as a
    // confirmed fee, so it stays undefined for the UI's placeholder instead.
    expect(result.current.makerFeeRate).toBeUndefined();
  });

  it('keeps the resolved maker side and leaves taker undefined when the opposite-side request fails for a Chase order', async () => {
    mockCalculateFees
      .mockResolvedValueOnce({
        protocolFeeRate: 0.00015,
        metamaskFeeRate: 0,
      })
      .mockRejectedValueOnce(new Error('Opposite-side quote failed'));

    const { result } = renderHook(
      () =>
        usePerpsOrderFees({
          orderType: 'chase',
          amount: '100000',
          direction: 'long',
          includeFeeRateBreakdown: true,
        }),
      { wrapper: createWrapper() },
    );

    await waitFor(() => {
      expect(result.current.isLoadingMetamaskFee).toBe(false);
    });

    expect(result.current.error).toBeNull();
    expect(result.current.makerFeeRate).toBeCloseTo(0.00015);
    expect(result.current.takerFeeRate).toBeUndefined();
  });
});
