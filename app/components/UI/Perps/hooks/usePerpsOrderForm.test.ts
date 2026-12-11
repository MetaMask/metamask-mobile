/* eslint-disable react/no-children-prop */
import React, { useEffect } from 'react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import type { AnyAction } from 'redux';
import { renderHook, act } from '@testing-library/react-native';
import { usePerpsOrderForm } from './usePerpsOrderForm';
import DevLogger from '../../../../core/SDKConnect/utils/DevLogger';
import { usePerpsNetwork } from './usePerpsNetwork';
import { usePerpsLiveAccount } from './stream/usePerpsLiveAccount';
import { usePerpsLivePrices } from './stream/usePerpsLivePrices';
import { usePerpsLivePositions } from './stream/usePerpsLivePositions';
import { usePerpsMarketData } from './usePerpsMarketData';
import { useMinimumOrderAmount } from './useMinimumOrderAmount';
import {
  TRADING_DEFAULTS,
  PerpsMode,
  type Position,
} from '@metamask/perps-controller';
import Engine from '../../../../core/Engine';
import { PERPS_SLIPPAGE_DEFAULT_BPS } from '../constants/slippageConfig';
import {
  PerpsStreamProvider,
  PerpsStreamManager,
} from '../providers/PerpsStreamManager';

jest.mock('./usePerpsNetwork');
jest.mock('./stream/usePerpsLiveAccount');
jest.mock('./stream/usePerpsLivePrices');
jest.mock('./stream/usePerpsLivePositions');
jest.mock('./usePerpsMarketData');
jest.mock('./useMinimumOrderAmount');

let mockAvailableToTradeSides: { long: string; short: string } | null = null;
let mockHoldAvailableToTrade = false;
jest.mock('../../../../core/Engine', () => ({
  context: {
    PerpsController: {
      setSelectedOrderType: jest.fn(),
      saveTradeConfiguration: jest.fn(),
      subscribeToAvailableToTrade: jest.fn(
        (params: {
          symbol: string;
          providerId?: 'hyperliquid' | 'lighter';
          callback: (update: {
            providerId: 'hyperliquid' | 'lighter';
            symbol: string;
            long: string;
            short: string;
          }) => void;
        }) => {
          if (mockHoldAvailableToTrade) {
            return jest.fn();
          }
          const { usePerpsLiveAccount } = jest.requireMock<{
            usePerpsLiveAccount: () => {
              account?: { spendableBalance?: string };
            };
          }>('./stream/usePerpsLiveAccount');
          const spendable =
            usePerpsLiveAccount().account?.spendableBalance ?? '0';
          const sides = mockAvailableToTradeSides ?? {
            long: String(spendable),
            short: String(spendable),
          };
          params.callback({
            providerId: params.providerId ?? 'hyperliquid',
            symbol: params.symbol,
            long: sides.long,
            short: sides.short,
          });
          return jest.fn();
        },
      ),
    },
  },
}));

// Create a mock stream manager for testing
const createMockStreamManager = (): PerpsStreamManager => {
  const mockStreamManager = {
    prices: {
      subscribe: jest.fn(() => jest.fn()),
      subscribeToSymbols: jest.fn(() => jest.fn()),
      prewarm: jest.fn(() => jest.fn()),
      cleanupPrewarm: jest.fn(),
      clearCache: jest.fn(),
      getSnapshot: jest.fn(() => null),
    },
    orders: {
      subscribe: jest.fn(() => jest.fn()),
      prewarm: jest.fn(() => jest.fn()),
      cleanupPrewarm: jest.fn(),
      clearCache: jest.fn(),
      getSnapshot: jest.fn(() => null),
    },
    positions: {
      subscribe: jest.fn(() => jest.fn()),
      prewarm: jest.fn(() => jest.fn()),
      cleanupPrewarm: jest.fn(),
      clearCache: jest.fn(),
      getSnapshot: jest.fn(() => null),
    },
    fills: {
      subscribe: jest.fn(() => jest.fn()),
      clearCache: jest.fn(),
      getSnapshot: jest.fn(() => null),
    },
    account: {
      subscribe: jest.fn(() => jest.fn()),
      prewarm: jest.fn(() => jest.fn()),
      cleanupPrewarm: jest.fn(),
      clearCache: jest.fn(),
      getSnapshot: jest.fn(() => null),
    },
    marketData: {
      subscribe: jest.fn(() => jest.fn()),
      prewarm: jest.fn(() => jest.fn()),
      refresh: jest.fn(),
      clearCache: jest.fn(),
      getSnapshot: jest.fn(() => null),
    },
  } as unknown as PerpsStreamManager;

  return mockStreamManager;
};

const SET_MAX_SLIPPAGE = 'test/setMaxSlippage';

interface TestEngineState {
  backgroundState: {
    PerpsController: Record<string, unknown>;
  };
}

const createPerpsStore = (
  maxSlippageBps?: number,
  extraControllerState: Record<string, unknown> = {},
) =>
  configureStore({
    reducer: {
      engine: (
        state: TestEngineState | undefined,
        action: AnyAction,
      ): TestEngineState => {
        const currentState = state ?? {
          backgroundState: {
            PerpsController: {
              ...(maxSlippageBps === undefined ? {} : { maxSlippageBps }),
              ...extraControllerState,
            },
          },
        };

        if (
          action.type !== SET_MAX_SLIPPAGE ||
          typeof action.payload !== 'number'
        ) {
          return currentState;
        }

        return {
          ...currentState,
          backgroundState: {
            ...currentState.backgroundState,
            PerpsController: {
              ...currentState.backgroundState.PerpsController,
              maxSlippageBps: action.payload,
            },
          },
        };
      },
    },
  });

// Test wrapper with Redux Provider using configureStore pattern
const createWrapper = (mockStore = createPerpsStore()) =>
  function TestWrapper({ children }: { children: React.ReactNode }) {
    const streamProvider = React.createElement(PerpsStreamProvider, {
      testStreamManager: createMockStreamManager(),
      children,
    } as React.ComponentProps<typeof PerpsStreamProvider>);

    return React.createElement(Provider, {
      store: mockStore,
      children: streamProvider,
    });
  };

const createPerpsControllerStore = (perpsController: Record<string, unknown>) =>
  configureStore({
    reducer: {
      engine: (
        state = {
          backgroundState: { PerpsController: perpsController },
        },
      ) => state,
    },
  });

// Helper to create mock positions
const createMockPosition = (
  symbol: string,
  leverageValue: number,
): Position => ({
  symbol,
  size: '1.5',
  entryPrice: '50000',
  positionValue: '75000',
  unrealizedPnl: '0',
  marginUsed: '7500',
  leverage: { type: 'isolated', value: leverageValue },
  liquidationPrice: '45000',
  maxLeverage: 50,
  returnOnEquity: '0',
  cumulativeFunding: {
    allTime: '0',
    sinceOpen: '0',
    sinceChange: '0',
  },
  takeProfitCount: 0,
  stopLossCount: 0,
});

/**
 * The form once the screen has reserved a fee quote (0 unless a test sets
 * another), as `usePerpsQuotedFeeReservation` does on the order screens.
 */
const useQuotedOrderForm = (
  ...args: Parameters<typeof usePerpsOrderForm>
): ReturnType<typeof usePerpsOrderForm> => {
  const form = usePerpsOrderForm(...args);
  const { setEstimatedFeeRate } = form;
  useEffect(() => {
    setEstimatedFeeRate(0);
  }, [setEstimatedFeeRate]);
  return form;
};

describe('usePerpsOrderForm', () => {
  const mockUsePerpsNetwork = usePerpsNetwork as jest.MockedFunction<
    typeof usePerpsNetwork
  >;
  const mockUsePerpsLiveAccount = usePerpsLiveAccount as jest.MockedFunction<
    typeof usePerpsLiveAccount
  >;
  const mockUsePerpsLivePrices = usePerpsLivePrices as jest.MockedFunction<
    typeof usePerpsLivePrices
  >;
  const mockUsePerpsLivePositions =
    usePerpsLivePositions as jest.MockedFunction<typeof usePerpsLivePositions>;
  const mockUsePerpsMarketData = usePerpsMarketData as jest.MockedFunction<
    typeof usePerpsMarketData
  >;
  const mockUseMinimumOrderAmount =
    useMinimumOrderAmount as jest.MockedFunction<typeof useMinimumOrderAmount>;
  const mockMinimumOrderAmount = (minimumOrderAmount: number | undefined) =>
    mockUseMinimumOrderAmount.mockReturnValue({
      minimumOrderAmount,
      maxOraclePriceDeviation: undefined,
      isLoading: false,
      error: null,
    });

  beforeEach(() => {
    jest.clearAllMocks();
    mockMinimumOrderAmount(TRADING_DEFAULTS.amount.mainnet);
    mockAvailableToTradeSides = null;
    mockHoldAvailableToTrade = false;
    mockUsePerpsNetwork.mockReturnValue('mainnet');
    mockUsePerpsLiveAccount.mockReturnValue({
      account: {
        spendableBalance: '1000',
        withdrawableBalance: '1000',
        marginUsed: '0',
        unrealizedPnl: '0',
        returnOnEquity: '0',
        totalBalance: '1000',
      },
      isInitialLoading: false,
    });
    mockUsePerpsLivePrices.mockReturnValue({
      BTC: {
        price: '50000',
        timestamp: Date.now(),
        symbol: 'BTC',
        isTradable: true,
      },
      ETH: {
        price: '3000',
        timestamp: Date.now(),
        symbol: 'ETH',
        isTradable: true,
      },
    });
    mockUsePerpsLivePositions.mockReturnValue({
      positions: [],
      isInitialLoading: false,
    });
    mockUsePerpsMarketData.mockReturnValue({
      marketData: {
        szDecimals: 6,
        name: 'BTC',
        maxLeverage: 10,
        marginTableId: 1,
      },
      refetch: jest.fn(),
      isLoading: false,
      isProviderMetadataAvailable: true,
      error: null,
    });
  });

  describe('initialization', () => {
    it('initializes with default values', () => {
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });

      expect(result.current.orderForm).toEqual({
        asset: 'BTC',
        direction: 'long',
        amount: TRADING_DEFAULTS.amount.mainnet.toString(),
        leverage: TRADING_DEFAULTS.leverage,
        balancePercent: expect.any(Number),
        takeProfitPrice: undefined,
        stopLossPrice: undefined,
        limitPrice: undefined,
        type: 'market',
      });
    });

    it('skips the market lookup when route precision is available', () => {
      renderHook(
        () =>
          useQuotedOrderForm({
            initialAsset: 'ETH',
            initialSzDecimals: 4,
          }),
        {
          wrapper: createWrapper(),
        },
      );

      expect(mockUsePerpsMarketData).toHaveBeenCalledWith(
        expect.objectContaining({ asset: '' }),
      );
    });

    it('keeps the balance unknown while the account is unresolved', () => {
      // Arrange
      mockHoldAvailableToTrade = true;
      mockUsePerpsLiveAccount.mockReturnValue({
        account: null,
        isInitialLoading: true,
      });

      // Act
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });

      // Assert: an unknown account is not an empty one
      expect(result.current.perpsAvailableToTrade).toBeUndefined();
      expect(result.current.isAvailableToTradeLoading).toBe(true);
      expect(result.current.orderForm.amount).toBe(
        TRADING_DEFAULTS.amount.mainnet.toString(),
      );
    });

    it('reads market data and existing leverage from the requested venue', () => {
      mockUsePerpsLivePositions.mockReturnValue({
        positions: [
          { ...createMockPosition('ETH', 20), providerId: 'hyperliquid' },
          { ...createMockPosition('ETH', 5), providerId: 'lighter' },
        ],
        isInitialLoading: false,
      });

      const { result } = renderHook(
        () =>
          useQuotedOrderForm({ initialAsset: 'ETH', providerId: 'lighter' }),
        { wrapper: createWrapper() },
      );

      expect(mockUsePerpsMarketData).toHaveBeenCalledWith({
        asset: 'ETH',
        providerId: 'lighter',
      });
      expect(result.current.orderForm.leverage).toBe(5);
    });

    it('keeps an empty surface fallback empty', () => {
      const { result } = renderHook(
        () => useQuotedOrderForm({ fallbackAmount: '' }),
        {
          wrapper: createWrapper(),
        },
      );

      expect(result.current.orderForm.amount).toBe('');
      expect(result.current.orderForm.balancePercent).toBe(0);
    });

    it('prioritizes a pending amount over an empty surface fallback', () => {
      const { result } = renderHook(
        () =>
          useQuotedOrderForm({
            initialAsset: 'BTC',
            fallbackAmount: '',
          }),
        {
          wrapper: createWrapper(
            createPerpsControllerStore({
              isTestnet: false,
              tradeConfigurations: {
                mainnet: {
                  hyperliquid: {
                    BTC: {
                      pendingConfig: {
                        amount: '125',
                        timestamp: Date.now(),
                      },
                    },
                  },
                },
                testnet: {},
              },
            }),
          ),
        },
      );

      expect(result.current.orderForm.amount).toBe('125');
    });

    it('restores a pending short direction with the draft amount', () => {
      const { result } = renderHook(
        () =>
          useQuotedOrderForm({
            initialAsset: 'BTC',
            fallbackAmount: '',
          }),
        {
          wrapper: createWrapper(
            createPerpsControllerStore({
              isTestnet: false,
              tradeConfigurations: {
                mainnet: {
                  hyperliquid: {
                    BTC: {
                      pendingConfig: {
                        amount: '125',
                        direction: 'short',
                        timestamp: Date.now(),
                      },
                    },
                  },
                },
                testnet: {},
              },
            }),
          ),
        },
      );

      expect(result.current.orderForm.direction).toBe('short');
      expect(result.current.orderForm.amount).toBe('125');
    });

    it('prefers a navigation direction over a pending draft direction', () => {
      const { result } = renderHook(
        () =>
          useQuotedOrderForm({
            initialAsset: 'BTC',
            initialDirection: 'long',
            fallbackAmount: '',
          }),
        {
          wrapper: createWrapper(
            createPerpsControllerStore({
              isTestnet: false,
              tradeConfigurations: {
                mainnet: {
                  hyperliquid: {
                    BTC: {
                      pendingConfig: {
                        amount: '125',
                        direction: 'short',
                        timestamp: Date.now(),
                      },
                    },
                  },
                },
                testnet: {},
              },
            }),
          ),
        },
      );

      expect(result.current.orderForm.direction).toBe('long');
      expect(result.current.orderForm.amount).toBe('125');
    });

    it('uses the persisted market-agnostic order type when no pending or navigation type exists', () => {
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(
          createPerpsControllerStore({ selectedOrderType: 'limit' }),
        ),
      });

      expect(result.current.orderForm.type).toBe('limit');
    });

    it('prefers the persisted global order type over a stale per-market pending type', () => {
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(
          createPerpsControllerStore({
            isTestnet: false,
            selectedOrderType: 'limit',
            tradeConfigurations: {
              mainnet: {
                hyperliquid: {
                  BTC: {
                    pendingConfig: {
                      amount: '125',
                      orderType: 'market',
                      timestamp: Date.now(),
                    },
                  },
                },
              },
              testnet: {},
            },
          }),
        ),
      });

      expect(result.current.orderForm.type).toBe('limit');
      expect(result.current.orderForm.amount).toBe('125');
    });

    it('ignores a persisted Pro-only order type when hydrating Lite', () => {
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(
          createPerpsControllerStore({
            mode: PerpsMode.Lite,
            selectedOrderType: 'twap',
          }),
        ),
      });

      expect(result.current.orderForm.type).toBe('market');
      expect(
        Engine.context.PerpsController.setSelectedOrderType,
      ).not.toHaveBeenCalled();
    });

    it('ignores a persisted stop-market type when hydrating Lite', () => {
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(
          createPerpsControllerStore({
            mode: PerpsMode.Lite,
            selectedOrderType: 'stop_market',
          }),
        ),
      });

      expect(result.current.orderForm.type).toBe('market');
      expect(
        Engine.context.PerpsController.setSelectedOrderType,
      ).not.toHaveBeenCalled();
    });

    it('restores a persisted TWAP order type on Pro', () => {
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(
          createPerpsControllerStore({
            mode: PerpsMode.Pro,
            selectedOrderType: 'twap',
          }),
        ),
      });

      expect(result.current.orderForm.type).toBe('twap');
    });

    it('prioritizes existing position leverage over saved config', () => {
      // Mock existing position with 10x leverage
      mockUsePerpsLivePositions.mockReturnValue({
        positions: [createMockPosition('BTC', 10)],
        isInitialLoading: false,
      });

      // Create a wrapper with saved config for BTC at 5x leverage
      const mockStoreWithSavedConfig = configureStore({
        reducer: {
          engine: (
            state = {
              backgroundState: {
                PerpsController: {
                  isTestnet: false,
                  tradeConfigurations: {
                    mainnet: {
                      hyperliquid: {
                        BTC: { leverage: 5 },
                      },
                    },
                    testnet: {},
                  },
                },
              },
            },
          ) => state,
        },
      });

      const WrapperWithSavedConfig = ({
        children,
      }: {
        children: React.ReactNode;
      }) => {
        const streamProvider = React.createElement(PerpsStreamProvider, {
          testStreamManager: createMockStreamManager(),
          children,
        } as React.ComponentProps<typeof PerpsStreamProvider>);

        return React.createElement(Provider, {
          store: mockStoreWithSavedConfig,
          children: streamProvider,
        });
      };

      // Render hook - should use existing position leverage from mocked positions
      const { result } = renderHook(
        () =>
          useQuotedOrderForm({
            initialAsset: 'BTC',
          }),
        { wrapper: WrapperWithSavedConfig },
      );

      // Should use existing position leverage (10x), not saved config (5x) or default (3x)
      expect(result.current.orderForm.leverage).toBe(10);
    });

    it('uses saved config when no existing position leverage', () => {
      // Create a wrapper with saved config for BTC at 5x leverage
      const mockStoreWithSavedConfig = configureStore({
        reducer: {
          engine: (
            state = {
              backgroundState: {
                PerpsController: {
                  isTestnet: false,
                  tradeConfigurations: {
                    mainnet: {
                      hyperliquid: {
                        BTC: { leverage: 5 },
                      },
                    },
                    testnet: {},
                  },
                },
              },
            },
          ) => state,
        },
      });

      const WrapperWithSavedConfig = ({
        children,
      }: {
        children: React.ReactNode;
      }) => {
        const streamProvider = React.createElement(PerpsStreamProvider, {
          testStreamManager: createMockStreamManager(),
          children,
        } as React.ComponentProps<typeof PerpsStreamProvider>);

        return React.createElement(Provider, {
          store: mockStoreWithSavedConfig,
          children: streamProvider,
        });
      };

      // Render without existing position leverage
      const { result } = renderHook(
        () =>
          useQuotedOrderForm({
            initialAsset: 'BTC',
          }),
        { wrapper: WrapperWithSavedConfig },
      );

      // Should use saved config (5x), not default (3x)
      expect(result.current.orderForm.leverage).toBe(5);
    });

    it('prioritizes navigation param over existing position leverage', () => {
      // Mock existing position with 10x leverage
      mockUsePerpsLivePositions.mockReturnValue({
        positions: [createMockPosition('BTC', 10)],
        isInitialLoading: false,
      });

      // Render with both navigation param (12x) and existing position leverage (10x)
      const { result } = renderHook(
        () =>
          useQuotedOrderForm({
            initialAsset: 'BTC',
            initialLeverage: 12,
          }),
        { wrapper: createWrapper() },
      );

      // Should use navigation param (12x), highest priority
      expect(result.current.orderForm.leverage).toBe(12);
    });

    it('updates leverage when existing position loads asynchronously', async () => {
      // Initial render without existing position (positions haven't loaded via WebSocket yet)
      mockUsePerpsLivePositions.mockReturnValue({
        positions: [],
        isInitialLoading: false,
      });

      const { result, rerender } = renderHook(
        () =>
          useQuotedOrderForm({
            initialAsset: 'BTC',
          }),
        { wrapper: createWrapper() },
      );

      // Initially should use default leverage (3x) since no position loaded yet
      expect(result.current.orderForm.leverage).toBe(3);

      // Simulate position loading asynchronously with 10x leverage
      act(() => {
        mockUsePerpsLivePositions.mockReturnValue({
          positions: [createMockPosition('BTC', 10)],
          isInitialLoading: false,
        });
      });

      // Re-render the existing hook instance to trigger useEffect
      rerender({});

      // Should update to 10x when position loads
      expect(result.current.orderForm.leverage).toBe(10);
    });

    it('does not update leverage when navigation param is provided even when position loads', () => {
      // Initial render with navigation param but no existing position
      mockUsePerpsLivePositions.mockReturnValue({
        positions: [],
        isInitialLoading: false,
      });

      const { result, rerender } = renderHook(
        () =>
          useQuotedOrderForm({
            initialAsset: 'BTC',
            initialLeverage: 12, // explicit navigation param
          }),
        { wrapper: createWrapper() },
      );

      // Should use navigation param (12x)
      expect(result.current.orderForm.leverage).toBe(12);

      // Simulate position loading asynchronously with 10x leverage
      mockUsePerpsLivePositions.mockReturnValue({
        positions: [createMockPosition('BTC', 10)],
        isInitialLoading: false,
      });

      // Re-render the existing hook instance to trigger useEffect
      rerender({});

      // Should still be 12x (navigation param takes priority)
      expect(result.current.orderForm.leverage).toBe(12);
    });

    it('initializes with provided values', () => {
      const { result } = renderHook(
        () =>
          useQuotedOrderForm({
            initialAsset: 'ETH',
            initialDirection: 'short',
            initialAmount: '500',
            initialLeverage: 20,
            initialType: 'limit',
          }),
        { wrapper: createWrapper() },
      );

      expect(result.current.orderForm).toEqual({
        asset: 'ETH',
        direction: 'short',
        amount: '500',
        leverage: 20,
        balancePercent: expect.any(Number),
        takeProfitPrice: undefined,
        stopLossPrice: undefined,
        limitPrice: undefined,
        type: 'limit',
      });
    });

    it('uses testnet defaults when on testnet', () => {
      mockUsePerpsNetwork.mockReturnValue('testnet');

      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });

      expect(result.current.orderForm.amount).toBe(
        TRADING_DEFAULTS.amount.testnet.toString(),
      );
    });

    it('sizes from the venue available to trade instead of withdrawable', () => {
      mockUsePerpsLiveAccount.mockReturnValue({
        account: {
          spendableBalance: '400',
          withdrawableBalance: '400',
          marginUsed: '200',
          unrealizedPnl: '0',
          returnOnEquity: '0',
          totalBalance: '1000',
        },
        isInitialLoading: false,
      });
      const withdrawableForm = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });

      mockAvailableToTradeSides = { long: '800', short: '150' };
      const { result } = renderHook(
        () => useQuotedOrderForm({ initialDirection: 'long' }),
        { wrapper: createWrapper() },
      );

      expect(result.current.perpsAvailableToTrade).toBe(800);
      expect(result.current.balanceForValidation).toBe(800);
      expect(withdrawableForm.result.current.balanceForValidation).toBe(400);
      expect(result.current.maxPossibleAmount).toBeGreaterThan(
        withdrawableForm.result.current.maxPossibleAmount,
      );

      act(() => {
        result.current.setDirection('short');
      });

      expect(result.current.perpsAvailableToTrade).toBe(150);
      expect(result.current.balanceForValidation).toBe(150);
    });

    it('raises available to trade when the venue stream updates', () => {
      mockAvailableToTradeSides = { long: '800', short: '800' };
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });

      expect(result.current.balanceForValidation).toBe(800);

      const subscription = (
        Engine.context.PerpsController.subscribeToAvailableToTrade as jest.Mock
      ).mock.calls.at(-1)?.[0] as {
        callback: (update: {
          providerId: 'hyperliquid';
          symbol: string;
          long: string;
          short: string;
        }) => void;
      };

      act(() => {
        subscription.callback({
          providerId: 'hyperliquid',
          symbol: 'BTC',
          long: '900',
          short: '900',
        });
      });

      expect(result.current.perpsAvailableToTrade).toBe(900);
      expect(result.current.balanceForValidation).toBe(900);
    });

    interface AvailableToTradeSubscription {
      callback: (update: {
        providerId: 'hyperliquid';
        symbol: string;
        long: string;
        short: string;
      }) => void;
      onError?: (error: Error) => void;
    }
    const latestAvailableToTradeSubscription =
      (): AvailableToTradeSubscription =>
        (
          Engine.context.PerpsController
            .subscribeToAvailableToTrade as jest.Mock
        ).mock.calls.at(-1)?.[0] as AvailableToTradeSubscription;
    const accountWithSpendable = (spendableBalance: string) => ({
      account: {
        spendableBalance,
        withdrawableBalance: spendableBalance,
        marginUsed: '0',
        unrealizedPnl: '0',
        returnOnEquity: '0',
        totalBalance: spendableBalance,
      },
      isInitialLoading: false,
    });

    it('keeps the balance unknown, and sizes nothing from it, until the venue reports', () => {
      mockHoldAvailableToTrade = true;
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });
      const initialAmount = result.current.orderForm.amount;

      expect(result.current.perpsAvailableToTrade).toBeUndefined();
      expect(result.current.isAvailableToTradeLoading).toBe(true);
      expect(result.current.maxPossibleAmount).toBe(0);

      act(() => {
        result.current.handleMaxAmount();
        result.current.handlePercentageAmount(0.5);
      });

      expect(result.current.orderForm.amount).toBe(initialAmount);
    });

    it('leaves loading and uses the account spendable balance when the stream errors before a value', () => {
      mockHoldAvailableToTrade = true;
      mockUsePerpsLiveAccount.mockReturnValue(accountWithSpendable('400'));
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });
      expect(result.current.isAvailableToTradeLoading).toBe(true);

      act(() => {
        latestAvailableToTradeSubscription().onError?.(
          new Error('stream closed'),
        );
      });

      expect(result.current.isAvailableToTradeLoading).toBe(false);
      expect(result.current.perpsAvailableToTrade).toBe(400);
      expect(result.current.balanceForValidation).toBe(400);
      expect(result.current.maxPossibleAmount).toBeGreaterThan(0);
    });

    it('stays loading when the stream errors before the account reports a spendable balance', () => {
      mockHoldAvailableToTrade = true;
      mockUsePerpsLiveAccount.mockReturnValue({
        account: null,
        isInitialLoading: true,
      });
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });

      act(() => {
        latestAvailableToTradeSubscription().onError?.(
          new Error('stream closed'),
        );
      });

      expect(result.current.perpsAvailableToTrade).toBeUndefined();
      expect(result.current.isAvailableToTradeLoading).toBe(true);
    });

    it('falls back to the account spendable balance when the stream errors after a value', () => {
      mockUsePerpsLiveAccount.mockReturnValue(accountWithSpendable('400'));
      mockAvailableToTradeSides = { long: '800', short: '800' };
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });
      expect(result.current.balanceForValidation).toBe(800);

      act(() => {
        latestAvailableToTradeSubscription().onError?.(
          new Error('stream closed'),
        );
      });

      expect(result.current.isAvailableToTradeLoading).toBe(false);
      expect(result.current.balanceForValidation).toBe(400);
    });

    it('returns to the venue figure when the stream reports again after an error', () => {
      mockHoldAvailableToTrade = true;
      mockUsePerpsLiveAccount.mockReturnValue(accountWithSpendable('400'));
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });
      act(() => {
        latestAvailableToTradeSubscription().onError?.(
          new Error('stream closed'),
        );
      });
      expect(result.current.perpsAvailableToTrade).toBe(400);

      act(() => {
        latestAvailableToTradeSubscription().callback({
          providerId: 'hyperliquid',
          symbol: 'BTC',
          long: '900',
          short: '900',
        });
      });

      expect(result.current.perpsAvailableToTrade).toBe(900);
      expect(result.current.balanceForValidation).toBe(900);
    });

    it('does not treat an unknown Perps balance as zero while a payment balance caps the order', () => {
      mockHoldAvailableToTrade = true;
      const { result } = renderHook(
        () => useQuotedOrderForm({ effectiveAvailableBalance: 125 }),
        { wrapper: createWrapper() },
      );

      expect(result.current.perpsAvailableToTrade).toBeUndefined();
      expect(result.current.isAvailableToTradeLoading).toBe(false);
      expect(result.current.balanceForValidation).toBe(125);
    });

    it('keeps a typed amount when available to trade arrives later', () => {
      mockHoldAvailableToTrade = true;
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });
      const subscription = (
        Engine.context.PerpsController.subscribeToAvailableToTrade as jest.Mock
      ).mock.calls.at(-1)?.[0] as {
        callback: (update: {
          providerId: 'hyperliquid';
          symbol: string;
          long: string;
          short: string;
        }) => void;
      };

      act(() => {
        result.current.setAmount('42');
      });
      act(() => {
        subscription.callback({
          providerId: 'hyperliquid',
          symbol: 'BTC',
          long: '1000',
          short: '1000',
        });
      });

      expect(result.current.perpsAvailableToTrade).toBe(1000);
      expect(result.current.orderForm.amount).toBe('42');
    });

    it('replaces the default amount with zero when available to trade is zero', () => {
      mockAvailableToTradeSides = { long: '0', short: '0' };

      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });

      expect(result.current.perpsAvailableToTrade).toBe(0);
      expect(result.current.orderForm.amount).toBe('0');
    });

    it('keeps a selected payment balance ahead of available to trade', () => {
      mockUsePerpsLiveAccount.mockReturnValue({
        account: {
          spendableBalance: '400',
          withdrawableBalance: '400',
          marginUsed: '200',
          unrealizedPnl: '0',
          returnOnEquity: '0',
          totalBalance: '1000',
          crossMarginSummary: {
            accountValue: '1000',
            maintenanceMargin: '100',
            marginUsed: '200',
            notional: '2000',
          },
        },
        isInitialLoading: false,
      });

      const { result } = renderHook(
        () => useQuotedOrderForm({ effectiveAvailableBalance: 125 }),
        { wrapper: createWrapper() },
      );

      expect(result.current.balanceForValidation).toBe(125);
    });

    it('sets amount to maxPossibleAmount when available balance times leverage is less than default amount', () => {
      // Arrange - Set low available balance
      mockUsePerpsLiveAccount.mockReturnValue({
        account: {
          spendableBalance: '2', // $2 available balance
          withdrawableBalance: '2', // $2 available balance
          marginUsed: '0',
          unrealizedPnl: '0',
          returnOnEquity: '0',
          totalBalance: '2',
        },
        isInitialLoading: false,
      });

      // Act
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });

      // Assert
      // With $2 balance and 3x leverage, max is floor(6 * (1 - 0.5% buffer)) = 5 (less than $10 default)
      // Should use the max possible amount (5) instead of the default ($10)
      expect(result.current.orderForm.amount).toBe('5');
    });

    it('uses default amount when available balance times leverage is greater than default amount', () => {
      // Arrange - Set sufficient available balance
      mockUsePerpsLiveAccount.mockReturnValue({
        account: {
          spendableBalance: '5', // $5 available balance
          withdrawableBalance: '5', // $5 available balance
          marginUsed: '0',
          unrealizedPnl: '0',
          returnOnEquity: '0',
          totalBalance: '5',
        },
        isInitialLoading: false,
      });

      // Act
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });

      // Assert
      // With $5 balance and 3x leverage = $15 max amount, which is greater than $10 default
      expect(result.current.orderForm.amount).toBe(
        TRADING_DEFAULTS.amount.mainnet.toString(),
      );
    });
  });

  describe('useMemo and useEffect behavior', () => {
    it('does not overwrite user input when dependencies change', async () => {
      // Arrange - Start with balance high enough that max >= 999 after 0.5% buffer (e.g. 335 * 3x → floor(1005*0.995) = 999)
      const mockAccount = {
        account: {
          spendableBalance: '335',
          withdrawableBalance: '335',
          marginUsed: '0',
          unrealizedPnl: '0',
          returnOnEquity: '0',
          totalBalance: '335',
        },
        isInitialLoading: false,
      };
      mockUsePerpsLiveAccount.mockReturnValue(mockAccount);

      const { result, rerender } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });

      // Verify initial amount is set correctly
      expect(result.current.orderForm.amount).toBe(
        TRADING_DEFAULTS.amount.mainnet.toString(),
      );

      // Act - User changes the amount (within current max; 335*3*0.995 >= 999)
      act(() => {
        result.current.setAmount('999');
      });
      expect(result.current.orderForm.amount).toBe('999');

      // Act - The venue reports a smaller available to trade, below the typed amount
      const subscription = (
        Engine.context.PerpsController.subscribeToAvailableToTrade as jest.Mock
      ).mock.calls.at(-1)?.[0] as {
        callback: (update: {
          providerId: 'hyperliquid';
          symbol: string;
          long: string;
          short: string;
        }) => void;
      };
      act(() => {
        subscription.callback({
          providerId: 'hyperliquid',
          symbol: 'BTC',
          long: '1',
          short: '1',
        });
      });
      rerender({});

      // Assert - Amount should be clamped to the new max when effective balance drops (payment token change or balance update)
      expect(Number(result.current.orderForm.amount)).toBeLessThanOrEqual(
        result.current.maxPossibleAmount,
      );
      expect(result.current.orderForm.amount).not.toBe('999');
    });

    it('uses useMemo for initialAmountValue calculation', () => {
      // This test verifies that useMemo is working by testing different scenarios
      // that should produce different initialAmountValue calculations

      // Test 1: Low balance scenario
      mockUsePerpsLiveAccount.mockReturnValue({
        account: {
          spendableBalance: '2', // $2 balance, 3x leverage: max = floor(6 * 0.995) = 5 (less than $10 default)
          withdrawableBalance: '2', // $2 balance, 3x leverage: max = floor(6 * 0.995) = 5 (less than $10 default)
          marginUsed: '0',
          unrealizedPnl: '0',
          returnOnEquity: '0',
          totalBalance: '2',
        },
        isInitialLoading: false,
      });

      const { result: result1 } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });

      expect(result1.current.orderForm.amount).toBe('5'); // Should use maxPossibleAmount (with margin buffer)

      // Test 2: High balance scenario
      mockUsePerpsLiveAccount.mockReturnValue({
        account: {
          spendableBalance: '100', // $100 balance = $300 max with 3x leverage (more than $10 default)
          withdrawableBalance: '100', // $100 balance = $300 max with 3x leverage (more than $10 default)
          marginUsed: '0',
          unrealizedPnl: '0',
          returnOnEquity: '0',
          totalBalance: '100',
        },
        isInitialLoading: false,
      });

      const { result: result2 } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });

      expect(result2.current.orderForm.amount).toBe(
        TRADING_DEFAULTS.amount.mainnet.toString(),
      ); // Should use default amount
    });
  });

  describe('form updates', () => {
    it('updates amount', () => {
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });

      act(() => {
        result.current.setAmount('250');
      });

      expect(result.current.orderForm.amount).toBe('250');
    });

    it('updates leverage', () => {
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });

      act(() => {
        result.current.setLeverage(15);
      });

      expect(result.current.orderForm.leverage).toBe(15);
    });

    it('updates direction', () => {
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });

      act(() => {
        result.current.setDirection('short');
      });

      expect(result.current.orderForm.direction).toBe('short');
    });

    it('updates asset and clears asset-specific price drafts', () => {
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });

      act(() => {
        result.current.setLimitPrice('50000');
        result.current.setTriggerPrice('51000');
        result.current.commitLimitPrice('50000');
        result.current.commitTriggerPrice('51000');
      });

      expect(result.current.orderForm.limitPrice).toBe('50000');
      expect(result.current.triggerPrice).toBe('51000');
      expect(result.current.hasBlurredLimitPrice).toBe(true);
      expect(result.current.hasBlurredTriggerPrice).toBe(true);

      act(() => {
        result.current.setAsset('SOL');
      });

      expect(result.current.orderForm.asset).toBe('SOL');
      expect(result.current.orderForm.limitPrice).toBeUndefined();
      expect(result.current.triggerPrice).toBeUndefined();
      expect(result.current.hasBlurredLimitPrice).toBe(false);
      expect(result.current.hasBlurredTriggerPrice).toBe(false);
    });

    it('updates take profit price', () => {
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });

      act(() => {
        result.current.setTakeProfitPrice('55000');
      });

      expect(result.current.orderForm.takeProfitPrice).toBe('55000');
    });

    it('updates stop loss price', () => {
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });

      act(() => {
        result.current.setStopLossPrice('45000');
      });

      expect(result.current.orderForm.stopLossPrice).toBe('45000');
    });

    it('updates limit price', () => {
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });

      act(() => {
        result.current.setLimitPrice('50000');
      });

      expect(result.current.orderForm.limitPrice).toBe('50000');
    });

    it('updates trigger price independently of OrderFormState', () => {
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });

      act(() => {
        result.current.setTriggerPrice('91000');
      });

      expect(result.current.triggerPrice).toBe('91000');
      expect(result.current.orderForm).not.toHaveProperty('triggerPrice');
    });

    it('resets price interaction state without clearing price values', () => {
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });

      act(() => {
        result.current.commitLimitPrice('50000');
        result.current.commitTriggerPrice('51000');
      });
      expect(result.current.hasBlurredLimitPrice).toBe(true);
      expect(result.current.hasBlurredTriggerPrice).toBe(true);

      act(() => {
        result.current.resetPriceInputInteraction();
      });

      expect(result.current.orderForm.limitPrice).toBe('50000');
      expect(result.current.triggerPrice).toBe('51000');
      expect(result.current.hasBlurredLimitPrice).toBe(false);
      expect(result.current.hasBlurredTriggerPrice).toBe(false);
    });

    it('updates order type', () => {
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });

      act(() => {
        result.current.setOrderType('limit');
      });

      expect(result.current.orderForm.type).toBe('limit');
      expect(
        Engine.context.PerpsController.setSelectedOrderType,
      ).toHaveBeenCalledWith('limit');
    });

    it('clears the active price field when the order type changes', () => {
      // A field tied to the previous type (e.g. a Scale rung) no longer
      // exists once the type changes, so a stale selection must not persist.
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });

      act(() => {
        result.current.setActivePriceField('scaleStart');
      });
      expect(result.current.activePriceField).toBe('scaleStart');

      act(() => {
        result.current.setOrderType('limit');
      });

      expect(result.current.activePriceField).toBeNull();
    });

    it('clears the active price field when the asset changes', () => {
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });

      act(() => {
        result.current.setActivePriceField('limit');
      });
      expect(result.current.activePriceField).toBe('limit');

      act(() => {
        result.current.setAsset('SOL');
      });

      expect(result.current.activePriceField).toBeNull();
    });

    it('commits an order-book price to the limit field without a registered handler', () => {
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });

      let committed = false;
      act(() => {
        committed = result.current.commitPriceToField('limit', '50000');
      });

      expect(committed).toBe(true);
      expect(result.current.orderForm.limitPrice).toBe('50000');
      expect(result.current.hasBlurredLimitPrice).toBe(true);
    });

    it('commits an order-book price to the trigger field without a registered handler', () => {
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });

      let committed = false;
      act(() => {
        committed = result.current.commitPriceToField('trigger', '51000');
      });

      expect(committed).toBe(true);
      expect(result.current.triggerPrice).toBe('51000');
      expect(result.current.hasBlurredTriggerPrice).toBe(true);
    });

    it('returns false for a Pro-only field with no registered handler', () => {
      // Lite never registers Scale/Chase handlers, so the caller (an
      // order-book tap) knows to fall back to its own default field.
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });

      let committed = true;
      act(() => {
        committed = result.current.commitPriceToField('scaleStart', '50000');
      });

      expect(committed).toBe(false);
    });

    it('routes to a handler registered for a Pro-only field', () => {
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });

      const scaleStartHandler = jest.fn();
      act(() => {
        result.current.registerPriceFieldHandlers({
          scaleStart: scaleStartHandler,
        });
      });

      let committed = false;
      act(() => {
        committed = result.current.commitPriceToField('scaleStart', '50000');
      });

      expect(committed).toBe(true);
      expect(scaleStartHandler).toHaveBeenCalledWith('50000');
    });

    it('persists leverage via saveTradeConfiguration', () => {
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });

      act(() => {
        result.current.setLeverage(15);
      });

      expect(
        Engine.context.PerpsController.saveTradeConfiguration,
      ).toHaveBeenCalledWith('BTC', 15, undefined);
    });

    it('persists leverage under the order venue', () => {
      const { result } = renderHook(
        () => usePerpsOrderForm({ providerId: 'lighter' }),
        { wrapper: createWrapper() },
      );

      act(() => {
        result.current.setLeverage(30);
      });

      expect(
        Engine.context.PerpsController.saveTradeConfiguration,
      ).toHaveBeenCalledWith('BTC', 30, 'lighter');
    });

    it('updates multiple fields at once', () => {
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });

      act(() => {
        result.current.updateOrderForm({
          amount: '300',
          leverage: 25,
          direction: 'short',
        });
      });

      expect(result.current.orderForm.amount).toBe('300');
      expect(result.current.orderForm.leverage).toBe(25);
      expect(result.current.orderForm.direction).toBe('short');
    });
  });

  describe('percentage handlers', () => {
    it('handles percentage amount', () => {
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });

      act(() => {
        result.current.handlePercentageAmount(0.5);
      });

      expect(result.current.orderForm.amount).toBe('1500'); // 50% of 1000 * 3x leverage
    });

    it('handles max amount', () => {
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });

      act(() => {
        result.current.handleMaxAmount();
      });

      // 1000 * 3x leverage with 0.5% margin buffer = floor(3000 * 0.995) = 2985
      expect(result.current.orderForm.amount).toBe('2985');
    });

    it('handles min amount for mainnet', () => {
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });

      act(() => {
        result.current.handleMinAmount();
      });

      expect(result.current.orderForm.amount).toBe(
        TRADING_DEFAULTS.amount.mainnet.toString(),
      );
    });

    it('handles min amount for testnet', () => {
      mockUsePerpsNetwork.mockReturnValue('testnet');
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });

      act(() => {
        result.current.handleMinAmount();
      });

      expect(result.current.orderForm.amount).toBe(
        TRADING_DEFAULTS.amount.testnet.toString(),
      );
    });

    it("uses the venue's minimum for Min and the default amount", () => {
      // Arrange: Lighter reports a $1 minimum, not Hyperliquid's $10
      mockMinimumOrderAmount(1);

      // Act
      const { result } = renderHook(
        () => useQuotedOrderForm({ providerId: 'lighter' }),
        { wrapper: createWrapper() },
      );
      const defaultAmount = result.current.orderForm.amount;
      act(() => {
        result.current.setAmount('50');
      });
      act(() => {
        result.current.handleMinAmount();
      });

      // Assert
      expect(mockUseMinimumOrderAmount).toHaveBeenCalledWith({
        asset: 'BTC',
        providerId: 'lighter',
      });
      expect(defaultAmount).toBe('1');
      expect(result.current.orderForm.amount).toBe('1');
    });

    it('waits for the venue minimum before setting the default amount', () => {
      // Arrange: minimum unknown while capabilities load
      mockMinimumOrderAmount(undefined);
      const { result, rerender } = renderHook(
        () => useQuotedOrderForm({ providerId: 'lighter' }),
        { wrapper: createWrapper() },
      );
      const amountWhileUnknown = result.current.orderForm.amount;
      act(() => {
        result.current.handleMinAmount();
      });
      const amountAfterMinWhileUnknown = result.current.orderForm.amount;

      // Act: the venue minimum resolves
      mockMinimumOrderAmount(1);
      rerender({});

      // Assert
      expect(amountWhileUnknown).toBe('');
      expect(amountAfterMinWhileUnknown).toBe('');
      expect(result.current.orderForm.amount).toBe('1');
    });

    it('keeps a user-entered amount when the venue minimum resolves', () => {
      // Arrange
      mockMinimumOrderAmount(undefined);
      const { result, rerender } = renderHook(
        () => useQuotedOrderForm({ providerId: 'lighter' }),
        { wrapper: createWrapper() },
      );
      act(() => {
        result.current.setAmount('25');
      });

      // Act
      mockMinimumOrderAmount(1);
      rerender({});

      // Assert
      expect(result.current.orderForm.amount).toBe('25');
    });

    it('clamps near-100% amounts to maxPossibleAmount', () => {
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });

      act(() => {
        result.current.handlePercentageAmount(0.999);
      });

      const at999 = Number(result.current.orderForm.amount);

      act(() => {
        result.current.handlePercentageAmount(1);
      });

      const at100 = Number(result.current.orderForm.amount);

      expect(at999).toBeLessThanOrEqual(at100);
      expect(at100).toBe(result.current.maxPossibleAmount);
    });

    it('caps an amount set above the margin max at that max', () => {
      // The Pro order-book size fill (TAT-4085) relies on this cap.
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });
      const marginMax = result.current.maxPossibleAmount;

      act(() => {
        result.current.setAmount(String(marginMax * 10));
      });

      expect(marginMax).toBeGreaterThan(0);
      expect(result.current.orderForm.amount).toBe(
        String(Math.floor(marginMax)),
      );
    });

    it('does not clamp typed amounts while a max override is set', () => {
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });

      act(() => {
        result.current.setMaxPossibleAmountOverride(1000);
        result.current.setAmount('5000');
      });

      expect(result.current.maxPossibleAmount).toBe(1000);
      expect(result.current.orderForm.amount).toBe('5000');
    });

    it('restores the margin-based max when the override is cleared', () => {
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });
      const marginMax = result.current.maxPossibleAmount;

      act(() => {
        result.current.setMaxPossibleAmountOverride(marginMax + 5000);
      });
      act(() => {
        result.current.setMaxPossibleAmountOverride(null);
      });

      expect(result.current.maxPossibleAmount).toBe(marginMax);
    });

    it('does not update amount when balance is 0', () => {
      mockUsePerpsLiveAccount.mockReturnValue({
        account: {
          spendableBalance: '0',
          withdrawableBalance: '0',
          marginUsed: '0',
          unrealizedPnl: '0',
          returnOnEquity: '0',
          totalBalance: '0',
        },
        isInitialLoading: false,
      });

      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });
      const initialAmount = result.current.orderForm.amount;

      act(() => {
        result.current.handlePercentageAmount(0.5);
      });

      expect(result.current.orderForm.amount).toBe(initialAmount);
    });
  });

  describe('fee-adjusted max amount', () => {
    const feeRate = 0.0045;

    it('reserves the trading fee so margin plus fee fits the balance at 100%', () => {
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });
      const unreservedMax = result.current.maxPossibleAmount;

      act(() => {
        result.current.setEstimatedFeeRate(feeRate);
      });
      act(() => {
        result.current.handlePercentageAmount(1);
      });

      const notional = Number(result.current.orderForm.amount);
      const { leverage } = result.current.orderForm;
      expect(result.current.maxPossibleAmount).toBeLessThan(unreservedMax);
      expect(notional).toBe(result.current.maxPossibleAmount);
      expect(notional / leverage + notional * feeRate).toBeLessThanOrEqual(
        1000,
      );
    });

    it('lowers an amount held at max when the quoted fee rate rises', () => {
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });
      act(() => {
        result.current.setEstimatedFeeRate(0.001);
      });
      act(() => {
        result.current.handlePercentageAmount(1);
      });
      const lowFeeMax = Number(result.current.orderForm.amount);

      act(() => {
        result.current.setEstimatedFeeRate(0.02);
      });

      expect(result.current.maxPossibleAmount).toBeLessThan(lowFeeMax);
      expect(Number(result.current.orderForm.amount)).toBe(
        result.current.maxPossibleAmount,
      );
    });

    it('keeps the max unavailable until the fee quote arrives', () => {
      const { result } = renderHook(() => usePerpsOrderForm(), {
        wrapper: createWrapper(),
      });

      expect(result.current.maxPossibleAmount).toBe(0);
      expect(result.current.isMaxAmountKnown).toBe(false);

      act(() => {
        result.current.setEstimatedFeeRate(feeRate);
      });

      expect(result.current.maxPossibleAmount).toBeGreaterThan(0);
      expect(result.current.isMaxAmountKnown).toBe(true);
    });

    it('leaves the amount alone when Max or a percentage is picked before the fee quote', () => {
      const { result } = renderHook(() => usePerpsOrderForm(), {
        wrapper: createWrapper(),
      });
      const amountBefore = result.current.orderForm.amount;

      act(() => {
        result.current.handleMaxAmount();
      });
      act(() => {
        result.current.handlePercentageAmount(0.5);
      });

      expect(result.current.orderForm.amount).toBe(amountBefore);
    });

    it('drops the max again when the quote is cleared', () => {
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });

      act(() => {
        result.current.setEstimatedFeeRate(feeRate);
      });
      act(() => {
        result.current.setEstimatedFeeRate(undefined);
      });

      expect(result.current.maxPossibleAmount).toBe(0);
      expect(result.current.isMaxAmountKnown).toBe(false);
    });
  });

  describe('pay-with-token max amount', () => {
    const paymentBalance = 1000;
    // Market orders deposit margin plus the max slippage, so the default
    // slippage must fit the balance on top of margin and fees.
    const defaultSlippageRate = PERPS_SLIPPAGE_DEFAULT_BPS / 10_000;

    it('reserves slippage so the buffered deposit fits the payment balance at 100%', () => {
      const { result } = renderHook(
        () => useQuotedOrderForm({ effectiveAvailableBalance: paymentBalance }),
        { wrapper: createWrapper() },
      );
      const feeRate = 0.0045;
      act(() => {
        result.current.setEstimatedFeeRate(feeRate);
      });
      act(() => {
        result.current.handlePercentageAmount(1);
      });

      const notional = Number(result.current.orderForm.amount);
      const { leverage } = result.current.orderForm;
      const margin = notional / leverage;
      const deposit = margin * (1 + defaultSlippageRate) + notional * feeRate;
      expect(notional).toBe(result.current.maxPossibleAmount);
      expect(deposit).toBeLessThanOrEqual(paymentBalance);
    });

    it('fits the mark-priced deposit in the payment balance when mark is above mid', () => {
      const midPrice = 50000;
      const markPrice = 50500;
      mockUsePerpsLivePrices.mockReturnValue({
        BTC: {
          price: String(midPrice),
          markPrice: String(markPrice),
          timestamp: Date.now(),
          symbol: 'BTC',
          isTradable: true,
        },
      });
      const { result } = renderHook(
        () => useQuotedOrderForm({ effectiveAvailableBalance: paymentBalance }),
        { wrapper: createWrapper() },
      );
      const feeRate = 0.0045;
      act(() => {
        result.current.setEstimatedFeeRate(feeRate);
      });
      act(() => {
        result.current.handlePercentageAmount(1);
      });

      const notional = Number(result.current.orderForm.amount);
      const { leverage } = result.current.orderForm;
      const markMargin = ((notional / midPrice) * markPrice) / leverage;
      const deposit =
        markMargin * (1 + defaultSlippageRate) + notional * feeRate;
      expect(notional).toBeGreaterThan(0);
      expect(deposit).toBeLessThanOrEqual(paymentBalance);
    });

    it('does not reserve slippage when paying from the Perps balance', () => {
      const { result: perpsBalance } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });
      const { result: paymentToken } = renderHook(
        () => useQuotedOrderForm({ effectiveAvailableBalance: 1000 }),
        { wrapper: createWrapper() },
      );

      expect(paymentToken.current.maxPossibleAmount).toBeLessThan(
        perpsBalance.current.maxPossibleAmount,
      );
    });

    it('does not reserve slippage for limit orders', () => {
      const { result } = renderHook(
        () => useQuotedOrderForm({ effectiveAvailableBalance: paymentBalance }),
        { wrapper: createWrapper() },
      );
      const marketMax = result.current.maxPossibleAmount;

      act(() => {
        result.current.setOrderType('limit');
      });

      expect(result.current.maxPossibleAmount).toBeGreaterThan(marketMax);
    });
  });

  describe('limit order price adjustment', () => {
    it('uses limit price for maxPossibleAmount when order type is limit', () => {
      // Use low-precision asset where price difference causes rounding differences
      mockUsePerpsMarketData.mockReturnValue({
        marketData: {
          szDecimals: 0, // Low precision makes rounding impact visible
          name: 'BTC',
          maxLeverage: 10,
          marginTableId: 1,
        },
        refetch: jest.fn(),
        isLoading: false,
        isProviderMetadataAvailable: true,
        error: null,
      });

      // Small balance so rounding matters
      mockUsePerpsLiveAccount.mockReturnValue({
        account: {
          spendableBalance: '10',
          withdrawableBalance: '10',
          marginUsed: '0',
          unrealizedPnl: '0',
          returnOnEquity: '0',
          totalBalance: '10',
        },
        isInitialLoading: false,
      });

      // BTC at $50000 with szDecimals=0: position size rounding is per whole token
      mockUsePerpsLivePrices.mockReturnValue({
        BTC: {
          price: '50000',
          timestamp: Date.now(),
          symbol: 'BTC',
          isTradable: true,
        },
      });

      const { result } = renderHook(
        () =>
          useQuotedOrderForm({
            initialAsset: 'BTC',
            initialType: 'limit',
          }),
        { wrapper: createWrapper() },
      );

      const marketMax = result.current.maxPossibleAmount;

      // Set limit price much lower — at $1, same USD buys many more whole tokens
      act(() => {
        result.current.setLimitPrice('1');
      });

      const limitMax = result.current.maxPossibleAmount;

      // With szDecimals=0 and price=$1 vs $50000, the rounding impact is drastically different
      expect(limitMax).not.toBe(marketMax);
    });

    it('falls back to market price when limit price is empty', () => {
      const { result } = renderHook(
        () =>
          useQuotedOrderForm({
            initialAsset: 'BTC',
            initialType: 'limit',
          }),
        { wrapper: createWrapper() },
      );

      const maxWithoutLimit = result.current.maxPossibleAmount;

      act(() => {
        result.current.setLimitPrice('');
      });

      expect(result.current.maxPossibleAmount).toBe(maxWithoutLimit);
    });

    it('recalculates maxPossibleAmount when limit price changes', () => {
      // Use low-precision asset where price difference causes rounding differences
      mockUsePerpsMarketData.mockReturnValue({
        marketData: {
          szDecimals: 0,
          name: 'BTC',
          maxLeverage: 10,
          marginTableId: 1,
        },
        refetch: jest.fn(),
        isLoading: false,
        isProviderMetadataAvailable: true,
        error: null,
      });

      mockUsePerpsLiveAccount.mockReturnValue({
        account: {
          spendableBalance: '10',
          withdrawableBalance: '10',
          marginUsed: '0',
          unrealizedPnl: '0',
          returnOnEquity: '0',
          totalBalance: '10',
        },
        isInitialLoading: false,
      });

      const { result } = renderHook(
        () =>
          useQuotedOrderForm({
            initialAsset: 'BTC',
            initialType: 'limit',
          }),
        { wrapper: createWrapper() },
      );

      // $1 per token → 30 tokens max → rounding at whole-token level
      act(() => {
        result.current.setLimitPrice('1');
      });

      const maxAt1 = result.current.maxPossibleAmount;

      // $50000 per token → 0 tokens max at szDecimals=0
      act(() => {
        result.current.setLimitPrice('50000');
      });

      const maxAt50k = result.current.maxPossibleAmount;

      expect(maxAt1).not.toBe(maxAt50k);
    });

    it('uses market price for maxPossibleAmount when order type is market', () => {
      const { result } = renderHook(
        () =>
          useQuotedOrderForm({
            initialAsset: 'BTC',
            initialType: 'market',
          }),
        { wrapper: createWrapper() },
      );

      const marketMax = result.current.maxPossibleAmount;

      // Setting limit price when order type is market should not affect max
      act(() => {
        result.current.setLimitPrice('100000');
      });

      expect(result.current.maxPossibleAmount).toBe(marketMax);
    });
  });

  describe('trigger-market sizing', () => {
    it('uses the TP/SL default cap when calculating the maximum buy amount', () => {
      const { result } = renderHook(
        () =>
          useQuotedOrderForm({
            initialAsset: 'BTC',
            initialType: 'stop_market',
          }),
        {
          wrapper: createWrapper(
            createPerpsControllerStore({ mode: PerpsMode.Pro }),
          ),
        },
      );

      act(() => {
        result.current.setTriggerPrice('90000');
      });
      const triggerMarketMax = result.current.maxPossibleAmount;

      act(() => {
        result.current.setOrderType('market');
      });
      const marketMax = result.current.maxPossibleAmount;

      expect(triggerMarketMax).toBeLessThan(marketMax);
    });

    it('recalculates trigger-market sizing after max slippage state changes', () => {
      const store = createPerpsStore(300, { mode: PerpsMode.Pro });
      const { result } = renderHook(
        () =>
          useQuotedOrderForm({
            initialAsset: 'BTC',
            initialType: 'stop_market',
          }),
        { wrapper: createWrapper(store) },
      );

      act(() => {
        result.current.setTriggerPrice('90000');
      });

      const maxAtThreePercent = result.current.maxPossibleAmount;

      act(() => {
        store.dispatch({ type: SET_MAX_SLIPPAGE, payload: 1000 });
      });

      expect(result.current.maxPossibleAmount).toBeLessThan(maxAtThreePercent);
    });
  });

  describe('empty amount handling', () => {
    it('converts empty string to 0', () => {
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });

      act(() => {
        result.current.setAmount('');
      });

      expect(result.current.orderForm.amount).toBe('0');
    });
  });

  describe('callback referential stability', () => {
    const STABLE_CALLBACKS = [
      'updateOrderForm',
      'setAmount',
      'setLeverage',
      'setDirection',
      'setAsset',
      'setTakeProfitPrice',
      'setStopLossPrice',
      'setLimitPrice',
      'setTriggerPrice',
      'setOrderType',
      'setActivePriceField',
      'registerPriceFieldHandlers',
      'commitPriceToField',
      'handlePercentageAmount',
      'handleMaxAmount',
      'handleMinAmount',
    ] as const;

    it('keeps callback identities stable across re-renders with no state changes', () => {
      const { result, rerender } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });

      const first = STABLE_CALLBACKS.map((key) => result.current[key]);

      rerender({});

      STABLE_CALLBACKS.forEach((key, index) => {
        expect(result.current[key]).toBe(first[index]);
      });
    });

    it('keeps state-independent setter identities stable after a state change', () => {
      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });

      // Setters that use functional updates only and have no reactive deps
      const stateIndependent = [
        'updateOrderForm',
        'setAmount',
        'setLeverage',
        'setDirection',
        'setAsset',
        'setTakeProfitPrice',
        'setStopLossPrice',
        'setLimitPrice',
        'setTriggerPrice',
        'setOrderType',
      ] as const;

      const before = stateIndependent.map((key) => result.current[key]);

      act(() => {
        result.current.setAmount('250');
      });

      expect(result.current.orderForm.amount).toBe('250');

      stateIndependent.forEach((key, index) => {
        expect(result.current[key]).toBe(before[index]);
      });
    });

    it('preserves setStopLossPrice DevLogger side effect and clearing behavior', () => {
      const devLoggerSpy = jest.spyOn(DevLogger, 'log').mockImplementation();

      const { result } = renderHook(() => useQuotedOrderForm(), {
        wrapper: createWrapper(),
      });

      act(() => {
        result.current.setStopLossPrice('45000');
      });
      expect(result.current.orderForm.stopLossPrice).toBe('45000');

      act(() => {
        result.current.setStopLossPrice('');
      });
      expect(result.current.orderForm.stopLossPrice).toBeUndefined();

      expect(devLoggerSpy).toHaveBeenCalledWith(
        '[Order Debug] setStopLossPrice state update:',
        expect.objectContaining({ wasCleared: true }),
      );

      devLoggerSpy.mockRestore();
    });
  });
});
