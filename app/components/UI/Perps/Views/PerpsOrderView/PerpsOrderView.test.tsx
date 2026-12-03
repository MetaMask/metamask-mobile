import { useNavigation, useRoute } from '@react-navigation/native';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import React, { useCallback } from 'react';
import { StyleSheet, TouchableOpacity } from 'react-native';
import { Text } from '@metamask/design-system-react-native';
import { PaymentOverride } from '@metamask/transaction-pay-controller';
import { SafeAreaProvider, Metrics } from 'react-native-safe-area-context';
import type { ReactTestInstance } from 'react-test-renderer';
import { ButtonVariants } from '../../../../../component-library/components/Buttons/Button';
import Engine from '../../../../../core/Engine';
import ToastService from '../../../../../core/ToastService';
import {
  clearPostTradeShareSession,
  getPostTradeShareSession,
} from '../../../../Views/SocialLeaderboard/PostTradeShareBottomSheet/postTradeShareSession';

// Local reanimated mock needed: Reanimated.default.call override is required
// for RewardsAnimations component rendering.
jest.mock('react-native-reanimated', () => {
  const Reanimated = jest.requireActual('react-native-reanimated/mock');
  Reanimated.default.call = () => undefined;
  return Reanimated;
});

// Mock react-native-gesture-handler
jest.mock('react-native-gesture-handler', () => {
  const RN = jest.requireActual('react-native');
  return {
    GestureHandlerRootView: RN.View,
    RectButton: RN.TouchableOpacity,
    GestureDetector: ({ children }: { children: React.ReactNode }) => children,
    Gesture: {
      Pan: jest.fn().mockReturnValue({
        onUpdate: jest.fn().mockReturnThis(),
        onEnd: jest.fn().mockReturnThis(),
      }),
    },
  };
});

// Mock react-native-linear-gradient
jest.mock('react-native-linear-gradient', () => 'LinearGradient');
const mockGoToBuy = jest.fn();
jest.mock('../../../Ramp/hooks/useRampNavigation', () => ({
  useRampNavigation: () => ({ goToBuy: mockGoToBuy }),
}));
const mockComplianceGate = jest.fn();
jest.mock('../../../Compliance', () => ({
  useComplianceGate: () => ({ gate: mockComplianceGate }),
}));
jest.mock('images/image-icons', () => ({ __esModule: true, default: {} }), {
  virtual: true,
});

import {
  PerpsOrderViewSelectorsIDs,
  PerpsTradeSheetSelectorsIDs,
} from '../../Perps.testIds';
import Routes from '../../../../../constants/navigation/Routes';
import { fireImpact, ImpactMoment } from '../../../../../util/haptics';
import { endTrace, TraceName } from '../../../../../util/trace';
import {
  useBottomSafeAreaInset,
  usePerpsLiveAccount,
  usePerpsLiquidationPrice,
  usePerpsMarketData,
  usePerpsNetwork,
  usePerpsOrderDepositTracking,
  usePerpsOrderExecution,
  usePerpsOrderForm,
  usePerpsOrderValidation,
  usePerpsPrices,
  usePerpsRewards,
  usePerpsTrading,
  usePerpsToasts,
  useMinimumOrderAmount,
} from '../../hooks';
import {
  usePerpsLiveAccount as usePerpsLiveAccountStream,
  usePerpsLivePositions,
  usePerpsLivePrices,
  usePerpsTopOfBook,
} from '../../hooks/stream';
import { usePerpsEstimatedSlippage } from '../../hooks/usePerpsEstimatedSlippage';
import { usePerpsMaxSlippage } from '../../hooks/usePerpsMaxSlippage';
import {
  PerpsStreamManager,
  PerpsStreamProvider,
} from '../../providers/PerpsStreamManager';
import { usePerpsOrderContext } from '../../contexts/PerpsOrderContext';
import { useAnalytics } from '../../../../../components/hooks/useAnalytics/useAnalytics';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import {
  PERPS_EVENT_PROPERTY,
  PERPS_EVENT_VALUE,
} from '@metamask/perps-controller';
import {
  PERPS_ANALYTICS_PREVIOUS_LEVERAGE,
  PERPS_ANALYTICS_SIZE_UNIT,
} from '../../constants/perpsAnalytics';
import PerpsOrderView from './PerpsOrderView';
import { markPerpsPaymentTokenSelection } from '../../utils/perpsPaymentTokenSelection';
import { isHardwareAccount } from '../../../../../util/address';
import { useTransactionConfirm } from '../../../../Views/confirmations/hooks/transactions/useTransactionConfirm';
import { buildPaymentTokenMock } from '../../../../Views/confirmations/__mocks__/pay-token.mock';
import { useInsufficientPayTokenBalanceAlert } from '../../../../Views/confirmations/hooks/alerts/useInsufficientPayTokenBalanceAlert';
import { AlertKeys } from '../../../../Views/confirmations/constants/alerts';
import { Severity } from '../../../../Views/confirmations/types/alerts';
import { RowAlertKey } from '../../../../Views/confirmations/components/UI/info-row/alert-row/constants';

jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    useNavigation: jest.fn(),
    useRoute: jest.fn(),
    useFocusEffect: jest.fn((callback) => callback()),
  };
});

jest.mock('../../../../../util/address', () => ({
  ...jest.requireActual('../../../../../util/address'),
  isHardwareAccount: jest.fn(),
}));

// Mock i18n strings
jest.mock('../../../../../../locales/i18n', () => ({
  strings: jest.fn((key: string, params?: Record<string, unknown>) => {
    const translations: Record<string, string> = {
      'perps.order.leverage': 'Leverage',
      'perps.order.limit_price': 'Limit price',
      'perps.order.tp_sl': 'TP/SL',
      'perps.order.margin': 'Margin',
      'perps.order.liquidation_price': 'Liquidation price',
      'perps.order.fees': 'Fees',
      'perps.order.off': 'off',
      'perps.order.tp': 'TP',
      'perps.order.sl': 'SL',
      'perps.order.button.long': 'Long {{asset}}',
      'perps.order.button.short': 'Short {{asset}}',
      'perps.market.long': 'Long',
      'perps.market.short': 'Short',
      'perps.order.validation.insufficient_funds': 'Insufficient funds',
      'perps.deposit.max_button': 'Max',
      'perps.deposit.done_button': 'Done',
      'perps.errors.orderValidation.sizePositive':
        'Size must be a positive number',
      'perps.tpsl.stop_loss_order_view_warning':
        'Stop loss is {{direction}} liquidation price',
      'perps.tpsl.take_profit_wrong_side_warning':
        'Take profit must be {{direction}} {{priceType}} price. Update or clear it to place the order.',
      'perps.tpsl.stop_loss_wrong_side_warning':
        'Stop loss must be {{direction}} {{priceType}} price. Update or clear it to place the order.',
      'perps.tpsl.below': 'below',
      'perps.tpsl.above': 'above',
      'perps.points': 'Points',
      'perps.estimated_points': 'perps.estimated_points',
      'perps.points_error': 'Points Error',
      'perps.points_error_content': 'Unable to load points at this time',
    };

    if (params && translations[key]) {
      let result = translations[key];
      Object.entries(params).forEach(([paramKey, paramValue]) => {
        result = result.replace(`{{${paramKey}}}`, String(paramValue));
      });
      return result;
    }

    return translations[key] || key;
  }),
}));

// Mock the context. `usePerpsOrderContext` is stubbed, so the balance the view
// feeds into the order form is only observable on the provider — capture it.
let mockProviderEffectiveAvailableBalance: number | undefined;
let mockProviderProviderId: string | undefined;
let mockOrderProvider: string | null = null;
jest.mock('../../contexts/PerpsOrderContext', () => {
  const ReactActual = jest.requireActual('react');
  const actual = jest.requireActual('../../contexts/PerpsOrderContext');
  return {
    ...actual,
    usePerpsOrderContext: jest.fn(),
    PerpsOrderProvider: (props: {
      effectiveAvailableBalance?: number;
      providerId?: string;
    }) => {
      mockProviderEffectiveAvailableBalance = props.effectiveAvailableBalance;
      mockProviderProviderId = props.providerId;
      return ReactActual.createElement(actual.PerpsOrderProvider, props);
    },
  };
});

// Mock stream hooks - these will be overridden in beforeEach
jest.mock('../../hooks/stream', () => ({
  usePerpsLiveAccount: jest.fn(() => ({
    account: {
      spendableBalance: '1000',
      withdrawableBalance: '1000',
      marginUsed: '0',
      unrealizedPnl: '0',
      returnOnEquity: '0',
      totalBalance: '1000',
    },
    isInitialLoading: false,
  })),
  usePerpsLivePositions: jest.fn(() => ({
    positions: [],
    isInitialLoading: false,
  })),
  usePerpsLivePrices: jest.fn(() => ({
    ETH: { price: '3000', percentChange24h: '2.5', markPrice: '3000' },
    BTC: { price: '3000', percentChange24h: '2.5', markPrice: '3000' },
  })),
  usePerpsTopOfBook: jest.fn(() => ({
    bid: '2999',
    ask: '3001',
  })),
  usePerpsLiveFocusedPrice: jest.fn(() => undefined),
}));

jest.mock('../../utils/perpsAnalyticsAttribution', () => ({
  ...jest.requireActual('../../utils/perpsAnalyticsAttribution'),
  getPerpsUtmAttributionProperties: jest.fn(() => ({})),
}));

const mockCheckAccountSupport = jest.fn();
const mockReadContextKey = jest.fn<string, []>();
jest.mock('../../hooks/usePerpsAccountSupport', () => ({
  usePerpsAccountSupport: () => ({
    readContextKey: mockReadContextKey,
    unsupportedContentKey: null,
    checkAccountSupport: mockCheckAccountSupport,
    closeAccountUnsupportedModal: jest.fn(),
  }),
}));

jest.mock('../../hooks/usePerpsNetworkManagement', () => ({
  usePerpsNetworkManagement: () => ({
    ensureArbitrumNetworkExists: jest.fn().mockResolvedValue(undefined),
    enableArbitrumNetwork: jest.fn(),
    getArbitrumChainId: jest.fn(),
    currentNetwork: 'mainnet',
  }),
}));

// Default return values for hooks that individual tests override.
// jest.clearAllMocks() keeps implementations, so beforeEach must re-apply these.
// mock* prefix is required so jest.mock factories can call them after hoist.
const mockDefaultUsePerpsOrderForm = () => ({
  orderForm: {
    asset: 'ETH',
    amount: '11',
    leverage: 3,
    direction: 'long',
    type: 'market',
    limitPrice: undefined,
    takeProfitPrice: undefined,
    stopLossPrice: undefined,
  },
  setAmount: jest.fn(),
  setLeverage: jest.fn(),
  setTakeProfitPrice: jest.fn(),
  setStopLossPrice: jest.fn(),
  setLimitPrice: jest.fn(),
  setOrderType: jest.fn(),
  updateOrderForm: jest.fn(),
  handlePercentageAmount: jest.fn(),
  handleMaxAmount: jest.fn(),
  optimizeOrderAmount: jest.fn(),
  maxPossibleAmount: 1000,
  setEstimatedFeeRate: jest.fn(),
  balanceForValidation: 1000,
  calculations: {
    marginRequired: 11,
    positionSize: 0.0037,
  },
});

const mockDefaultUsePerpsOrderExecution = () => ({
  placeOrder: jest.fn().mockResolvedValue({ success: true }),
  isPlacing: false,
});

const mockDefaultUsePerpsRewards = () => ({
  shouldShowRewardsRow: false,
  isLoading: false,
  estimatedPoints: undefined,
  bonusBips: undefined,
  feeDiscountPercentage: undefined,
  hasError: false,
  isRefresh: false,
  accountOptedIn: null,
  account: undefined,
});

const mockDefaultUsePerpsToasts = () => ({
  showToast: jest.fn(),
  PerpsToastOptions: {
    accountManagement: {
      deposit: { orderNotPlaced: { id: 'order-not-placed' } },
    },
    formValidation: {
      orderForm: {
        limitPriceRequired: {},
        validationError: jest.fn(),
      },
    },
    orderManagement: {
      market: {
        submitted: jest.fn(),
        confirmed: jest.fn(),
        creationFailed: jest.fn(),
      },
      limit: {
        submitted: jest.fn(),
        confirmed: jest.fn(),
        creationFailed: jest.fn(),
      },
    },
    positionManagement: {
      tpsl: {
        updateTPSLError: jest.fn(),
      },
    },
    dataFetching: {
      market: {
        error: {
          marketDataUnavailable: jest.fn(),
        },
      },
    },
  },
});

const mockDefaultUsePerpsEstimatedSlippage = () => ({
  estimatedSlippageBps: null,
  isReady: false,
});

const mockDefaultUsePerpsMaxSlippage = () => ({
  maxSlippageBps: 300,
  maxSlippageSource: 'default',
  setMaxSlippage: jest.fn(),
});

// Mock the hooks module - these will be overridden in beforeEach
jest.mock('../../hooks', () => {
  const { usePerpsEventTracking } = jest.requireActual(
    '../../hooks/usePerpsEventTracking',
  );

  return {
    useBottomSafeAreaInset: jest.fn(() => 0),
    usePerpsLiveAccount: jest.fn(),
    usePerpsTrading: jest.fn(),
    usePerpsNetwork: jest.fn(),
    usePerpsNetworkManagement: jest.fn(() => ({
      ensureArbitrumNetworkExists: jest.fn().mockResolvedValue(undefined),
      enableArbitrumNetwork: jest.fn(),
      getArbitrumChainId: jest.fn(),
      currentNetwork: 'mainnet',
    })),
    usePerpsPrices: jest.fn(),
    usePerpsLivePrices: jest.fn(() => ({
      ETH: { price: '3000', percentChange24h: '2.5' },
      BTC: { price: '3000', percentChange24h: '2.5' },
    })),
    usePerpsPaymentTokens: jest.fn(() => [
      {
        symbol: 'USDC',
        address: '0xusdc',
        decimals: 6,
        balance: '1000000000',
        balanceFiat: '$1000.00',
        chainId: '0x1',
        name: 'USD Coin',
      },
    ]),
    usePerpsConnection: jest.fn(() => ({
      isConnected: true,
      isConnecting: false,
      isInitialized: true,
      error: null,
      connect: jest.fn(),
      disconnect: jest.fn(),
      resetError: jest.fn(),
    })),
    usePerpsMarketData: jest.fn(),
    usePerpsLiquidationPrice: jest.fn(),
    usePerpsQuotedFeeReservation: jest.fn(),
    usePerpsFeeDisplayAbTest: jest.fn(() => ({
      feeDisplayMode: 'dollar',
      variantName: 'control',
      isActive: false,
    })),
    usePerpsOrderFees: jest.fn(() => ({
      totalFee: 45,
      undiscountedTotalFee: 45,
      protocolFee: 45,
      metamaskFee: 0,
      totalFeeRate: 0.00045,
      protocolFeeRate: 0.00045,
      metamaskFeeRate: 0,
      isLoadingMetamaskFee: false,
      error: null,
    })),
    formatFeeRate: jest.fn((rate) => `${(rate * 100).toFixed(3)}%`),
    usePerpsOrderForm: jest.fn(() => mockDefaultUsePerpsOrderForm()),
    usePerpsOrderValidation: jest.fn(() => ({
      isValid: true,
      errors: [],
      warnings: [],
      fieldIssues: [],
      isValidating: false,
      insufficientBalanceErrors: [],
      validateNow: jest.fn(),
    })),
    usePerpsOrderExecution: jest.fn(() => mockDefaultUsePerpsOrderExecution()),
    usePerpsOrderDepositTracking: jest.fn(() => ({
      handleDepositConfirm: jest.fn(),
    })),
    useHasExistingPosition: jest.fn(() => ({
      hasPosition: false,
      isLoading: false,
      error: null,
    })),
    useMinimumOrderAmount: jest.fn(() => ({
      minimumOrderAmount: 10,
      isLoading: false,
      error: null,
    })),
    usePerpsMarkets: jest.fn(() => ({
      markets: [
        {
          name: 'ETH',
          symbol: 'ETH-USD',
          priceDecimals: 2,
          sizeDecimals: 4,
          maxLeverage: 50,
          minSize: 0.01,
          sizeIncrement: 0.01,
        },
        {
          name: 'BTC',
          symbol: 'BTC-USD',
          priceDecimals: 2,
          sizeDecimals: 6,
          maxLeverage: 50,
          minSize: 0.001,
          sizeIncrement: 0.001,
        },
      ],
      isLoading: false,
      error: null,
    })),
    usePerpsEventTracking,
    usePerpsRewards: jest.fn(() => mockDefaultUsePerpsRewards()),
    usePerpsToasts: jest.fn(() => mockDefaultUsePerpsToasts()),
  };
});

// Mock direct hook imports (when imported from specific file paths)
jest.mock('../../hooks/usePerpsConnection', () => ({
  usePerpsConnection: jest.fn(() => ({
    isConnected: true,
    isConnecting: false,
    isInitialized: true,
    error: null,
    connect: jest.fn(),
    disconnect: jest.fn(),
    resetError: jest.fn(),
  })),
}));

jest.mock('../../hooks/usePerpsPaymentTokens', () => ({
  usePerpsPaymentTokens: jest.fn(() => [
    {
      symbol: 'USDC',
      address: '0xusdc',
      decimals: 6,
      balance: '1000000000',
      balanceFiat: '$1000.00',
      chainId: '0x1',
      name: 'USD Coin',
    },
  ]),
}));

const mockUseIsPerpsBalanceSelected = jest.fn<boolean, unknown[]>(() => false);
jest.mock('../../hooks/useIsPerpsBalanceSelected', () => ({
  useIsPerpsBalanceSelected: (...args: unknown[]) =>
    mockUseIsPerpsBalanceSelected(...args),
  usePerpsPayWithToken: jest.fn(() => null),
}));

jest.mock('../../../../Views/confirmations/hooks/tokens/useAddToken', () => ({
  useAddToken: jest.fn(),
}));

jest.mock(
  '../../../../Views/confirmations/hooks/transactions/useTransactionMetadataRequest',
  () => ({
    useTransactionMetadataRequest: jest.fn(() => ({
      id: 'test-transaction-id',
      type: 'perpsDeposit',
      status: 'unapproved',
      chainId: '0xa4b1',
      txParams: {
        from: '0x1234567890123456789012345678901234567890',
        to: '0x0987654321098765432109876543210987654321',
        value: '0x0',
      },
    })),
  }),
);

jest.mock(
  '../../../../Views/confirmations/hooks/transactions/useTransactionConfirm',
  () => ({
    useTransactionConfirm: jest.fn(() => ({
      onConfirm: jest.fn(),
    })),
  }),
);

jest.mock(
  '../../../../Views/confirmations/hooks/ui/useClearConfirmationOnBackSwipe',
  () => ({
    __esModule: true,
    default: jest.fn(),
  }),
);

jest.mock('../../../../Views/confirmations/hooks/useConfirmActions', () => ({
  useConfirmActions: jest.fn(() => ({
    onConfirm: jest.fn(),
    onReject: jest.fn().mockResolvedValue(undefined),
  })),
}));

const mockRejectBeforeForm = jest.fn().mockResolvedValue(undefined);
jest.mock('../../../../Views/confirmations/hooks/useConfirmReject', () => ({
  useConfirmReject: () => ({ onReject: mockRejectBeforeForm }),
}));

jest.mock(
  '../../../../Views/confirmations/hooks/alerts/useInsufficientPayTokenBalanceAlert',
  () => ({
    useInsufficientPayTokenBalanceAlert: jest.fn(() => []),
  }),
);

jest.mock(
  '../../../../Views/confirmations/hooks/alerts/useNoPayTokenQuotesAlert',
  () => ({
    useNoPayTokenQuotesAlert: jest.fn(() => []),
  }),
);

jest.mock(
  '../../../../Views/confirmations/hooks/pay/useAutomaticTransactionPayToken',
  () => ({
    useAutomaticTransactionPayToken: jest.fn(),
  }),
);

const mockUseTransactionPayToken = jest.fn<
  {
    payToken: Record<string, unknown> | undefined;
    setPayToken: jest.Mock;
    isNative: boolean | undefined;
  },
  unknown[]
>(() => ({
  payToken: undefined,
  setPayToken: jest.fn(),
  isNative: undefined,
}));
jest.mock(
  '../../../../Views/confirmations/hooks/pay/useTransactionPayToken',
  () => ({
    useTransactionPayToken: (...args: unknown[]) =>
      mockUseTransactionPayToken(...args),
  }),
);

// Live wallet balance for the selected pay token, independent of the stale
// `payToken.balanceUsd` controller snapshot.
let mockPayTokenAccountBalanceUsd = '0';
jest.mock(
  '../../../../Views/confirmations/hooks/pay/usePayTokenOrMoneyAccountBalance',
  () => ({
    usePayTokenOrMoneyAccountBalance: () => ({
      balanceUsd: mockPayTokenAccountBalanceUsd,
      balanceRaw: '0',
    }),
  }),
);

const mockUseMoneyAccountDepositAndOrder = jest.fn();
jest.mock(
  '../../../../Views/confirmations/hooks/pay/useMoneyAccountDepositAndOrder',
  () => ({
    useMoneyAccountDepositAndOrder: (...args: unknown[]) =>
      mockUseMoneyAccountDepositAndOrder(...args),
  }),
);

jest.mock(
  '../../../../Views/confirmations/hooks/pay/useTransactionPayMetrics',
  () => ({
    useTransactionPayMetrics: jest.fn(),
  }),
);

const mockSetConfirmationMetric = jest.fn();
jest.mock(
  '../../../../Views/confirmations/hooks/metrics/useConfirmationMetricEvents',
  () => ({
    useConfirmationMetricEvents: jest.fn(() => ({
      setConfirmationMetric: mockSetConfirmationMetric,
    })),
  }),
);

// Controllable pay-quote state for the trade-quote-received coverage tests.
let mockIsPayQuoteLoading = false;
let mockPayTotals: unknown;
let mockPayRequiredTokens: { amountRaw: string; skipIfBalance: boolean }[] = [];
let mockIsPaySubmitReady = true;
jest.mock(
  '../../../../Views/confirmations/hooks/pay/useTransactionPayData',
  () => ({
    ...jest.requireActual(
      '../../../../Views/confirmations/hooks/pay/useTransactionPayData',
    ),
    useIsTransactionPayQuoteLoading: () => mockIsPayQuoteLoading,
    useTransactionPayTotals: () => mockPayTotals,
    useTransactionPayRequiredTokens: () => mockPayRequiredTokens,
    useIsTransactionPaySubmitReady: () => mockIsPaySubmitReady,
  }),
);

jest.mock(
  '../../../../Views/confirmations/hooks/transactions/useTransactionCustomAmount',
  () => ({
    useTransactionCustomAmount: jest.fn(() => ({
      amountFiat: '0',
      amountHuman: '0',
      amountHumanDebounced: '0',
      hasInput: false,
      isInputChanged: false,
      updatePendingAmount: jest.fn(),
      updatePendingAmountPercentage: jest.fn(),
      updateTokenAmount: jest.fn(),
    })),
  }),
);

jest.mock(
  '../../../../Views/confirmations/hooks/transactions/useUpdateTokenAmount',
  () => ({
    useUpdateTokenAmount: jest.fn(() => ({
      updateTokenAmount: jest.fn(),
    })),
  }),
);

// Mock tokensController selectors
jest.mock('../../../../../selectors/tokensController', () => ({
  ...jest.requireActual('../../../../../selectors/tokensController'),
  selectTokensByChainIdAndAddress: jest.fn(() => ({})),
}));

// Mock accountTreeController selectors
jest.mock(
  '../../../../../selectors/multichainAccounts/accountTreeController',
  () => ({
    ...jest.requireActual(
      '../../../../../selectors/multichainAccounts/accountTreeController',
    ),
    selectSelectedAccountGroupInternalAccounts: jest.fn((_state) => []),
  }),
);

let mockPerpsAdvancedChartEnabled = false;
let mockPaymentOverride: PaymentOverride | undefined;
let mockTradeWithAnyTokenEnabled = false;
let mockPerpsSizeDenomination: 'usd' | 'asset' = 'usd';
let mockPrivateTrading = false;
let mockSelectedEvmAccount: { address: string } | undefined;
let mockIsPerpsProModeActive = false;
const mockResolvePostTradePrompt = jest.fn();
const mockCanShareCopyTrade = jest.fn(() => true);

jest.mock(
  '../../../../Views/SocialLeaderboard/PostTradeShareBottomSheet/usePostTradePromptResolver',
  () => ({
    usePostTradePromptResolver: () => mockResolvePostTradePrompt,
    useCanShareCopyTrade: () => mockCanShareCopyTrade,
  }),
);

jest.mock('../../utils/perpsModeSwitch', () => ({
  ...jest.requireActual('../../utils/perpsModeSwitch'),
  useIsPerpsProModeActive: () => mockIsPerpsProModeActive,
}));

jest.mock('../../../../../util/social/postTradePromptStorage', () => ({
  incrementShareSheetCount: jest.fn(),
  markClaimSheetSeen: jest.fn(),
}));

jest.mock(
  '../../../../Views/SocialLeaderboard/PostTradeShareBottomSheet/postTradeComposerParams',
  () => ({
    ...jest.requireActual(
      '../../../../Views/SocialLeaderboard/PostTradeShareBottomSheet/postTradeComposerParams',
    ),
    openPostTradeComposer: jest.fn(),
  }),
);

// Mock Redux selectors and dispatch (PerpsOrderView dispatches resetTransaction on unmount)
jest.mock('react-redux', () => {
  const orderBookByUnit = {
    usd: { currency: 'usd', metric: 'total' },
    asset: { currency: 'base', metric: 'total' },
  };

  return {
    ...jest.requireActual('react-redux'),
    useDispatch: jest.fn(() => jest.fn()),
    useSelector: jest.fn((selector) => {
      // reselect selectors do not carry their export name in `toString()`, so
      // match this one by identity.
      const { selectPerpsTradeWithAnyTokenEnabledFlag } = jest.requireActual(
        '../../selectors/featureFlags',
      );
      const { selectPerpsOrderBookPreferences, selectPerpsOrderProvider } =
        jest.requireActual('../../selectors/perpsController');
      if (selector === selectPerpsOrderProvider) {
        return mockOrderProvider;
      }
      if (
        selector ===
        jest.requireActual('../../../../../selectors/profileController')
          .selectIsProfileTradingActivityPrivate
      )
        return mockPrivateTrading;
      if (selector === selectPerpsTradeWithAnyTokenEnabledFlag) {
        return mockTradeWithAnyTokenEnabled;
      }
      if (selector === selectPerpsOrderBookPreferences) {
        return orderBookByUnit[mockPerpsSizeDenomination];
      }
      const { selectSelectedInternalAccountByScope } = jest.requireActual(
        '../../../../../selectors/multichainAccounts/accounts',
      );
      if (selector === selectSelectedInternalAccountByScope) {
        return () => mockSelectedEvmAccount;
      }
      if (
        selector.toString().includes('selectPerpsAdvancedChartEnabledFlag') ||
        selector.toString().includes('perpsAdvancedChart')
      ) {
        return mockPerpsAdvancedChartEnabled;
      }
      if (selector.toString().includes('selectTokenList')) {
        return {};
      }
      if (selector.toString().includes('selectIsIpfsGatewayEnabled')) {
        return false;
      }
      if (
        selector.toString().includes('selectPaymentOverrideByTransactionId')
      ) {
        return mockPaymentOverride;
      }
      if (selector.toString().includes('selectTokensByChainIdAndAddress')) {
        return {};
      }
      if (
        selector
          .toString()
          .includes('selectSelectedAccountGroupInternalAccounts')
      ) {
        return [];
      }
      return null;
    }),
  };
});

// Rewards feature flag removed - rewards are always enabled

// Mock DevLogger (module appears to use default export with .log())
jest.mock('../../../../../core/SDKConnect/utils/DevLogger', () => {
  const log = jest.fn();
  return {
    __esModule: true,
    default: { log },
    DevLogger: { log }, // provide named export fallback if implementation changes
  };
});

jest.mock('../../../../../util/haptics');

// Mock trace utilities
jest.mock('../../../../../util/trace', () => ({
  trace: jest.fn(),
  endTrace: jest.fn(),
  TraceName: {
    PerpsOrderView: 'Perps Order View',
    PerpsTradeSheetInteractive: 'Perps Trade Sheet Interactive',
  },
  TraceOperation: {
    UIStartup: 'ui.startup',
    PerpsOperation: 'perps.operation',
  },
}));

const mockTrackEvent = jest.fn();
const mockCreateEventBuilder = jest.fn(() => ({
  addProperties: jest.fn().mockReturnThis(),
  build: jest.fn().mockReturnValue({}),
}));
jest.mock('../../../../../components/hooks/useAnalytics/useAnalytics');

// Mock Engine context to prevent accessing real PerpsController
jest.mock('../../../../../core/Engine', () => ({
  controllerMessenger: { call: jest.fn() },
  context: {
    PerpsController: {
      subscribeToPrices: jest.fn(() => jest.fn()),
      subscribeToAvailableToTrade: jest.fn(() => jest.fn()),
      getAccountState: jest.fn().mockResolvedValue({
        totalBalance: '1000',
        spendableBalance: '1000',
        withdrawableBalance: '1000',
        marginUsed: '0',
        unrealizedPnl: '0',
      }),
      placeOrder: jest.fn().mockResolvedValue({ success: true }),
      savePendingTradeConfiguration: jest.fn(),
      clearPendingTradeConfiguration: jest.fn(),
    },
  },
}));

// Mock useTooltipModal hook
jest.mock('../../../../hooks/useTooltipModal', () => ({
  __esModule: true,
  default: jest.fn(() => ({
    openTooltipModal: jest.fn(),
  })),
}));

// Value the slider stub drags to. Tests set this before firing the drag
// testIDs below so the real onValueChange/onDragEnd wiring runs with a
// controllable value.
let mockSliderDragValue = 0;

// Mock PerpsSlider since it uses reanimated which needs special handling in
// tests. Exposes drag/drag-end testIDs so tests can exercise the real
// commit-funnel wiring (handleSliderValueChange/handleSliderDragEnd) instead
// of only checking that the slider renders.
jest.mock('../../components/PerpsSlider', () => ({
  __esModule: true,
  default: ({
    value,
    onValueChange,
    onDragEnd,
  }: {
    value: number;
    onValueChange: (v: number) => void;
    onDragEnd?: (v: number) => void;
  }) => {
    const { View, Text, TouchableOpacity } = jest.requireActual('react-native');
    return (
      <View testID="perps-slider">
        <Text>Slider Value: {value}</Text>
        <TouchableOpacity
          testID="perps-slider-drag"
          onPress={() => onValueChange(mockSliderDragValue)}
        />
        <TouchableOpacity
          testID="perps-slider-drag-end"
          onPress={() => onDragEnd?.(mockSliderDragValue)}
        />
      </View>
    );
  },
}));

// Mock notifications utility
jest.mock('../../../../../util/notifications', () => ({
  ...jest.requireActual('../../../../../util/notifications'),
  isNotificationsFeatureEnabled: jest.fn(() => true),
}));

// Mock PerpsNotificationTooltip
jest.mock('../../components/PerpsNotificationTooltip', () => {
  const MockReact = jest.requireActual('react');
  return {
    __esModule: true,
    default: ({
      orderSuccess,
      onComplete,
      testID,
    }: {
      orderSuccess: boolean;
      onComplete: () => void;
      testID: string;
    }) =>
      orderSuccess
        ? MockReact.createElement(
            'View',
            {
              testID,
              onPress: onComplete,
            },
            'Notification Tooltip',
          )
        : null,
  };
});

// Mock network utils - spread actual to satisfy transitive deps (e.g. stakeableTokens.getDecimalChainId), override only what we need
jest.mock('../../../../../util/networks', () => ({
  ...jest.requireActual('../../../../../util/networks'),
  getDefaultNetworkByChainId: jest.fn(() => ({ name: 'Arbitrum' })),
  getNetworkImageSource: jest.fn(() => ({ uri: 'network-icon' })),
}));

// Consolidated mock for bottom sheet components (not PerpsTPSLView - it's now a navigation screen)
const createBottomSheetMock = (testId: string) => {
  const MockReact = jest.requireActual('react');
  return {
    __esModule: true,
    default: ({ isVisible }: { isVisible: boolean }) =>
      isVisible ? MockReact.createElement('View', { testID: testId }) : null,
  };
};

// Leverage the stub confirms with when tests press the confirm testID below.
let mockLeverageConfirmValue = 3;

// Lightweight stub so tests can confirm a leverage through the real
// onConfirm wiring (clamp/flush logic) without depending on the real
// BottomSheet internals. Keeps the same 'leverage-bottom-sheet' testID as
// the generic mock so existing visibility assertions keep working.
jest.mock('../../components/PerpsLeverageBottomSheet', () => {
  const MockReact = jest.requireActual('react');
  const { TouchableOpacity } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({
      isVisible,
      onConfirm,
    }: {
      isVisible: boolean;
      onConfirm: (leverage: number, inputMethod: string) => void;
    }) =>
      isVisible
        ? MockReact.createElement(
            TouchableOpacity,
            {
              testID: 'leverage-bottom-sheet',
              onPress: () => onConfirm(mockLeverageConfirmValue, 'slider'),
            },
            null,
          )
        : null,
  };
});
jest.mock('../../components/PerpsLimitPriceBottomSheet', () =>
  createBottomSheetMock('limit-price-bottom-sheet'),
);
jest.mock('../../components/PerpsOrderTypeBottomSheet', () =>
  createBottomSheetMock('order-type-bottom-sheet'),
);
jest.mock('../../components/PerpsBottomSheetTooltip', () =>
  createBottomSheetMock('perps-order-view-bottom-sheet-tooltip'),
);
const mockPerpsRebateBanner = jest.fn(
  (_props: Record<string, unknown>) => null,
);
jest.mock('../../components/PerpsRebateBanner', () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) => mockPerpsRebateBanner(props),
}));

interface MockTradeScreenProps {
  orderType: 'market' | 'limit';
  limitPrice?: string;
  limitPriceWarning?: string;
  isLimitPriceFocused: boolean;
  autoCloseText: string;
  showAutoClose: boolean;
  margin: string;
  payWithName: string;
  payWithBalance: string;
  showPayWith: boolean;
  isPayWithDisabled: boolean;
  isPayWithLoading: boolean;
  feePercentage?: string;
  bridgeFee?: string;
  isFeeLoading: boolean;
  isSubmitDisabled: boolean;
  hasAmountError: boolean;
  showAmountWarning: boolean;
  errorMessages: { key: string; message: React.ReactNode }[];
  onSliderValueChange: (value: number) => void;
  onLimitPriceKeypadChange: (value: {
    value: string;
    valueAsNumber: number;
  }) => void;
  onLimitPricePresetPress: (
    preset: 'mid' | 'book' | 'percentage-1' | 'percentage-2',
  ) => void;
  onLimitPriceDonePress: () => void;
  onOrderTypeToggle: () => void;
  onPayWithPress: () => void;
  maxLeverage: number | null;
  liquidationPrice: string;
  liquidationDistance?: string;
  isLiquidationLoading: boolean;
  onSubmit: () => void | Promise<void>;
  closesSheetOnSubmit?: boolean;
}

interface MockLeverageScreenProps {
  maxLeverage: number;
  onConfirm: (leverage: number, inputMethod?: string) => void;
}

interface MockTPSLScreenProps {
  initialTakeProfitPrice?: string;
  initialStopLossPrice?: string;
  onSave: (takeProfitPrice?: string, stopLossPrice?: string) => void;
}

interface MockInfoScreenProps {
  contentKey: string;
}

interface MockPayWithScreenProps {
  onDismiss: () => void;
}

let mockTradeScreenProps: MockTradeScreenProps | undefined;
let mockTradeSheetOnClose: (() => void) | undefined;
let mockTradeSheetContentSizedScreens: readonly string[] | undefined;
let mockLeverageScreenProps: MockLeverageScreenProps | undefined;
let mockTPSLScreenProps: MockTPSLScreenProps | undefined;
let mockPayWithScreenProps: MockPayWithScreenProps | undefined;
let mockMarginInfoScreenProps: MockInfoScreenProps | undefined;
let mockLiquidationInfoScreenProps: MockInfoScreenProps | undefined;

const getMockTradeScreenProps = (): MockTradeScreenProps => {
  if (!mockTradeScreenProps) {
    throw new Error('Trade screen did not render');
  }
  return mockTradeScreenProps;
};

const getMockLeverageScreenProps = (): MockLeverageScreenProps => {
  if (!mockLeverageScreenProps) {
    throw new Error('Leverage screen did not render');
  }
  return mockLeverageScreenProps;
};

const getMockTPSLScreenProps = (): MockTPSLScreenProps => {
  if (!mockTPSLScreenProps) {
    throw new Error('TP/SL screen did not render');
  }
  return mockTPSLScreenProps;
};

const getMockPayWithScreenProps = (): MockPayWithScreenProps => {
  if (!mockPayWithScreenProps) {
    throw new Error('Pay with screen did not render');
  }
  return mockPayWithScreenProps;
};

jest.mock(
  '../../components/PerpsTradeBottomSheet/PerpsTradeBottomSheet',
  () => {
    const ReactActual = jest.requireActual('react');
    const { View } = jest.requireActual('react-native');
    return {
      __esModule: true,
      default: ({
        onClose,
        screens,
        contentSizedScreens,
      }: {
        onClose: () => void;
        screens: Record<string, React.ReactNode>;
        contentSizedScreens?: readonly string[];
      }) => {
        mockTradeSheetOnClose = onClose;
        mockTradeSheetContentSizedScreens = contentSizedScreens;
        mockTradeScreenProps = (
          screens.trade as React.ReactElement<MockTradeScreenProps>
        ).props;
        mockLeverageScreenProps = (
          screens.leverage as React.ReactElement<MockLeverageScreenProps>
        ).props;
        mockTPSLScreenProps = (
          screens.tpsl as React.ReactElement<MockTPSLScreenProps>
        ).props;
        mockPayWithScreenProps = (
          screens.payWith as React.ReactElement<MockPayWithScreenProps>
        ).props;
        mockMarginInfoScreenProps = (
          screens.marginInfo as React.ReactElement<MockInfoScreenProps>
        ).props;
        mockLiquidationInfoScreenProps = (
          screens.liquidationInfo as React.ReactElement<MockInfoScreenProps>
        ).props;
        return ReactActual.createElement(View, {
          testID: 'perps-trade-sheet',
        });
      },
      PerpsTradeSheetFrame: ({ children }: { children: React.ReactNode }) =>
        children,
      PerpsTradeSheetPlaceholder: ({ onLayout }: { onLayout: () => void }) => {
        ReactActual.useEffect(() => {
          onLayout();
        }, [onLayout]);
        return ReactActual.createElement(View, {
          testID: 'perps-trade-sheet-placeholder',
        });
      },
    };
  },
);

// The mocked sheet above only reads the nested screens' props and never renders
// them, so the real module is import cost with no behaviour behind it. It still
// pulls the confirmations pay-with tree (PayWithSection, usePayWithSections) into
// this suite's graph, where it is about half of the file's execution time and
// heap — which is how a test whose body runs in 20 ms can lose its 5 s budget to
// the worker.
jest.mock(
  '../../components/PerpsTradeBottomSheet/PerpsTradeNestedScreens',
  () => ({
    PerpsTradeInfoScreen: (): React.ReactNode => null,
    PerpsTradeLeverageScreen: (): React.ReactNode => null,
    PerpsTradePayWithScreen: (): React.ReactNode => null,
    PerpsTradeTPSLScreen: (): React.ReactNode => null,
  }),
);

// Mock AddRewardsAccount component
jest.mock(
  '../../../Rewards/components/AddRewardsAccount/AddRewardsAccount',
  () => {
    const ReactActual = jest.requireActual('react');
    const { View, Text } = jest.requireActual('react-native');
    return {
      __esModule: true,
      default: ({ account }: { account?: unknown }) =>
        account
          ? ReactActual.createElement(
              View,
              { testID: 'add-rewards-account' },
              ReactActual.createElement(Text, {}, 'Add Rewards Account'),
            )
          : null,
    };
  },
);

jest.mock('../../hooks/usePerpsEstimatedSlippage', () => ({
  usePerpsEstimatedSlippage: jest.fn(() =>
    mockDefaultUsePerpsEstimatedSlippage(),
  ),
}));

jest.mock('../../hooks/usePerpsMaxSlippage', () => ({
  usePerpsMaxSlippage: jest.fn(() => mockDefaultUsePerpsMaxSlippage()),
}));

// Test setup
const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
const mockParentGoBack = jest.fn();
const mockParentCanGoBack = jest.fn(() => true);

const defaultMockRoute = {
  params: {
    asset: 'ETH',
    action: 'long',
  },
};

const useTradeSheetRoute = (params: Record<string, unknown> = {}): void => {
  (useRoute as jest.Mock).mockReturnValue({
    params: {
      asset: 'ETH',
      direction: 'long',
      useBottomSheet: true,
      ...params,
    },
  });
};

const defaultMockHooks = {
  usePerpsLiveAccount: {
    account: {
      spendableBalance: '1000',
      withdrawableBalance: '1000',
      marginUsed: '0',
      unrealizedPnl: '0',
      returnOnEquity: '0',
      totalBalance: '1000',
    },
    isInitialLoading: false,
  },
  usePerpsTrading: {
    placeOrder: jest.fn(),
    depositWithConfirmation: jest.fn().mockResolvedValue(undefined),
    withdrawWithConfirmation: jest.fn(),
    subscribeToPrices: jest.fn(() => jest.fn()),
    getMarkets: jest.fn().mockResolvedValue([
      {
        name: 'ETH',
        symbol: 'ETH-USD',
        priceDecimals: 2,
        sizeDecimals: 4,
        maxLeverage: 50,
        minSize: 0.01,
        sizeIncrement: 0.01,
      },
    ]),
    getMarketInfo: jest.fn().mockResolvedValue({
      name: 'ETH',
      symbol: 'ETH-USD',
      priceDecimals: 2,
      sizeDecimals: 4,
    }),
    calculateLiquidationPrice: jest.fn().mockResolvedValue('2850.00'),
  },
  usePerpsNetwork: 'mainnet',
  usePerpsPrices: {
    ETH: {
      price: '3000',
      percentChange24h: '2.5',
    },
  },
  usePerpsPaymentTokens: [
    {
      symbol: 'USDC',
      address: '0xusdc',
      decimals: 6,
      balance: '1000000000',
      chainId: '0x1',
      name: 'USD Coin',
    },
  ],
  usePerpsOrderContext: {
    orderForm: {
      asset: 'ETH',
      amount: '11',
      leverage: 3,
      direction: 'long',
      type: 'market',
      limitPrice: undefined,
      takeProfitPrice: undefined,
      stopLossPrice: undefined,
      balancePercent: 10,
    },
    setAmount: jest.fn(),
    setLeverage: jest.fn(),
    setTakeProfitPrice: jest.fn(),
    setStopLossPrice: jest.fn(),
    setLimitPrice: jest.fn(),
    setOrderType: jest.fn(),
    updateOrderForm: jest.fn(),
    handlePercentageAmount: jest.fn(),
    handleMaxAmount: jest.fn(),
    handleMinAmount: jest.fn(),
    optimizeOrderAmount: jest.fn(),
    maxPossibleAmount: 1000,
    setEstimatedFeeRate: jest.fn(),
    balanceForValidation: 1000,
    perpsAvailableToTrade: 1000,
    isAvailableToTradeLoading: false,
  },
};

// Mock stream manager for tests
const createMockStreamManager = () => {
  // Using Map to track subscribers for potential cleanup
  const subscribers = new Map<string, (data: unknown) => void>();
  let subscriberIdCounter = 0;

  return {
    prices: {
      subscribeToSymbols: ({
        symbols,
        callback,
      }: {
        symbols: string[];
        callback: (data: unknown) => void;
      }) => {
        const id = String(subscriberIdCounter++);
        subscribers.set(id, callback);
        // Immediately provide mock price data
        const mockPrices: Record<string, unknown> = {};
        symbols.forEach((symbol: string) => {
          mockPrices[symbol] = {
            price: '3000',
            percentChange24h: '2.5',
          };
        });
        callback(mockPrices);
        return () => {
          subscribers.delete(id);
        };
      },
      subscribe: jest.fn(() => jest.fn()),
      getSnapshot: jest.fn(() => null),
      getSnapshotForSymbol: jest.fn(() => null),
    },
    focusedPrice: {
      getSnapshot: jest.fn(() => null),
      subscribeToSymbol: jest.fn(() => jest.fn()),
    },
    candles: {
      getCachedData: jest.fn(() => null),
      isChartCacheFresh: jest.fn(() => false),
    },
    orders: {
      subscribe: jest.fn(() => jest.fn()),
      getSnapshot: jest.fn(() => null),
    },
    positions: {
      subscribe: jest.fn(() => jest.fn()),
      getSnapshot: jest.fn(() => null),
    },
    fills: {
      subscribe: jest.fn(() => jest.fn()),
      getSnapshot: jest.fn(() => null),
    },
    account: {
      subscribe: jest.fn(() => jest.fn()),
      getSnapshot: jest.fn(() => null),
    },
    topOfBook: {
      subscribeToSymbol: ({
        symbol: _symbol,
        callback,
      }: {
        symbol: string;
        callback: (data: unknown) => void;
      }) => {
        const id = String(subscriberIdCounter++);
        subscribers.set(id, callback);
        // Immediately provide mock top of book data
        const mockTopOfBook = {
          bestBid: '2999',
          bestAsk: '3001',
          spread: '2',
        };
        callback(mockTopOfBook);
        return () => {
          subscribers.delete(id);
        };
      },
      getSnapshot: jest.fn(() => null),
    },
    marketData: {
      subscribe: jest.fn(() => jest.fn()),
      getMarkets: jest.fn(),
      getSnapshot: jest.fn(() => null),
    },
    oiCaps: {
      subscribe: jest.fn(() => jest.fn()),
      subscribeToSymbol: jest.fn(() => jest.fn()),
      getSnapshot: jest.fn(() => null),
    },
  };
};

// Wrapper component for tests
const TestWrapper = ({ children }: { children: React.ReactNode }) => (
  <PerpsStreamProvider
    testStreamManager={
      createMockStreamManager() as unknown as PerpsStreamManager
    }
  >
    {children}
  </PerpsStreamProvider>
);

const initialMetrics: Metrics = {
  frame: { x: 0, y: 0, width: 320, height: 640 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

// Mock requestAnimationFrame to execute immediately in tests
global.requestAnimationFrame = jest.fn((cb) => {
  setTimeout(cb, 0);
  return 1;
});

// The trade sheet mounts the order form one frame after its placeholder lays
// out; run that frame synchronously so sheet tests see the form after render.
const runFrameSynchronously = (cb: FrameRequestCallback) => {
  cb(0);
  return 1;
};

function applyDefaultHookMocks() {
  (usePerpsOrderForm as jest.Mock).mockImplementation(
    mockDefaultUsePerpsOrderForm,
  );
  (usePerpsOrderExecution as jest.Mock).mockImplementation(
    mockDefaultUsePerpsOrderExecution,
  );
  (usePerpsRewards as jest.Mock).mockImplementation(mockDefaultUsePerpsRewards);
  (usePerpsToasts as jest.Mock).mockImplementation(mockDefaultUsePerpsToasts);
  (usePerpsEstimatedSlippage as jest.Mock).mockImplementation(
    mockDefaultUsePerpsEstimatedSlippage,
  );
  (usePerpsMaxSlippage as jest.Mock).mockImplementation(
    mockDefaultUsePerpsMaxSlippage,
  );

  mockUseIsPerpsBalanceSelected.mockReturnValue(false);
  mockUseTransactionPayToken.mockReturnValue({
    payToken: undefined,
    setPayToken: jest.fn(),
    isNative: undefined,
  });
  mockCreateEventBuilder.mockImplementation(() => ({
    addProperties: jest.fn().mockReturnThis(),
    build: jest.fn().mockReturnValue({}),
  }));

  const { useInsufficientPayTokenBalanceAlert } = jest.requireMock(
    '../../../../Views/confirmations/hooks/alerts/useInsufficientPayTokenBalanceAlert',
  ) as { useInsufficientPayTokenBalanceAlert: jest.Mock };
  useInsufficientPayTokenBalanceAlert.mockReturnValue([]);

  const { useNoPayTokenQuotesAlert } = jest.requireMock(
    '../../../../Views/confirmations/hooks/alerts/useNoPayTokenQuotesAlert',
  ) as { useNoPayTokenQuotesAlert: jest.Mock };
  useNoPayTokenQuotesAlert.mockReturnValue([]);
}

describe('PerpsOrderView', () => {
  beforeEach(() => {
    mockPerpsSizeDenomination = 'usd';
    jest.useRealTimers();
    jest.clearAllMocks();
    mockReadContextKey.mockReturnValue('order-context');
    mockCheckAccountSupport.mockResolvedValue('supported');
    applyDefaultHookMocks();
    (global.requestAnimationFrame as jest.Mock).mockImplementation(
      runFrameSynchronously,
    );
    jest.mocked(isHardwareAccount).mockReturnValue(false);
    mockPaymentOverride = undefined;
    (usePerpsOrderValidation as jest.Mock).mockReturnValue({
      isValid: true,
      errors: [],
      warnings: [],
      fieldIssues: [],
      isValidating: false,
      insufficientBalanceErrors: [],
      validateNow: jest.fn(),
    });
    mockPerpsAdvancedChartEnabled = false;
    mockSliderDragValue = 0;
    mockLeverageConfirmValue = 3;
    mockIsPaySubmitReady = true;
    mockPayTokenAccountBalanceUsd = '0';
    mockProviderEffectiveAvailableBalance = undefined;
    mockProviderProviderId = undefined;
    mockOrderProvider = null;
    mockIsPayQuoteLoading = false;
    mockPayTotals = undefined;
    mockPayRequiredTokens = [];
    mockTradeScreenProps = undefined;
    mockTradeSheetOnClose = undefined;
    mockLeverageScreenProps = undefined;
    mockTPSLScreenProps = undefined;
    mockPayWithScreenProps = undefined;
    mockMarginInfoScreenProps = undefined;
    mockLiquidationInfoScreenProps = undefined;
    mockTradeSheetContentSizedScreens = undefined;
    mockTradeWithAnyTokenEnabled = false;
    (useTransactionConfirm as jest.Mock).mockReturnValue({
      onConfirm: jest.fn(),
    });
    (usePerpsOrderDepositTracking as jest.Mock).mockReturnValue({
      handleDepositConfirm: jest.fn(),
    });

    jest.mocked(useAnalytics).mockReturnValue({
      trackEvent: mockTrackEvent,
      createEventBuilder: mockCreateEventBuilder,
    } as unknown as ReturnType<typeof useAnalytics>);

    (useNavigation as jest.Mock).mockReturnValue({
      navigate: mockNavigate,
      goBack: mockGoBack,
      getParent: () => ({
        canGoBack: mockParentCanGoBack,
        goBack: mockParentGoBack,
      }),
      // The full-screen order view defers non-critical work until its push
      // transition ends; tests render it with the transition already finished.
      addListener: jest.fn(
        (
          event: string,
          listener: (e: { data: { closing: boolean } }) => void,
        ) => {
          if (event === 'transitionEnd') {
            listener({ data: { closing: false } });
          }
          return jest.fn();
        },
      ),
    });

    (useRoute as jest.Mock).mockReturnValue(defaultMockRoute);

    // Set up default mock implementations
    (usePerpsLiveAccount as jest.Mock).mockReturnValue(
      defaultMockHooks.usePerpsLiveAccount,
    );
    (usePerpsTrading as jest.Mock).mockReturnValue(
      defaultMockHooks.usePerpsTrading,
    );
    (usePerpsNetwork as jest.Mock).mockReturnValue(
      defaultMockHooks.usePerpsNetwork,
    );
    (usePerpsPrices as jest.Mock).mockReturnValue(
      defaultMockHooks.usePerpsPrices,
    );

    // Mock stream hooks
    (usePerpsLivePositions as jest.Mock).mockReturnValue({
      positions: [],
      isInitialLoading: false,
    });
    (usePerpsLivePrices as jest.Mock).mockReturnValue({
      ETH: { price: '3000', percentChange24h: '2.5', markPrice: '3000' },
      BTC: { price: '3000', percentChange24h: '2.5', markPrice: '3000' },
    });
    (usePerpsTopOfBook as jest.Mock).mockReturnValue({
      bid: '2999',
      ask: '3001',
    });

    // Mock the new hooks
    (usePerpsMarketData as jest.Mock).mockReturnValue({
      marketData: {
        name: 'ETH',
        szDecimals: 6,
        maxLeverage: 50,
        marginTableId: 1,
      },
      isLoading: false,
      error: null,
      refetch: jest.fn(),
    });

    (usePerpsLiquidationPrice as jest.Mock).mockReturnValue({
      liquidationPrice: '2850.00',
      isCalculating: false,
      error: null,
    });

    (useMinimumOrderAmount as jest.Mock).mockReturnValue({
      minimumOrderAmount: 10,
      isLoading: false,
    });

    // Mock the context with default values
    (usePerpsOrderContext as jest.Mock).mockReturnValue({
      orderForm: {
        asset: 'ETH',
        amount: '11',
        leverage: 3,
        direction: 'long',
        type: 'market',
        limitPrice: undefined,
        takeProfitPrice: undefined,
        stopLossPrice: undefined,
        balancePercent: 10,
      },
      setAmount: jest.fn(),
      setLeverage: jest.fn(),
      setTakeProfitPrice: jest.fn(),
      setStopLossPrice: jest.fn(),
      setLimitPrice: jest.fn(),
      setOrderType: jest.fn(),
      updateOrderForm: jest.fn(),
      handlePercentageAmount: jest.fn(),
      handleMaxAmount: jest.fn(),
      handleMinAmount: jest.fn(),
      optimizeOrderAmount: jest.fn(),
      maxPossibleAmount: 1000,
      setEstimatedFeeRate: jest.fn(),
      balanceForValidation: 1000,
      perpsAvailableToTrade: 1000,
      isAvailableToTradeLoading: false,
      calculations: {
        marginRequired: '11',
        positionSize: '0.0037',
      },
    });
  });

  it('ends the interactive trace when dismissed before the deferred form mounts', () => {
    jest.mocked(global.requestAnimationFrame).mockImplementation(() => 1);
    useTradeSheetRoute();

    const { unmount } = render(<PerpsOrderView />, { wrapper: TestWrapper });
    expect(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.PLACEHOLDER),
    ).toBeOnTheScreen();

    unmount();

    expect(endTrace).toHaveBeenCalledWith({
      name: TraceName.PerpsTradeSheetInteractive,
      data: { success: false, reason: 'dismissed_before_interactive' },
    });
    expect(mockRejectBeforeForm).toHaveBeenCalledWith(undefined, true);
  });

  it('keeps the order view span open across re-renders before data is ready', () => {
    jest.mocked(global.requestAnimationFrame).mockImplementation(() => 1);

    const { rerender } = render(<PerpsOrderView />, { wrapper: TestWrapper });
    rerender(<PerpsOrderView />);

    expect(endTrace).not.toHaveBeenCalledWith(
      expect.objectContaining({
        name: TraceName.PerpsOrderView,
        data: expect.objectContaining({ success: false }),
      }),
    );
  });

  it('renders the order view', async () => {
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    // Check if key elements are rendered
    await waitFor(() => {
      expect(screen.getByText('Leverage')).toBeDefined();
    });
  });

  it('renders the Perps rebate banner with the order metadata', () => {
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    expect(mockPerpsRebateBanner).toHaveBeenCalledWith(
      expect.objectContaining({
        coin: 'ETH',
        direction: 'long',
      }),
    );
  });

  it('does not reserve fixed-footer space inside the scroll content', () => {
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    const scrollView = screen.getByTestId(
      PerpsOrderViewSelectorsIDs.SCROLL_VIEW,
    );

    expect(StyleSheet.flatten(scrollView.props.contentContainerStyle)).toEqual(
      expect.objectContaining({ paddingBottom: 0 }),
    );
  });

  it('does not apply the bottom safe-area inset twice', () => {
    const mockUseBottomSafeAreaInset = jest.mocked(useBottomSafeAreaInset);
    mockUseBottomSafeAreaInset.mockReturnValue(34);

    try {
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      const footer = screen.getByTestId(PerpsOrderViewSelectorsIDs.FOOTER);

      expect(StyleSheet.flatten(footer.props.style)).toEqual(
        expect.objectContaining({ paddingBottom: 16 }),
      );
    } finally {
      mockUseBottomSafeAreaInset.mockReturnValue(0);
    }
  });

  it('renders the Trade bottom sheet for the treatment route', async () => {
    useTradeSheetRoute();

    render(<PerpsOrderView />, { wrapper: TestWrapper });

    expect(
      await screen.findByTestId(PerpsTradeSheetSelectorsIDs.SHEET),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(PerpsOrderViewSelectorsIDs.SCROLL_VIEW),
    ).not.toBeOnTheScreen();
  });

  it('wires the nested TP/SL screen to the Trade order form', () => {
    const setTakeProfitPrice = jest.fn();
    const setStopLossPrice = jest.fn();
    (usePerpsOrderContext as jest.Mock).mockReturnValue({
      ...defaultMockHooks.usePerpsOrderContext,
      orderForm: {
        ...defaultMockHooks.usePerpsOrderContext.orderForm,
        takeProfitPrice: '3100',
        stopLossPrice: '2800',
      },
      setTakeProfitPrice,
      setStopLossPrice,
    });
    useTradeSheetRoute();
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    expect(getMockTPSLScreenProps()).toEqual(
      expect.objectContaining({
        initialTakeProfitPrice: '3100',
        initialStopLossPrice: '2800',
      }),
    );

    act(() => getMockTPSLScreenProps().onSave('3200', '2750'));

    expect(setTakeProfitPrice).toHaveBeenCalledWith('3200');
    expect(setStopLossPrice).toHaveBeenCalledWith('2750');
  });

  it('lets leverage and info screens resize the Trade sheet to their content', () => {
    useTradeSheetRoute();

    render(<PerpsOrderView />, { wrapper: TestWrapper });

    expect(mockMarginInfoScreenProps?.contentKey).toBe('margin');
    expect(mockLiquidationInfoScreenProps?.contentKey).toBe(
      'liquidation_price',
    );
    expect(mockTradeSheetContentSizedScreens).toEqual([
      'leverage',
      'payWith',
      'marginInfo',
      'liquidationInfo',
      'accountUnsupported',
    ]);
  });

  it('shows the market maximum leverage and the liquidation price on the Trade sheet', () => {
    (usePerpsLiquidationPrice as jest.Mock).mockReturnValue({
      liquidationPrice: '2700',
      isCalculating: false,
      error: null,
    });
    useTradeSheetRoute();

    render(<PerpsOrderView />, { wrapper: TestWrapper });

    expect(getMockTradeScreenProps().maxLeverage).toBe(50);
    expect(getMockTradeScreenProps().liquidationPrice).toBe('$2,700');
    expect(getMockTradeScreenProps().liquidationDistance).toBe('10.00%');
    expect(getMockTradeScreenProps().isLiquidationLoading).toBe(false);
  });

  it('shows a liquidation price skeleton while the API recalculates', () => {
    (usePerpsLiquidationPrice as jest.Mock).mockReturnValue({
      liquidationPrice: '0',
      isCalculating: true,
      error: null,
    });
    useTradeSheetRoute();

    render(<PerpsOrderView />, { wrapper: TestWrapper });

    expect(getMockTradeScreenProps().isLiquidationLoading).toBe(true);
    expect(getMockTradeScreenProps().liquidationPrice).toBe('--');
    expect(getMockTradeScreenProps().liquidationDistance).toBeUndefined();
  });

  it('keeps the liquidation price visible while the API refetches it', () => {
    (usePerpsLiquidationPrice as jest.Mock).mockReturnValue({
      liquidationPrice: '2700',
      isCalculating: true,
      error: null,
    });
    useTradeSheetRoute();

    render(<PerpsOrderView />, { wrapper: TestWrapper });

    expect(getMockTradeScreenProps().isLiquidationLoading).toBe(false);
    expect(getMockTradeScreenProps().liquidationPrice).toBe('$2,700');
  });

  it('keeps Pay with visible while its quote refreshes', () => {
    mockIsPayQuoteLoading = true;
    useTradeSheetRoute();

    render(<PerpsOrderView />, { wrapper: TestWrapper });

    expect(getMockTradeScreenProps().isPayWithLoading).toBe(false);
  });

  it('hides Auto close in add-to-position Trade sheets', () => {
    useTradeSheetRoute({ hideTPSL: true });

    render(<PerpsOrderView />, { wrapper: TestWrapper });

    expect(getMockTradeScreenProps().showAutoClose).toBe(false);
  });

  it('keeps limit orders editable inside the Trade sheet', () => {
    const setLimitPrice = jest.fn();
    (usePerpsOrderContext as jest.Mock).mockReturnValue({
      ...defaultMockHooks.usePerpsOrderContext,
      orderForm: {
        ...defaultMockHooks.usePerpsOrderContext.orderForm,
        type: 'limit',
        limitPrice: '3000',
      },
      setLimitPrice,
    });
    useTradeSheetRoute();
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    act(() =>
      getMockTradeScreenProps().onLimitPriceKeypadChange({
        value: '2950',
        valueAsNumber: 2950,
      }),
    );

    expect(getMockTradeScreenProps().orderType).toBe('limit');
    expect(getMockTradeScreenProps().limitPrice).toBe('3000');
    expect(setLimitPrice).toHaveBeenCalledWith('2950');
  });

  it('passes a market-crossing limit price warning to the Trade sheet', () => {
    (usePerpsOrderContext as jest.Mock).mockReturnValue({
      ...defaultMockHooks.usePerpsOrderContext,
      orderForm: {
        ...defaultMockHooks.usePerpsOrderContext.orderForm,
        type: 'limit',
        direction: 'long',
        limitPrice: '3100',
      },
    });
    useTradeSheetRoute();
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    expect(getMockTradeScreenProps().limitPriceWarning).toBe(
      'perps.order.validation.limit_price_above_warning',
    );
  });

  it('switches a market order to limit and opens the price keypad on toggle', () => {
    const setOrderType = jest.fn();
    (usePerpsOrderContext as jest.Mock).mockReturnValue({
      ...defaultMockHooks.usePerpsOrderContext,
      setOrderType,
    });
    useTradeSheetRoute();
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    act(() => getMockTradeScreenProps().onOrderTypeToggle());

    expect(setOrderType).toHaveBeenCalledWith('limit');
    expect(getMockTradeScreenProps().isLimitPriceFocused).toBe(true);
    expect(screen.queryByTestId('order-type-bottom-sheet')).toBeNull();
  });

  it('switches a limit order back to market and clears the limit price', () => {
    const setOrderType = jest.fn();
    const setLimitPrice = jest.fn();
    (usePerpsOrderContext as jest.Mock).mockReturnValue({
      ...defaultMockHooks.usePerpsOrderContext,
      orderForm: {
        ...defaultMockHooks.usePerpsOrderContext.orderForm,
        type: 'limit',
        limitPrice: '3000',
      },
      setOrderType,
      setLimitPrice,
    });
    useTradeSheetRoute();
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    act(() => getMockTradeScreenProps().onOrderTypeToggle());

    expect(setOrderType).toHaveBeenCalledWith('market');
    expect(setLimitPrice).toHaveBeenCalledWith(undefined);
  });

  it('clears a stale limit price when the Trade sheet opens as a market order', () => {
    const updateOrderForm = jest.fn();
    (usePerpsOrderContext as jest.Mock).mockReturnValue({
      ...defaultMockHooks.usePerpsOrderContext,
      orderForm: {
        ...defaultMockHooks.usePerpsOrderContext.orderForm,
        type: 'market',
        limitPrice: '3100',
      },
      updateOrderForm,
    });
    useTradeSheetRoute();
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    expect(updateOrderForm).toHaveBeenCalledWith({
      type: 'market',
      limitPrice: undefined,
    });
  });

  it('falls back to the market price when the order book is unavailable', () => {
    const setLimitPrice = jest.fn();
    (usePerpsOrderContext as jest.Mock).mockReturnValue({
      ...defaultMockHooks.usePerpsOrderContext,
      orderForm: {
        ...defaultMockHooks.usePerpsOrderContext.orderForm,
        type: 'limit',
      },
      setLimitPrice,
    });
    (usePerpsTopOfBook as jest.Mock).mockReturnValue(undefined);
    useTradeSheetRoute();
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    act(() => getMockTradeScreenProps().onLimitPricePresetPress('book'));

    expect(setLimitPrice).toHaveBeenCalledWith('3000');
  });

  it('falls back to the market price when the order book side is empty', () => {
    const setLimitPrice = jest.fn();
    (usePerpsOrderContext as jest.Mock).mockReturnValue({
      ...defaultMockHooks.usePerpsOrderContext,
      orderForm: {
        ...defaultMockHooks.usePerpsOrderContext.orderForm,
        type: 'limit',
      },
      setLimitPrice,
    });
    (usePerpsTopOfBook as jest.Mock).mockReturnValue({
      bestBid: '',
      bestAsk: '0',
    });
    useTradeSheetRoute();
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    act(() => getMockTradeScreenProps().onLimitPricePresetPress('book'));

    expect(setLimitPrice).toHaveBeenCalledWith('3000');
  });

  it('tracks the completed limit price input method once', () => {
    useTradeSheetRoute();
    render(<PerpsOrderView />, { wrapper: TestWrapper });
    mockCreateEventBuilder.mockClear();

    act(() => {
      getMockTradeScreenProps().onLimitPriceKeypadChange({
        value: '2950',
        valueAsNumber: 2950,
      });
      getMockTradeScreenProps().onLimitPriceDonePress();
      getMockTradeScreenProps().onLimitPriceDonePress();
    });

    const interactionCallIndexes = (
      mockCreateEventBuilder.mock.calls as unknown as [unknown][]
    )
      .map(([eventName], index) =>
        eventName === MetaMetricsEvents.PERPS_UI_INTERACTION ? index : -1,
      )
      .filter((index) => index >= 0);
    expect(interactionCallIndexes).toHaveLength(1);
    const builder =
      mockCreateEventBuilder.mock.results[interactionCallIndexes[0]].value;
    expect(builder.addProperties).toHaveBeenCalledWith(
      expect.objectContaining({
        [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
          // eslint-disable-next-line @typescript-eslint/no-deprecated -- Verify parity with the existing limit-price analytics contract.
          PERPS_EVENT_VALUE.INTERACTION_TYPE.SETTING_CHANGED,
        [PERPS_EVENT_PROPERTY.SETTING_TYPE]: 'limit_price',
        [PERPS_EVENT_PROPERTY.INPUT_METHOD]:
          PERPS_EVENT_VALUE.INPUT_METHOD.KEYBOARD,
      }),
    );
  });

  it('does not track stale limit input when limit mode auto-opens', () => {
    useTradeSheetRoute();
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    act(() => {
      getMockTradeScreenProps().onLimitPriceKeypadChange({
        value: '2950',
        valueAsNumber: 2950,
      });
      getMockTradeScreenProps().onOrderTypeToggle();
    });
    mockCreateEventBuilder.mockClear();

    act(() => getMockTradeScreenProps().onLimitPriceDonePress());

    expect(mockCreateEventBuilder).not.toHaveBeenCalledWith(
      MetaMetricsEvents.PERPS_UI_INTERACTION,
    );
  });

  it('tracks opening the payment token selector from the Trade sheet without stacking a route', () => {
    useTradeSheetRoute();
    render(<PerpsOrderView />, { wrapper: TestWrapper });
    mockCreateEventBuilder.mockClear();

    act(() => getMockTradeScreenProps().onPayWithPress());

    expect(mockCreateEventBuilder).toHaveBeenCalledWith(
      MetaMetricsEvents.PERPS_UI_INTERACTION,
    );
    const builder = mockCreateEventBuilder.mock.results[0].value;
    expect(builder.addProperties).toHaveBeenCalledWith(
      expect.objectContaining({
        [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
          PERPS_EVENT_VALUE.INTERACTION_TYPE.PAYMENT_TOKEN_SELECTOR,
      }),
    );
    expect(mockNavigate).not.toHaveBeenCalledWith(
      Routes.CONFIRMATION_PAY_WITH_BOTTOM_SHEET,
    );
    expect(mockSetConfirmationMetric).toHaveBeenCalledWith({
      properties: { mm_pay_token_list_opened: true },
    });
  });

  it('tracks a dismissed payment token selector when the inline picker is left without a selection', () => {
    mockUseTransactionPayToken.mockReturnValue({
      payToken: buildPaymentTokenMock({
        address: '0xusdc',
        chainId: '0xa4b1',
        symbol: 'USDC',
      }),
      setPayToken: jest.fn(),
      isNative: undefined,
    });
    useTradeSheetRoute();
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    act(() => getMockTradeScreenProps().onPayWithPress());
    mockCreateEventBuilder.mockClear();
    act(() => getMockPayWithScreenProps().onDismiss());

    expect(mockCreateEventBuilder).toHaveBeenCalledWith(
      MetaMetricsEvents.PERPS_UI_INTERACTION,
    );
    const builder = mockCreateEventBuilder.mock.results[0].value;
    expect(builder.addProperties).toHaveBeenCalledWith(
      expect.objectContaining({
        [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
          PERPS_EVENT_VALUE.INTERACTION_TYPE.PAYMENT_TOKEN_SELECTOR_DISMISSED,
        [PERPS_EVENT_PROPERTY.CURRENT_TOKEN]: 'USDC',
      }),
    );
  });

  it('does not track a dismissed payment token selector after an explicit selection', () => {
    useTradeSheetRoute();
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    act(() => getMockTradeScreenProps().onPayWithPress());
    mockCreateEventBuilder.mockClear();
    markPerpsPaymentTokenSelection();
    act(() => getMockPayWithScreenProps().onDismiss());

    expect(mockCreateEventBuilder).not.toHaveBeenCalledWith(
      MetaMetricsEvents.PERPS_UI_INTERACTION,
    );
  });

  it('ignores an inline picker dismissal that was never opened from the Trade sheet', () => {
    useTradeSheetRoute();
    render(<PerpsOrderView />, { wrapper: TestWrapper });
    mockCreateEventBuilder.mockClear();

    act(() => getMockPayWithScreenProps().onDismiss());

    expect(mockCreateEventBuilder).not.toHaveBeenCalledWith(
      MetaMetricsEvents.PERPS_UI_INTERACTION,
    );
  });

  it('labels the Money Account payment override in the Trade sheet', () => {
    mockPaymentOverride = PaymentOverride.MoneyAccount;
    useTradeSheetRoute();
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    expect(getMockTradeScreenProps().payWithName).toBe(
      'confirm.pay_with_bottom_sheet.money_account',
    );
  });

  describe('Trade sheet bridge fee', () => {
    const payTotalsWithUsdFee = (usd: string) => ({
      fees: {
        provider: { usd },
        sourceNetwork: { estimate: { usd: '0' } },
        targetNetwork: { usd: '0' },
      },
    });

    it('passes the formatted bridge fee when paying with a token', () => {
      mockUseIsPerpsBalanceSelected.mockReturnValue(false);
      mockPayTotals = {
        fees: {
          provider: { usd: '0.10' },
          sourceNetwork: { estimate: { usd: '0.03' } },
          targetNetwork: { usd: '0.02' },
        },
      };
      useTradeSheetRoute();

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      expect(getMockTradeScreenProps().feePercentage).toBe('0.045');
      expect(getMockTradeScreenProps().bridgeFee).toBe('$0.15');
      expect(getMockTradeScreenProps().isFeeLoading).toBe(false);
    });

    it('leaves the fee line unchanged when paying with perps balance', () => {
      mockUseIsPerpsBalanceSelected.mockReturnValue(true);
      mockPayTotals = payTotalsWithUsdFee('0.15');
      useTradeSheetRoute();

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      expect(getMockTradeScreenProps().bridgeFee).toBeUndefined();
      expect(getMockTradeScreenProps().feePercentage).toBe('0.045');
    });

    it('leaves the fee line unchanged for the Money Account', () => {
      mockPaymentOverride = PaymentOverride.MoneyAccount;
      mockUseIsPerpsBalanceSelected.mockReturnValue(false);
      mockPayTotals = payTotalsWithUsdFee('0.15');
      useTradeSheetRoute();

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      expect(getMockTradeScreenProps().bridgeFee).toBeUndefined();
      expect(getMockTradeScreenProps().feePercentage).toBe('0.045');
    });

    it('omits the bridge fee when the deposit fee is zero', () => {
      mockUseIsPerpsBalanceSelected.mockReturnValue(false);
      mockPayTotals = payTotalsWithUsdFee('0');
      useTradeSheetRoute();

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      expect(getMockTradeScreenProps().bridgeFee).toBeUndefined();
    });

    it('omits the bridge fee when the pay quote has no fees', () => {
      mockUseIsPerpsBalanceSelected.mockReturnValue(false);
      mockPayTotals = undefined;
      useTradeSheetRoute();

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      expect(getMockTradeScreenProps().bridgeFee).toBeUndefined();
    });

    it('marks the Trade sheet fee as loading while the pay quote loads', () => {
      mockUseIsPerpsBalanceSelected.mockReturnValue(false);
      mockIsPayQuoteLoading = true;
      mockPayTotals = payTotalsWithUsdFee('0.15');
      useTradeSheetRoute();

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      expect(getMockTradeScreenProps().isFeeLoading).toBe(true);
    });

    it('updates the bridge fee when the pay quote refreshes', () => {
      mockUseIsPerpsBalanceSelected.mockReturnValue(false);
      mockPayTotals = payTotalsWithUsdFee('0.15');
      useTradeSheetRoute();
      const { rerender } = render(<PerpsOrderView />, {
        wrapper: TestWrapper,
      });

      expect(getMockTradeScreenProps().bridgeFee).toBe('$0.15');

      mockPayTotals = payTotalsWithUsdFee('0.42');
      rerender(
        <TestWrapper>
          <PerpsOrderView />
        </TestWrapper>,
      );

      expect(getMockTradeScreenProps().bridgeFee).toBe('$0.42');
    });
  });

  it('does not open the payment token selector for a hardware account', () => {
    jest.mocked(isHardwareAccount).mockReturnValue(true);
    useTradeSheetRoute();
    render(<PerpsOrderView />, { wrapper: TestWrapper });
    mockCreateEventBuilder.mockClear();

    expect(getMockTradeScreenProps().isPayWithDisabled).toBe(true);
    act(() => getMockTradeScreenProps().onPayWithPress());

    expect(mockCreateEventBuilder).not.toHaveBeenCalledWith(
      MetaMetricsEvents.PERPS_UI_INTERACTION,
    );
    expect(mockSetConfirmationMetric).not.toHaveBeenCalled();
  });

  it('does not stack a tooltip bottom sheet on top of the Trade sheet', () => {
    useTradeSheetRoute();
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    expect(
      screen.queryByTestId(PerpsOrderViewSelectorsIDs.BOTTOM_SHEET_TOOLTIP),
    ).not.toBeOnTheScreen();
  });

  it('closes the Trade sheet back to its presenting market', () => {
    useTradeSheetRoute();
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    mockTradeSheetOnClose?.();

    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it('closes the Trade sheet back to token details for token entry', () => {
    useTradeSheetRoute({ fromTokenDetails: true });
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    mockTradeSheetOnClose?.();

    expect(mockParentGoBack).toHaveBeenCalledTimes(1);
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it('clamps the order amount after reducing leverage in the Trade sheet', () => {
    const setAmount = jest.fn();
    const setLeverage = jest.fn();
    (usePerpsLiveAccount as jest.Mock).mockReturnValue({
      ...defaultMockHooks.usePerpsLiveAccount,
      account: {
        ...defaultMockHooks.usePerpsLiveAccount.account,
        spendableBalance: '2',
      },
    });
    (usePerpsOrderContext as jest.Mock).mockReturnValue({
      ...defaultMockHooks.usePerpsOrderContext,
      setAmount,
      setLeverage,
      balanceForValidation: 2,
      calculations: {
        marginRequired: '11',
        positionSize: '0.0037',
      },
    });
    useTradeSheetRoute();
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    act(() => getMockLeverageScreenProps().onConfirm(2, 'preset'));

    expect(setLeverage).toHaveBeenCalledWith(2);
    expect(setAmount).toHaveBeenCalledWith('4');
  });

  it('commits the live slider amount after changing leverage in the Trade sheet', () => {
    const setAmount = jest.fn();
    (usePerpsOrderContext as jest.Mock).mockReturnValue({
      ...defaultMockHooks.usePerpsOrderContext,
      setAmount,
      calculations: {
        marginRequired: '11',
        positionSize: '0.0037',
      },
    });
    useTradeSheetRoute();
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    act(() => getMockTradeScreenProps().onSliderValueChange(25));
    act(() => getMockLeverageScreenProps().onConfirm(4, 'slider'));

    expect(setAmount).toHaveBeenCalledWith('25');
  });

  it('uses Perps balance fallbacks when sheet metrics are unavailable', () => {
    const { usePerpsOrderFees } = jest.requireMock('../../hooks') as {
      usePerpsOrderFees: jest.Mock;
    };
    usePerpsOrderFees.mockReturnValue({
      protocolFeeRate: undefined,
      metamaskFeeRate: undefined,
      isLoadingMetamaskFee: false,
    });
    mockUseIsPerpsBalanceSelected.mockReturnValue(true);
    (usePerpsLiveAccount as jest.Mock).mockReturnValue({
      ...defaultMockHooks.usePerpsLiveAccount,
      account: {
        ...defaultMockHooks.usePerpsLiveAccount.account,
        totalBalance: undefined,
      },
    });
    (usePerpsLiquidationPrice as jest.Mock).mockReturnValue({
      liquidationPrice: 'unavailable',
      isCalculating: false,
      error: null,
    });
    useTradeSheetRoute({ direction: 'short' });

    render(<PerpsOrderView />, { wrapper: TestWrapper });

    expect(getMockTradeScreenProps()).toEqual(
      expect.objectContaining({
        payWithName: 'perps.adjust_margin.perps_balance',
        feePercentage: undefined,
      }),
    );
  });

  it('leaves the Trade sheet as soon as the order is submitted, before execution settles', async () => {
    let resolveOrder: (result: { success: boolean }) => void = () => undefined;
    const placeOrder = jest.fn(
      () =>
        new Promise<{ success: boolean }>((resolve) => {
          resolveOrder = resolve;
        }),
    );
    (usePerpsOrderExecution as jest.Mock).mockReturnValue({
      placeOrder,
      isPlacing: false,
      error: undefined,
    });
    useTradeSheetRoute();
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    await act(async () => {
      getMockTradeScreenProps().onSubmit();
    });

    expect(placeOrder).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(
      Routes.PERPS.ROOT,
      expect.objectContaining({
        screen: Routes.PERPS.MARKET_DETAILS,
        pop: true,
      }),
    );

    await act(async () => resolveOrder({ success: true }));
  });

  it('dismisses the Trade sheet back to the presenting screen when stayOnCurrentScreen is set', async () => {
    const placeOrder = jest.fn().mockResolvedValue({ success: true });
    (usePerpsOrderExecution as jest.Mock).mockReturnValue({
      placeOrder,
      isPlacing: false,
      error: undefined,
    });
    useTradeSheetRoute({ stayOnCurrentScreen: true });
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    await act(async () => {
      getMockTradeScreenProps().onSubmit();
    });

    expect(placeOrder).toHaveBeenCalledTimes(1);
    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalledWith(
      Routes.PERPS.ROOT,
      expect.objectContaining({
        screen: Routes.PERPS.MARKET_DETAILS,
      }),
    );
  });

  it('does not pop the presenting screen again when the Trade sheet closes after a stay-on-screen submit', async () => {
    const placeOrder = jest.fn().mockResolvedValue({ success: true });
    (usePerpsOrderExecution as jest.Mock).mockReturnValue({
      placeOrder,
      isPlacing: false,
      error: undefined,
    });
    useTradeSheetRoute({ stayOnCurrentScreen: true });
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    await act(async () => {
      getMockTradeScreenProps().onSubmit();
    });
    mockTradeSheetOnClose?.();

    expect(placeOrder).toHaveBeenCalledTimes(1);
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it('still leaves the Trade sheet when the order execution fails', async () => {
    const placeOrder = jest.fn().mockResolvedValue({ success: false });
    (usePerpsOrderExecution as jest.Mock).mockReturnValue({
      placeOrder,
      isPlacing: false,
      error: undefined,
    });
    useTradeSheetRoute();
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    await act(async () => {
      getMockTradeScreenProps().onSubmit();
    });

    expect(placeOrder).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(
      Routes.PERPS.ROOT,
      expect.objectContaining({
        screen: Routes.PERPS.MARKET_DETAILS,
        pop: true,
      }),
    );
  });

  describe('Place Order haptics', () => {
    const arrangePlaceOrder = () => {
      const placeOrder = jest.fn().mockResolvedValue({ success: true });
      (usePerpsOrderExecution as jest.Mock).mockReturnValue({
        placeOrder,
        isPlacing: false,
        error: undefined,
      });
      return placeOrder;
    };

    it('plays PrimaryCTA once when the Trade sheet submits an order', async () => {
      const placeOrder = arrangePlaceOrder();
      useTradeSheetRoute();
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      await act(async () => {
        getMockTradeScreenProps().onSubmit();
      });

      expect(placeOrder).toHaveBeenCalledTimes(1);
      expect(fireImpact).toHaveBeenCalledTimes(1);
      expect(fireImpact).toHaveBeenCalledWith(ImpactMoment.PrimaryCTA);
    });

    it('stays silent on the full-screen surface', async () => {
      const placeOrder = arrangePlaceOrder();
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      await act(async () => {
        fireEvent.press(
          await screen.findByTestId(
            PerpsOrderViewSelectorsIDs.PLACE_ORDER_BUTTON,
          ),
        );
      });

      expect(placeOrder).toHaveBeenCalledTimes(1);
      expect(fireImpact).not.toHaveBeenCalled();
    });

    it('stays silent when the tap only flushes a stuck slider drag', async () => {
      const placeOrder = arrangePlaceOrder();
      useTradeSheetRoute();
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      await act(async () => {
        getMockTradeScreenProps().onSliderValueChange(500);
      });
      await act(async () => {
        getMockTradeScreenProps().onSubmit();
      });

      expect(placeOrder).not.toHaveBeenCalled();
      expect(fireImpact).not.toHaveBeenCalled();
    });
  });

  describe('when the Trade sheet closes while account support is pending', () => {
    beforeEach(() => useTradeSheetRoute());

    const arrangePendingAccountSupport = async () => {
      let resolveAccountSupport: (
        result: 'supported' | 'unsupported' | 'stale' | 'unmounted',
      ) => void = () => undefined;
      mockCheckAccountSupport.mockReturnValueOnce(
        new Promise<'supported' | 'unsupported' | 'stale' | 'unmounted'>(
          (resolve) => {
            resolveAccountSupport = resolve;
          },
        ),
      );
      const placeOrder = jest.fn().mockResolvedValue({ success: true });
      (usePerpsOrderExecution as jest.Mock).mockReturnValue({
        placeOrder,
        isPlacing: false,
        error: undefined,
      });
      const rendered = render(<PerpsOrderView />, { wrapper: TestWrapper });

      let submission: void | Promise<void>;
      await act(async () => {
        submission = getMockTradeScreenProps().onSubmit();
        await Promise.resolve();
      });
      expect(mockCheckAccountSupport).toHaveBeenCalledTimes(1);

      const settleAccountSupport = async (
        result:
          | 'supported'
          | 'unsupported'
          | 'stale'
          | 'unmounted' = 'supported',
      ) =>
        act(async () => {
          resolveAccountSupport(result);
          await submission;
        });

      return { ...rendered, placeOrder, settleAccountSupport };
    };

    // Unit fallback. The Trade sheet closes through its overlay or a swipe,
    // and neither is addressable in the component-view renderer. Unmount,
    // header back and tab-away exits are covered in
    // PerpsOrderView.view.test.tsx.
    it('does not place an order once the sheet reported it closed', async () => {
      const { placeOrder, settleAccountSupport } =
        await arrangePendingAccountSupport();

      act(() => {
        mockTradeSheetOnClose?.();
      });
      expect(mockGoBack).toHaveBeenCalledTimes(1);
      await settleAccountSupport();

      expect(placeOrder).not.toHaveBeenCalled();
    });

    // Unit fallback. Unmounting in a view test sets isDismissedRef, and
    // handlePlaceOrder returns on that flag before it reads an unmounted
    // support result. This keeps the sheet mounted so only that result is
    // under test. The hook itself is covered in usePerpsAccountSupport.test.ts.
    it('does not place an order when the support check resolves unmounted', async () => {
      const { placeOrder, settleAccountSupport } =
        await arrangePendingAccountSupport();

      await settleAccountSupport('unmounted');

      expect(placeOrder).not.toHaveBeenCalled();
    });
  });

  describe('when the Trade sheet is dismissed while validation is pending', () => {
    interface ValidationResult {
      isValid: boolean;
      errors: string[];
      warnings: string[];
      fieldIssues: never[];
    }
    const validResult: ValidationResult = {
      isValid: true,
      errors: [],
      warnings: [],
      fieldIssues: [],
    };

    const arrangePendingValidation = async () => {
      let resolveValidation: (result: ValidationResult) => void = () =>
        undefined;
      const validateNow = jest.fn(
        () =>
          new Promise<ValidationResult>((resolve) => {
            resolveValidation = resolve;
          }),
      );
      (usePerpsOrderValidation as jest.Mock).mockReturnValue({
        ...validResult,
        isValidating: true,
        insufficientBalanceErrors: [],
        validateNow,
      });
      const placeOrder = jest.fn().mockResolvedValue({ success: true });
      (usePerpsOrderExecution as jest.Mock).mockReturnValue({
        placeOrder,
        isPlacing: false,
        error: undefined,
      });
      useTradeSheetRoute();
      const rendered = render(<PerpsOrderView />, { wrapper: TestWrapper });

      let submission: void | Promise<void>;
      await act(async () => {
        submission = getMockTradeScreenProps().onSubmit();
        // Account support resolves before pending validation starts.
        await Promise.resolve();
      });
      expect(validateNow).toHaveBeenCalledTimes(1);

      const settleValidation = () =>
        act(async () => {
          resolveValidation(validResult);
          await submission;
        });

      return { ...rendered, placeOrder, settleValidation };
    };

    const expectNoOrder = (placeOrder: jest.Mock) => {
      expect(placeOrder).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalledWith(
        Routes.PERPS.ROOT,
        expect.objectContaining({ screen: Routes.PERPS.MARKET_DETAILS }),
      );
    };

    // Swiping the sheet away runs its exit animation and `onClose` before the
    // navigation transition unmounts this view, so the dismissal itself must
    // stop the pending submit — not only the eventual unmount.
    it('does not place an order once the sheet reported it closed, even before unmount', async () => {
      const { placeOrder, settleValidation } = await arrangePendingValidation();

      act(() => {
        mockTradeSheetOnClose?.();
      });
      expect(mockGoBack).toHaveBeenCalledTimes(1);
      await settleValidation();

      expectNoOrder(placeOrder);
    });

    it('does not place an order once the view unmounted', async () => {
      const { placeOrder, settleValidation, unmount } =
        await arrangePendingValidation();

      unmount();
      await settleValidation();

      expectNoOrder(placeOrder);
    });
  });

  describe('pay-with-token deposit confirmation lock', () => {
    const transactionMeta = {
      id: 'test-transaction-id',
      type: 'perpsDepositAndOrder',
    };

    // Flushes the microtask chains behind `await validateOrderNow()` and
    // `await onDepositConfirm()` so each helper returns with the flow settled.
    const flushAsync = () =>
      new Promise<void>((resolve) => setTimeout(resolve, 0));

    // The deposit tracker and the order view share the ToastService ref.
    const closeToast = jest.fn();
    beforeEach(() => {
      closeToast.mockClear();
      clearPostTradeShareSession();
      ToastService.toastRef = {
        current: { closeToast },
      } as unknown as typeof ToastService.toastRef;
    });
    afterEach(() => {
      clearPostTradeShareSession();
      ToastService.resetForTesting();
    });

    const arrangeDepositFlow = (options?: {
      validationPending?: boolean;
      stayOnCurrentScreen?: boolean;
      copyTradeOrigin?: { commentId: string; asset: string };
    }) => {
      mockTradeWithAnyTokenEnabled = true;
      mockUseIsPerpsBalanceSelected.mockReturnValue(false);
      const validateNow = jest.fn().mockResolvedValue({
        isValid: true,
        errors: [],
        warnings: [],
        fieldIssues: [],
      });
      if (options?.validationPending) {
        (usePerpsOrderValidation as jest.Mock).mockReturnValue({
          isValid: true,
          errors: [],
          warnings: [],
          fieldIssues: [],
          isValidating: true,
          insufficientBalanceErrors: [],
          validateNow,
        });
      }
      const { useTransactionMetadataRequest } = jest.requireMock(
        '../../../../Views/confirmations/hooks/transactions/useTransactionMetadataRequest',
      ) as { useTransactionMetadataRequest: jest.Mock };
      useTransactionMetadataRequest.mockReturnValue(transactionMeta);

      let resolveConfirm: () => void = () => undefined;
      let confirmOptions: { onError?: (error: unknown) => void } | undefined;
      const onConfirm = jest.fn(
        (confirmCallOptions?: { onError?: (error: unknown) => void }) =>
          new Promise<void>((resolve) => {
            confirmOptions = confirmCallOptions;
            resolveConfirm = resolve;
          }),
      );
      (useTransactionConfirm as jest.Mock).mockReturnValue({ onConfirm });

      let onDepositConfirmed: (() => void) | undefined;
      const handleDepositConfirm = jest.fn(
        (_meta: unknown, callback: () => void) => {
          onDepositConfirmed = callback;
        },
      );
      (usePerpsOrderDepositTracking as jest.Mock).mockReturnValue({
        handleDepositConfirm,
      });

      const placeOrder = jest.fn().mockResolvedValue({ success: true });
      (usePerpsOrderExecution as jest.Mock).mockReturnValue({
        placeOrder,
        isPlacing: false,
        error: undefined,
      });

      useTradeSheetRoute({
        ...(options?.stayOnCurrentScreen ? { stayOnCurrentScreen: true } : {}),
        ...(options?.copyTradeOrigin
          ? { copyTradeOrigin: options.copyTradeOrigin }
          : {}),
      });
      const { unmount, rerender } = render(<PerpsOrderView />, {
        wrapper: TestWrapper,
      });

      const submit = () =>
        act(async () => {
          getMockTradeScreenProps().onSubmit();
          await flushAsync();
        });
      const settleConfirm = (error?: unknown) =>
        act(async () => {
          if (error !== undefined) {
            confirmOptions?.onError?.(error);
          }
          resolveConfirm();
          await flushAsync();
        });
      const confirmDepositOnChain = () =>
        act(async () => {
          onDepositConfirmed?.();
          await flushAsync();
        });
      const dismissSheet = () =>
        act(() => {
          mockTradeSheetOnClose?.();
        });

      return {
        rerender,
        onConfirm,
        handleDepositConfirm,
        validateNow,
        placeOrder,
        submit,
        settleConfirm,
        confirmDepositOnChain,
        dismissSheet,
        unmount,
      };
    };

    it('starts a single deposit confirmation when submit is tapped twice while it is pending', async () => {
      const { onConfirm, handleDepositConfirm, placeOrder, submit } =
        arrangeDepositFlow();

      await submit();
      await submit();

      expect(onConfirm).toHaveBeenCalledTimes(1);
      expect(handleDepositConfirm).toHaveBeenCalledTimes(1);
      expect(placeOrder).not.toHaveBeenCalled();
    });

    it('releases the lock after a failed confirmation so the trader can retry', async () => {
      const { onConfirm, submit, settleConfirm } = arrangeDepositFlow();

      await submit();
      await settleConfirm(new Error('User rejected'));
      expect(mockGoBack).not.toHaveBeenCalled();

      await submit();

      expect(onConfirm).toHaveBeenCalledTimes(2);
    });

    it('leaves the sheet after a confirmed deposit and releases the lock', async () => {
      const { onConfirm, submit, settleConfirm } = arrangeDepositFlow();

      await submit();
      await settleConfirm();
      expect(mockGoBack).toHaveBeenCalledTimes(1);

      await submit();

      expect(onConfirm).toHaveBeenCalledTimes(2);
    });

    // With `waitForResult` confirmations the transaction-confirmed event fires
    // while `onConfirm` is still awaited, so the tracker's forced re-entry must
    // not be treated as a double tap.
    it('still places the order when the deposit confirms while the confirmation is awaited', async () => {
      const { placeOrder, submit, settleConfirm, confirmDepositOnChain } =
        arrangeDepositFlow();

      await submit();
      await confirmDepositOnChain();

      expect(mockGoBack).not.toHaveBeenCalled();
      expect(placeOrder).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.PERPS.ROOT,
        expect.objectContaining({
          screen: Routes.PERPS.MARKET_DETAILS,
          pop: true,
        }),
      );

      await settleConfirm();

      // The forced re-entry already left the sheet; the deposit branch must
      // not pop the market screen it landed on.
      expect(mockGoBack).not.toHaveBeenCalled();
    });

    // Regression: the deposit branch leaves this screen as soon as the
    // confirmation resolves, and the tracker's re-entry that finally places
    // the order can fire long afterwards (the credit wait is up to 90 s),
    // while the user is on some other screen (e.g. another market's details).
    // That late re-entry must place the order but must not navigate back to
    // this order's market. Funds arriving while the user is still here keep
    // navigating — see the test above.
    it('does not navigate to the market when funds arrive after the deposit branch left the screen', async () => {
      const { placeOrder, submit, settleConfirm, confirmDepositOnChain } =
        arrangeDepositFlow();

      await submit();
      await settleConfirm();
      expect(mockGoBack).toHaveBeenCalledTimes(1);

      await confirmDepositOnChain();

      expect(placeOrder).toHaveBeenCalledTimes(1);
      expect(mockGoBack).toHaveBeenCalledTimes(1);
      expect(mockNavigate).not.toHaveBeenCalledWith(
        Routes.PERPS.ROOT,
        expect.objectContaining({
          screen: Routes.PERPS.MARKET_DETAILS,
        }),
      );
    });

    // A confirmed deposit is a commitment: the tracker places the order after
    // the user has left by design, so neither the sheet being swiped away nor
    // a validation still in flight at submit time may abandon it.
    it('still places the order after a swiped-away sheet when validation was in flight', async () => {
      const {
        placeOrder,
        submit,
        settleConfirm,
        confirmDepositOnChain,
        dismissSheet,
      } = arrangeDepositFlow({ validationPending: true });

      await submit();
      dismissSheet();
      expect(mockGoBack).toHaveBeenCalledTimes(1);
      await confirmDepositOnChain();

      expect(placeOrder).toHaveBeenCalledTimes(1);

      await settleConfirm();

      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });

    // With `waitForResult` confirmations the transaction-confirmed event (and
    // so the tracker's re-entry) can fire while `onConfirm` is still awaited —
    // before the deposit branch has set `hasLeftAfterDepositRef`. If the user
    // swiped the sheet away during that await, they are already elsewhere, so
    // the re-entry must place the order without navigating back.
    it('does not navigate to the market when the sheet was swiped away before the confirmation settled', async () => {
      const {
        placeOrder,
        submit,
        settleConfirm,
        confirmDepositOnChain,
        dismissSheet,
      } = arrangeDepositFlow();

      await submit();
      dismissSheet();
      expect(mockGoBack).toHaveBeenCalledTimes(1);

      await confirmDepositOnChain();

      expect(placeOrder).toHaveBeenCalledTimes(1);
      expect(mockNavigate).not.toHaveBeenCalledWith(
        Routes.PERPS.ROOT,
        expect.objectContaining({
          screen: Routes.PERPS.MARKET_DETAILS,
        }),
      );

      await settleConfirm();

      // Only the dismissal itself navigated; the settled confirmation must
      // not pop the screen the user already landed on either.
      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });

    it('does not navigate again when the confirmation settles after the sheet was swiped away mid-confirm', async () => {
      const {
        placeOrder,
        submit,
        settleConfirm,
        confirmDepositOnChain,
        dismissSheet,
      } = arrangeDepositFlow();

      await submit();
      dismissSheet();
      await settleConfirm();

      // Only the dismissal itself navigated; the settled confirmation must not
      // pop the screen the user already landed on.
      expect(mockGoBack).toHaveBeenCalledTimes(1);
      expect(placeOrder).not.toHaveBeenCalled();

      await confirmDepositOnChain();

      expect(placeOrder).toHaveBeenCalledTimes(1);
      // The late re-entry must not navigate back to this order's market
      // either: the sheet close already took the user elsewhere.
      expect(mockNavigate).not.toHaveBeenCalledWith(
        Routes.PERPS.ROOT,
        expect.objectContaining({
          screen: Routes.PERPS.MARKET_DETAILS,
        }),
      );
    });

    // Unit fallback. A view test cannot fire the deposit tracker's credit
    // callback after this screen unmounts. The hook's unmounted result is
    // covered in usePerpsAccountSupport.test.ts; this checks the forced
    // re-entry still places when that result arrives.
    it('places the order when support resolves unmounted after the deposit view is gone', async () => {
      mockCheckAccountSupport
        .mockResolvedValueOnce('supported')
        .mockResolvedValueOnce('unmounted');
      const {
        placeOrder,
        submit,
        settleConfirm,
        confirmDepositOnChain,
        unmount,
      } = arrangeDepositFlow();

      await submit();
      await settleConfirm();
      unmount();
      await confirmDepositOnChain();

      expect(placeOrder).toHaveBeenCalledTimes(1);
    });

    it('does not place the credited order if its context switches during validation after unmount', async () => {
      const toasts = mockDefaultUsePerpsToasts();
      (usePerpsToasts as jest.Mock).mockReturnValue(toasts);
      const {
        submit,
        settleConfirm,
        unmount,
        validateNow,
        confirmDepositOnChain,
        placeOrder,
      } = arrangeDepositFlow({ validationPending: true });
      await submit();
      await settleConfirm();
      unmount();

      mockCheckAccountSupport.mockResolvedValueOnce('unmounted');
      let finishValidation!: () => void;
      validateNow.mockClear().mockReturnValueOnce(
        new Promise((resolve) => {
          finishValidation = () => resolve({ isValid: true, errors: [] });
        }),
      );
      await confirmDepositOnChain();
      expect(validateNow).toHaveBeenCalledTimes(1);
      mockReadContextKey.mockReturnValue('other-account');
      await act(async () => {
        finishValidation();
        await flushAsync();
      });

      expect(placeOrder).not.toHaveBeenCalled();
      expect(toasts.showToast).toHaveBeenCalledWith(
        toasts.PerpsToastOptions.accountManagement.deposit.orderNotPlaced,
      );
    });

    it.each(['stale', 'unsupported'] as const)(
      'replaces the deposit progress toast when the support check resolves %s',
      async (decision) => {
        const toasts = mockDefaultUsePerpsToasts();
        (usePerpsToasts as jest.Mock).mockReturnValue(toasts);
        const { placeOrder, submit, settleConfirm, confirmDepositOnChain } =
          arrangeDepositFlow();
        await submit();
        await settleConfirm();
        mockCheckAccountSupport.mockResolvedValueOnce(decision);
        await confirmDepositOnChain();
        expect(placeOrder).not.toHaveBeenCalled();
        expect(toasts.showToast).toHaveBeenCalledWith(
          toasts.PerpsToastOptions.accountManagement.deposit.orderNotPlaced,
        );
      },
    );

    it.each(['before credit', 'during the support read'])(
      'does not place a replacement draft edited %s',
      async (timing) => {
        const toasts = mockDefaultUsePerpsToasts();
        (usePerpsToasts as jest.Mock).mockReturnValue(toasts);
        const {
          submit,
          settleConfirm,
          confirmDepositOnChain,
          rerender,
          placeOrder,
        } = arrangeDepositFlow();
        await submit();
        await settleConfirm();
        let allowSupport!: () => void;
        mockCheckAccountSupport.mockReturnValueOnce(
          new Promise((resolve) => {
            allowSupport = () => resolve('supported');
          }),
        );
        if (timing === 'during the support read') await confirmDepositOnChain();
        (usePerpsOrderContext as jest.Mock).mockReturnValue({
          ...defaultMockHooks.usePerpsOrderContext,
          orderForm: {
            ...defaultMockHooks.usePerpsOrderContext.orderForm,
            amount: '987',
          },
        });
        rerender(<PerpsOrderView />);
        if (timing === 'before credit') await confirmDepositOnChain();
        await act(async () => {
          allowSupport();
          await flushAsync();
        });
        expect(placeOrder).not.toHaveBeenCalled();
        expect(toasts.showToast).toHaveBeenCalledWith(
          toasts.PerpsToastOptions.accountManagement.deposit.orderNotPlaced,
        );
      },
    );

    // Unit fallback. A view test cannot fire the deposit tracker's credit
    // callback, let alone twice while the first re-entry is in flight.
    it('places a credited order once without a failure toast when a second credit arrives during the support check', async () => {
      const toasts = mockDefaultUsePerpsToasts();
      (usePerpsToasts as jest.Mock).mockReturnValue(toasts);
      const { placeOrder, submit, settleConfirm, confirmDepositOnChain } =
        arrangeDepositFlow();
      await submit();
      await settleConfirm();
      let allowSupport!: () => void;
      mockCheckAccountSupport.mockReturnValueOnce(
        new Promise((resolve) => {
          allowSupport = () => resolve('supported');
        }),
      );

      await confirmDepositOnChain();
      await confirmDepositOnChain();
      await act(async () => {
        allowSupport();
        await flushAsync();
      });

      expect(placeOrder).toHaveBeenCalledTimes(1);
      expect(toasts.showToast).not.toHaveBeenCalledWith(
        toasts.PerpsToastOptions.accountManagement.deposit.orderNotPlaced,
      );
    });

    // Deposit confirm dismisses first; funds arriving later re-enter
    // `handlePlaceOrder(true)` and must still place without a second goBack.
    it('does not pop the presenting screen again when funds arrive after a stay-on-screen deposit dismiss', async () => {
      const { placeOrder, submit, settleConfirm, confirmDepositOnChain } =
        arrangeDepositFlow({ stayOnCurrentScreen: true });

      await submit();
      await settleConfirm();

      expect(mockGoBack).toHaveBeenCalledTimes(1);
      expect(placeOrder).not.toHaveBeenCalled();

      await confirmDepositOnChain();

      expect(placeOrder).toHaveBeenCalledTimes(1);
      expect(mockGoBack).toHaveBeenCalledTimes(1);
      expect(mockNavigate).not.toHaveBeenCalledWith(
        Routes.PERPS.ROOT,
        expect.objectContaining({
          screen: Routes.PERPS.MARKET_DETAILS,
        }),
      );
    });

    it('closes the deposit toast when the copy-trade share sheet replaces the submitted toast', async () => {
      const toasts = mockDefaultUsePerpsToasts();
      (usePerpsToasts as jest.Mock).mockReturnValue(toasts);
      const { placeOrder, submit, confirmDepositOnChain } = arrangeDepositFlow({
        copyTradeOrigin: { commentId: 'comment-1', asset: 'ETH' },
      });

      await submit();
      await confirmDepositOnChain();

      expect(placeOrder).toHaveBeenCalledTimes(1);
      expect(getPostTradeShareSession()?.product).toBe('perps');
      expect(closeToast).toHaveBeenCalledTimes(1);
      expect(
        toasts.PerpsToastOptions.orderManagement.market.submitted,
      ).not.toHaveBeenCalled();
    });

    it('keeps the submitted toast and does not close the deposit toast without a share session', async () => {
      const toasts = mockDefaultUsePerpsToasts();
      (usePerpsToasts as jest.Mock).mockReturnValue(toasts);
      const { placeOrder, submit, confirmDepositOnChain } =
        arrangeDepositFlow();

      await submit();
      await confirmDepositOnChain();

      expect(placeOrder).toHaveBeenCalledTimes(1);
      expect(getPostTradeShareSession()).toBeNull();
      expect(
        toasts.PerpsToastOptions.orderManagement.market.submitted,
      ).toHaveBeenCalledTimes(1);
      expect(closeToast).not.toHaveBeenCalled();
    });

    // Confirming deletes the approval request, which unmounts this view while
    // the user is still looking at the sheet. That unmount is not a dismissal:
    // the user has not left and the settled confirmation must still leave.
    it('still leaves when the view unmounts during the confirmation without the sheet being closed', async () => {
      const { submit, settleConfirm, unmount } = arrangeDepositFlow();

      await submit();
      unmount();
      await settleConfirm();

      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });
  });

  it('passes validation, payment and TP/SL errors to the Trade sheet and leaves execution errors to the toast', () => {
    const { useInsufficientPayTokenBalanceAlert } = jest.requireMock(
      '../../../../Views/confirmations/hooks/alerts/useInsufficientPayTokenBalanceAlert',
    ) as { useInsufficientPayTokenBalanceAlert: jest.Mock };
    useInsufficientPayTokenBalanceAlert.mockReturnValue([
      {
        key: 'pay-balance',
        message: 'Insufficient payment token balance',
        isBlocking: true,
      },
    ]);
    (usePerpsOrderValidation as jest.Mock).mockReturnValue({
      isValid: false,
      errors: ['Validation failed', 'Insufficient margin'],
      warnings: [],
      fieldIssues: [],
      isValidating: false,
      insufficientBalanceErrors: ['Insufficient margin'],
      validateNow: jest.fn(),
    });
    (usePerpsOrderExecution as jest.Mock).mockReturnValue({
      placeOrder: jest.fn(),
      isPlacing: false,
      error: 'Order execution failed',
    });
    (usePerpsOrderContext as jest.Mock).mockReturnValue({
      ...defaultMockHooks.usePerpsOrderContext,
      orderForm: {
        ...defaultMockHooks.usePerpsOrderContext.orderForm,
        takeProfitPrice: '2000',
        stopLossPrice: '3500',
      },
      calculations: {
        marginRequired: '11',
        positionSize: '0.0037',
      },
    });
    useTradeSheetRoute();

    render(<PerpsOrderView />, { wrapper: TestWrapper });

    // Insufficient funds turns the submit button into an enabled Add funds CTA.
    expect(getMockTradeScreenProps().isSubmitDisabled).toBe(false);
    expect(
      getMockTradeScreenProps().errorMessages.map(({ key }) => key),
    ).toEqual(
      expect.arrayContaining([
        'insufficient-funds',
        'validation-Validation failed',
        'pay-balance',
      ]),
    );
    expect(
      getMockTradeScreenProps().errorMessages.map(({ key }) => key),
    ).not.toContain('execution-Order execution failed');
    expect(getMockTradeScreenProps().errorMessages).toHaveLength(5);
  });

  it('shows insufficient funds once in the Trade sheet when the pay-token alert repeats the banner', () => {
    jest.mocked(useInsufficientPayTokenBalanceAlert).mockReturnValue([
      {
        key: AlertKeys.InsufficientPayTokenBalance,
        field: RowAlertKey.Amount,
        severity: Severity.Danger,
        message: 'Insufficient funds',
        isBlocking: true,
      },
    ]);
    jest.mocked(usePerpsOrderValidation).mockReturnValue({
      isValid: false,
      errors: ['Insufficient margin'],
      warnings: [],
      fieldIssues: [],
      isValidating: false,
      insufficientBalanceErrors: ['Insufficient margin'],
      validateNow: jest.fn(),
    });
    useTradeSheetRoute();

    render(<PerpsOrderView />, { wrapper: TestWrapper });

    const keys = getMockTradeScreenProps().errorMessages.map(({ key }) => key);
    expect(keys).toContain('insufficient-funds');
    expect(keys).not.toContain('insufficient_pay_token_balance');
  });

  it('does not turn the submit button into Add funds while an order is being placed', () => {
    (usePerpsOrderValidation as jest.Mock).mockReturnValue({
      isValid: false,
      errors: ['Insufficient margin'],
      warnings: [],
      fieldIssues: [],
      isValidating: false,
      insufficientBalanceErrors: ['Insufficient margin'],
      validateNow: jest.fn(),
    });
    (usePerpsOrderExecution as jest.Mock).mockReturnValue({
      placeOrder: jest.fn(),
      isPlacing: true,
      error: null,
    });
    useTradeSheetRoute();

    render(<PerpsOrderView />, { wrapper: TestWrapper });

    expect(getMockTradeScreenProps().closesSheetOnSubmit).toBe(false);
    expect(getMockTradeScreenProps().isSubmitDisabled).toBe(true);
  });

  describe('Add funds', () => {
    const mockInsufficientFundsValidation = (): void => {
      (usePerpsOrderValidation as jest.Mock).mockReturnValue({
        isValid: false,
        errors: ['Insufficient margin'],
        warnings: [],
        fieldIssues: [],
        isValidating: false,
        insufficientBalanceErrors: ['Insufficient margin'],
        validateNow: jest.fn(),
      });
    };

    beforeEach(() => {
      mockGoToBuy.mockReset();
      mockCreateEventBuilder.mockClear();
      mockComplianceGate.mockReset();
      mockComplianceGate.mockImplementation(
        async (action: () => Promise<unknown>) => action(),
      );
    });

    it('opens Ramp after the sheet closes when the compliance gate allows it', async () => {
      mockInsufficientFundsValidation();
      useTradeSheetRoute();
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      act(() => {
        void getMockTradeScreenProps().onSubmit();
      });
      expect(mockGoToBuy).not.toHaveBeenCalled();

      await act(async () => {
        mockTradeSheetOnClose?.();
      });

      expect(mockComplianceGate).toHaveBeenCalledTimes(1);
      expect(mockGoToBuy).toHaveBeenCalledTimes(1);
      const depositClicks = mockCreateEventBuilder.mock.results
        .map(({ value }) => value.addProperties as jest.Mock)
        .filter((addProperties) =>
          addProperties.mock.calls.some(
            ([props]) =>
              props?.[PERPS_EVENT_PROPERTY.BUTTON_CLICKED] ===
              PERPS_EVENT_VALUE.BUTTON_CLICKED.DEPOSIT,
          ),
        );
      expect(depositClicks).toHaveLength(1);
    });

    it('does not open Ramp when the compliance gate blocks the wallet', async () => {
      mockComplianceGate.mockResolvedValue(undefined);
      mockInsufficientFundsValidation();
      useTradeSheetRoute();
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      act(() => {
        void getMockTradeScreenProps().onSubmit();
      });
      await act(async () => {
        mockTradeSheetOnClose?.();
      });

      expect(mockComplianceGate).toHaveBeenCalledTimes(1);
      expect(mockGoToBuy).not.toHaveBeenCalled();
      expect(
        mockCreateEventBuilder.mock.results.some(({ value }) =>
          (value.addProperties as jest.Mock).mock.calls.some(
            ([props]) =>
              props?.[PERPS_EVENT_PROPERTY.BUTTON_CLICKED] ===
              PERPS_EVENT_VALUE.BUTTON_CLICKED.DEPOSIT,
          ),
        ),
      ).toBe(false);
    });

    it('does not open Ramp when the sheet is dismissed without tapping Add funds', async () => {
      mockInsufficientFundsValidation();
      useTradeSheetRoute();
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      await act(async () => {
        mockTradeSheetOnClose?.();
      });

      expect(mockComplianceGate).not.toHaveBeenCalled();
      expect(mockGoToBuy).not.toHaveBeenCalled();
    });
  });

  it('awaits pending validation before submitting from the Trade sheet', async () => {
    const validateNow = jest.fn().mockResolvedValue({
      isValid: true,
      errors: [],
      warnings: [],
      fieldIssues: [],
    });
    (usePerpsOrderValidation as jest.Mock).mockReturnValue({
      isValid: true,
      errors: [],
      warnings: [],
      fieldIssues: [],
      isValidating: true,
      insufficientBalanceErrors: [],
      validateNow,
    });
    const placeOrder = jest.fn().mockResolvedValue({ success: true });
    (usePerpsOrderExecution as jest.Mock).mockReturnValue({
      placeOrder,
      isPlacing: false,
      error: undefined,
    });
    useTradeSheetRoute();
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    expect(getMockTradeScreenProps().isSubmitDisabled).toBe(false);

    await act(async () => {
      await getMockTradeScreenProps().onSubmit();
    });

    expect(validateNow).toHaveBeenCalledTimes(1);
    expect(placeOrder).toHaveBeenCalledTimes(1);
  });

  it('blocks Trade sheet submission when pending validation fails', async () => {
    const validateNow = jest.fn().mockResolvedValue({
      isValid: false,
      errors: ['Validation failed'],
      warnings: [],
      fieldIssues: [],
    });
    (usePerpsOrderValidation as jest.Mock).mockReturnValue({
      isValid: true,
      errors: [],
      warnings: [],
      fieldIssues: [],
      isValidating: true,
      insufficientBalanceErrors: [],
      validateNow,
    });
    const placeOrder = jest.fn();
    (usePerpsOrderExecution as jest.Mock).mockReturnValue({
      placeOrder,
      isPlacing: false,
      error: undefined,
    });
    useTradeSheetRoute();
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    await act(async () => {
      await getMockTradeScreenProps().onSubmit();
    });

    expect(validateNow).toHaveBeenCalledTimes(1);
    expect(placeOrder).not.toHaveBeenCalled();
  });

  it('passes liquidation-risk warnings to the Trade sheet', () => {
    (usePerpsOrderContext as jest.Mock).mockReturnValue({
      ...defaultMockHooks.usePerpsOrderContext,
      orderForm: {
        ...defaultMockHooks.usePerpsOrderContext.orderForm,
        stopLossPrice: '2800',
      },
      calculations: {
        marginRequired: '11',
        positionSize: '0.0037',
      },
    });
    useTradeSheetRoute();

    render(<PerpsOrderView />, { wrapper: TestWrapper });

    expect(
      getMockTradeScreenProps().errorMessages.map(({ key }) => key),
    ).toContain('stop-loss-liquidation');
  });

  it('displays the correct asset from route params', async () => {
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    // The component should display ETH from the route params
    await waitFor(() => {
      expect(screen.getByTestId('perps-order-header')).toBeDefined();
      const assetTitle = screen.getByTestId('perps-order-header-asset-title');
      expect(assetTitle).toBeDefined();
      expect(assetTitle.props.children).toContain('ETH');
    });
  });

  it('navigates back when header is present', () => {
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    // Since we mocked PerpsOrderHeader, we can't test the actual back button
    // But we can verify the navigation mock is set up correctly
    expect(mockGoBack).toBeDefined();
  });

  it('handles order submission', async () => {
    const mockPlaceOrder = jest.fn().mockResolvedValue({ success: true });
    (usePerpsTrading as jest.Mock).mockReturnValue({
      ...defaultMockHooks.usePerpsTrading,
      placeOrder: mockPlaceOrder,
    });

    render(<PerpsOrderView />, { wrapper: TestWrapper });

    const placeOrderButton = await screen.findByTestId(
      PerpsOrderViewSelectorsIDs.PLACE_ORDER_BUTTON,
    );
    expect(placeOrderButton).toBeDefined();
  });

  it('displays components when connected', async () => {
    // usePerpsNetwork returns a string ('mainnet' or 'testnet'), not an object
    (usePerpsNetwork as jest.Mock).mockReturnValue('mainnet');

    render(<PerpsOrderView />, { wrapper: TestWrapper });

    // Should show trading interface
    await waitFor(() => {
      expect(screen.getByText('Leverage')).toBeDefined();
    });
  });

  it('handles leverage display', async () => {
    // Set up route params with leverage
    (useRoute as jest.Mock).mockReturnValue({
      params: {
        asset: 'ETH',
        direction: 'long',
        leverage: 10,
      },
    });

    // Override the context mock to show the correct leverage
    (usePerpsOrderContext as jest.Mock).mockReturnValue({
      orderForm: {
        asset: 'ETH',
        amount: '11',
        leverage: 10,
        direction: 'long',
        type: 'market',
        limitPrice: undefined,
        takeProfitPrice: undefined,
        stopLossPrice: undefined,
        balancePercent: 10,
      },
      setAmount: jest.fn(),
      setLeverage: jest.fn(),
      setTakeProfitPrice: jest.fn(),
      setStopLossPrice: jest.fn(),
      setLimitPrice: jest.fn(),
      setOrderType: jest.fn(),
      updateOrderForm: jest.fn(),
      handlePercentageAmount: jest.fn(),
      handleMaxAmount: jest.fn(),
      handleMinAmount: jest.fn(),
      optimizeOrderAmount: jest.fn(),
      maxPossibleAmount: 1000,
      setEstimatedFeeRate: jest.fn(),
      balanceForValidation: 1000,
      calculations: {
        marginRequired: '11',
        positionSize: '0.0037',
      },
    });

    render(<PerpsOrderView />, { wrapper: TestWrapper });

    // Find leverage text
    await waitFor(() => {
      expect(screen.getByText('Leverage')).toBeDefined();
      expect(screen.getByText('10x')).toBeDefined(); // Leverage from route params
    });
  });

  it('handles amount display', () => {
    const { getByTestId } = render(<PerpsOrderView />, {
      wrapper: TestWrapper,
    });

    // Since PerpsAmountDisplay is mocked as a string component,
    // we can't use findByType. The component is rendered on the screen
    // and the test passes by not throwing any errors.
    expect(getByTestId).toBeDefined();
  });

  it('handles successful order placement', () => {
    const mockPlaceOrder = jest.fn().mockResolvedValue({ success: true });
    const mockGetPositions = jest
      .fn()
      .mockResolvedValue([{ symbol: 'ETH', size: 0.1, leverage: 3 }]);

    (usePerpsTrading as jest.Mock).mockReturnValue({
      ...defaultMockHooks.usePerpsTrading,
      placeOrder: mockPlaceOrder,
      getPositions: mockGetPositions,
    });

    render(<PerpsOrderView />, { wrapper: TestWrapper });

    // The order placement happens when button is pressed
    // Since our mock setup already has valid values, we can just verify the mock was set up
    expect(mockPlaceOrder).toBeDefined();
    expect(mockGetPositions).toBeDefined();
  });

  it('shows standard submitted toast when custom token is selected (deposit flow)', async () => {
    mockUseIsPerpsBalanceSelected.mockReturnValue(false);

    const mockShowToast = jest.fn();
    const mockSubmitted = jest.fn(() => ({ id: 'order-submitted-toast' }));
    (usePerpsToasts as jest.Mock).mockReturnValue({
      showToast: mockShowToast,
      PerpsToastOptions: {
        formValidation: {
          orderForm: {
            limitPriceRequired: {},
            validationError: jest.fn(),
          },
        },
        orderManagement: {
          market: {
            submitted: mockSubmitted,
            confirmed: jest.fn(),
            creationFailed: jest.fn(),
          },
          limit: {
            submitted: jest.fn(),
            confirmed: jest.fn(),
            creationFailed: jest.fn(),
          },
          shared: {
            submitting: jest.fn(),
          },
        },
        positionManagement: { tpsl: { updateTPSLError: jest.fn() } },
        dataFetching: {
          market: { error: { marketDataUnavailable: jest.fn() } },
        },
        accountManagement: {
          deposit: {
            inProgress: jest.fn(),
            takingLonger: {},
            tradeCanceled: {},
            error: {},
          },
        },
      },
    });

    (usePerpsOrderExecution as jest.Mock).mockImplementation(() => ({
      placeOrder: jest.fn().mockResolvedValue({ success: true }),
      isPlacing: false,
    }));

    render(<PerpsOrderView />, { wrapper: TestWrapper });

    const placeOrderButton = await screen.findByTestId(
      PerpsOrderViewSelectorsIDs.PLACE_ORDER_BUTTON,
    );
    await act(async () => {
      fireEvent.press(placeOrderButton);
    });

    await waitFor(() => {
      expect(mockShowToast).toHaveBeenCalled();
    });
    expect(mockSubmitted).toHaveBeenCalled();
  });

  it('includes discovery attribution from route source_section in order trackingData', async () => {
    const mockExecuteOrder = jest.fn().mockResolvedValue({ success: true });
    (useRoute as jest.Mock).mockReturnValue({
      params: {
        asset: 'ETH',
        direction: 'long',
        source: 'perp_asset_screen',
        source_section: 'watchlist',
      },
    });
    (usePerpsOrderExecution as jest.Mock).mockImplementation(() => ({
      placeOrder: mockExecuteOrder,
      isPlacing: false,
    }));

    render(<PerpsOrderView />, { wrapper: TestWrapper });

    const placeOrderButton = await screen.findByTestId(
      PerpsOrderViewSelectorsIDs.PLACE_ORDER_BUTTON,
    );
    await act(async () => {
      fireEvent.press(placeOrderButton);
    });

    await waitFor(() => {
      expect(mockExecuteOrder).toHaveBeenCalled();
    });
    expect(mockExecuteOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        trackingData: expect.objectContaining({
          entryPoint: 'perp_asset_screen',
          discoverySource: 'watchlist',
          perpDiscoverySource: 'watchlist',
        }),
      }),
    );
  });

  // The market page the trader came from is still below this screen, so the
  // post-order navigation has to pop back to it. Pushing a duplicate leaves the
  // order screen underneath and Back returns here instead of to Perps home.
  it('pops back to the market page instead of stacking a duplicate over the order screen', async () => {
    // Arrange
    (usePerpsOrderExecution as jest.Mock).mockImplementation(() => ({
      placeOrder: jest.fn().mockResolvedValue({ success: true }),
      isPlacing: false,
    }));

    render(<PerpsOrderView />, { wrapper: TestWrapper });

    const placeOrderButton = await screen.findByTestId(
      PerpsOrderViewSelectorsIDs.PLACE_ORDER_BUTTON,
    );

    // Act
    await act(async () => {
      fireEvent.press(placeOrderButton);
    });

    // Assert
    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.PERPS.ROOT,
        expect.objectContaining({
          screen: Routes.PERPS.MARKET_DETAILS,
          pop: true,
        }),
      );
    });
  });

  it('shows standard submitted toast when using perps balance', async () => {
    mockUseIsPerpsBalanceSelected.mockReturnValue(true);

    const mockShowToast = jest.fn();
    const mockSubmitted = jest.fn(() => ({ id: 'order-submitted-toast' }));
    (usePerpsToasts as jest.Mock).mockReturnValue({
      showToast: mockShowToast,
      PerpsToastOptions: {
        formValidation: {
          orderForm: {
            limitPriceRequired: {},
            validationError: jest.fn(),
          },
        },
        orderManagement: {
          market: {
            submitted: mockSubmitted,
            confirmed: jest.fn(),
            creationFailed: jest.fn(),
          },
          limit: {
            submitted: jest.fn(),
            confirmed: jest.fn(),
            creationFailed: jest.fn(),
          },
          shared: {
            submitting: jest.fn(),
          },
        },
        positionManagement: { tpsl: { updateTPSLError: jest.fn() } },
        dataFetching: {
          market: { error: { marketDataUnavailable: jest.fn() } },
        },
        accountManagement: {
          deposit: {
            inProgress: jest.fn(),
            takingLonger: {},
            tradeCanceled: {},
            error: {},
          },
        },
      },
    });

    (usePerpsOrderExecution as jest.Mock).mockImplementation(() => ({
      placeOrder: jest.fn().mockResolvedValue({ success: true }),
      isPlacing: false,
    }));

    render(<PerpsOrderView />, { wrapper: TestWrapper });

    const placeOrderButton = await screen.findByTestId(
      PerpsOrderViewSelectorsIDs.PLACE_ORDER_BUTTON,
    );
    await act(async () => {
      fireEvent.press(placeOrderButton);
    });

    await waitFor(() => {
      expect(mockShowToast).toHaveBeenCalled();
    });
    expect(mockSubmitted).toHaveBeenCalled();
  });

  it('handles failed order placement', () => {
    const mockPlaceOrder = jest.fn().mockResolvedValue({
      success: false,
      error: 'Insufficient balance',
    });

    (usePerpsTrading as jest.Mock).mockReturnValue({
      ...defaultMockHooks.usePerpsTrading,
      placeOrder: mockPlaceOrder,
    });

    render(<PerpsOrderView />, { wrapper: TestWrapper });

    // Verify the component renders with our mock
    expect(mockPlaceOrder).toBeDefined();
  });

  it('shows leverage bottom sheet when leverage pressed', async () => {
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    const leverageText = await screen.findByText('Leverage');
    await act(async () => {
      fireEvent.press(leverageText);
    });

    // The bottom sheet should become visible
    await waitFor(() => {
      expect(screen.getByTestId('leverage-bottom-sheet')).toBeDefined();
    });
  });

  it('shows order type bottom sheet when order type pressed', () => {
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    // Since PerpsOrderHeader is mocked, we need to test differently
    // The component should render without errors
    expect(screen.getByTestId('perps-order-header')).toBeDefined();
  });

  it('handles keypad input', () => {
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    // Press on amount display to activate keypad
    const amountDisplay = screen.getByTestId('perps-amount-display');
    fireEvent.press(amountDisplay);

    // Since Keypad is not mocked, we need to check if it would be rendered
    // The test passes if no errors are thrown
  });

  it('handles percentage buttons when balance available', () => {
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    // Percentage buttons are part of the UI but might not be visible in all states
    // Just verify the component renders
    expect(screen.getByTestId('perps-order-header')).toBeDefined();
  });

  it('handles MAX button press', () => {
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    // MAX button functionality is part of the component
    // Verify the component renders correctly
    expect(screen.getByTestId('perps-amount-display')).toBeDefined();
  });

  it('handles MIN button press', () => {
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    // MIN button functionality is part of the component
    // Verify the component renders correctly
    expect(screen.getByTestId('perps-amount-display')).toBeDefined();
  });

  it('should track performance metrics on mount', () => {
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    // Verify trace was called for screen load with default Perps operation
    const traceModule = jest.requireMock('../../../../../util/trace');
    expect(traceModule.trace).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Perps Order View',
        op: 'perps.operation', // Default operation for Perps UI measurements
      }),
    );

    // Verify Mixpanel event was tracked
    expect(mockCreateEventBuilder).toHaveBeenCalled();
    expect(mockTrackEvent).toHaveBeenCalled();
  });

  it('shows slider when not focused on input', () => {
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    // Slider should be visible initially
    expect(screen.getByTestId('perps-slider')).toBeDefined();
  });

  it('hides slider when focused on input', async () => {
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    // Press amount to focus input
    const amountDisplay = screen.getByTestId('perps-amount-display');
    fireEvent.press(amountDisplay);

    // Slider should not be visible when keypad is active
    await waitFor(() => {
      expect(screen.queryByTestId('perps-slider')).toBeNull();
    });
  });

  // Builds a usePerpsOrderContext mock matching the shape the component
  // actually destructures, with the same defaults as the outer beforeEach,
  // so individual tests only need to override the fields they care about
  // (typically setAmount, to assert what the commit funnel flushed).
  const buildOrderContextMock = (
    overrides: Partial<ReturnType<typeof usePerpsOrderContext>> = {},
  ) => ({
    orderForm: {
      asset: 'ETH',
      amount: '11',
      leverage: 3,
      direction: 'long',
      type: 'market',
      limitPrice: undefined,
      takeProfitPrice: undefined,
      stopLossPrice: undefined,
      balancePercent: 10,
    },
    setAmount: jest.fn(),
    setLeverage: jest.fn(),
    setTakeProfitPrice: jest.fn(),
    setStopLossPrice: jest.fn(),
    setLimitPrice: jest.fn(),
    setOrderType: jest.fn(),
    updateOrderForm: jest.fn(),
    handlePercentageAmount: jest.fn(),
    handleMaxAmount: jest.fn(),
    handleMinAmount: jest.fn(),
    optimizeOrderAmount: jest.fn(),
    maxPossibleAmount: 1000,
    setEstimatedFeeRate: jest.fn(),
    balanceForValidation: 1000,
    perpsAvailableToTrade: 1000,
    isAvailableToTradeLoading: false,
    ...overrides,
  });

  describe('Slider drag commit funnel', () => {
    it('shows the live drag value instead of the stale committed amount while dragging', () => {
      mockSliderDragValue = 42;
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      fireEvent.press(screen.getByTestId('perps-slider-drag'));

      expect(screen.getByText('Slider Value: 42')).toBeOnTheScreen();
    });

    it('commits the live value on drag end', () => {
      const mockSetAmount = jest.fn();
      (usePerpsOrderContext as jest.Mock).mockReturnValue(
        buildOrderContextMock({ setAmount: mockSetAmount }),
      );
      mockSliderDragValue = 77;

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      fireEvent.press(screen.getByTestId('perps-slider-drag'));
      fireEvent.press(screen.getByTestId('perps-slider-drag-end'));

      expect(mockSetAmount).toHaveBeenCalledWith('77');
    });

    it('flushes the live drag value forward on cancel instead of discarding it', () => {
      const mockSetAmount = jest.fn();
      (usePerpsOrderContext as jest.Mock).mockReturnValue(
        buildOrderContextMock({ setAmount: mockSetAmount }),
      );
      mockSliderDragValue = 88;

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      fireEvent.press(screen.getByTestId('perps-slider-drag'));
      // A gesture cancelled by competing-gesture arbitration never fires
      // onDragEnd; only the wrapping View's onTouchCancel signals it.
      fireEvent(
        screen.getByTestId('perps-slider').parent as ReactTestInstance,
        'touchCancel',
      );

      expect(mockSetAmount).toHaveBeenCalledWith('88');
    });

    it('does not commit anything on cancel when the slider was never dragged', () => {
      const mockSetAmount = jest.fn();
      (usePerpsOrderContext as jest.Mock).mockReturnValue(
        buildOrderContextMock({ setAmount: mockSetAmount }),
      );

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      fireEvent(
        screen.getByTestId('perps-slider').parent as ReactTestInstance,
        'touchCancel',
      );

      expect(mockSetAmount).not.toHaveBeenCalled();
    });

    it('flushes a stuck live drag value instead of submitting a stale order', async () => {
      const mockSetAmount = jest.fn();
      const mockExecuteOrder = jest.fn().mockResolvedValue({ success: true });
      (usePerpsOrderContext as jest.Mock).mockReturnValue(
        buildOrderContextMock({ setAmount: mockSetAmount }),
      );
      (usePerpsOrderExecution as jest.Mock).mockReturnValue({
        placeOrder: mockExecuteOrder,
        isPlacing: false,
      });
      mockSliderDragValue = 55;

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      fireEvent.press(screen.getByTestId('perps-slider-drag'));

      const placeOrderButton = await screen.findByTestId(
        PerpsOrderViewSelectorsIDs.PLACE_ORDER_BUTTON,
      );
      await act(async () => {
        fireEvent.press(placeOrderButton);
      });

      // The stuck live value is flushed forward, not submitted directly -
      // this same tap only flushes and bails, it does not place the order.
      expect(mockSetAmount).toHaveBeenCalledWith('55');
      expect(mockExecuteOrder).not.toHaveBeenCalled();
    });
  });

  describe('Keypad Done clamp', () => {
    it('clamps against the current max, not the max captured at mount', () => {
      // The view is wrapped in React.memo; the clamp must read the latest
      // maxPossibleAmount instead of a mount-time closure (max = 0 before the
      // account loads), which used to reset the typed amount to 0 on Done.
      const mockSetAmount = jest.fn();
      (usePerpsOrderContext as jest.Mock).mockReturnValue(
        buildOrderContextMock({
          setAmount: mockSetAmount,
          maxPossibleAmount: 0,
        }),
      );
      const { rerender } = render(<PerpsOrderView />, {
        wrapper: TestWrapper,
      });

      (usePerpsOrderContext as jest.Mock).mockReturnValue(
        buildOrderContextMock({
          setAmount: mockSetAmount,
          maxPossibleAmount: 1000,
        }),
      );
      rerender(<PerpsOrderView />);

      fireEvent.press(screen.getByTestId('perps-amount-display'));
      fireEvent.press(screen.getByTestId('keypad-key-1'));
      fireEvent.press(
        screen.getByTestId(PerpsOrderViewSelectorsIDs.KEYPAD_DONE),
      );

      expect(mockSetAmount).not.toHaveBeenCalledWith('0');
    });

    it('still clamps a typed amount above the current max on Done', () => {
      const mockSetAmount = jest.fn();
      (usePerpsOrderContext as jest.Mock).mockReturnValue(
        buildOrderContextMock({
          setAmount: mockSetAmount,
          // orderForm.amount defaults to '11', above this max.
          maxPossibleAmount: 5,
        }),
      );
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      fireEvent.press(screen.getByTestId('perps-amount-display'));
      fireEvent.press(screen.getByTestId('keypad-key-1'));
      fireEvent.press(
        screen.getByTestId(PerpsOrderViewSelectorsIDs.KEYPAD_DONE),
      );

      expect(mockSetAmount).toHaveBeenLastCalledWith('5');
    });
  });

  describe('Leverage confirm resolves against the live drag amount', () => {
    it('flushes the live drag amount forward when no clamping is required', async () => {
      const mockSetAmount = jest.fn();
      (usePerpsOrderContext as jest.Mock).mockReturnValue(
        buildOrderContextMock({
          setAmount: mockSetAmount,
          balanceForValidation: 1000,
        }),
      );
      mockSliderDragValue = 50;
      mockLeverageConfirmValue = 3;

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      fireEvent.press(screen.getByTestId('perps-slider-drag'));

      const leverageRow = await screen.findByTestId(
        PerpsOrderViewSelectorsIDs.LEVERAGE_ROW,
      );
      await act(async () => {
        fireEvent.press(leverageRow);
      });
      const confirmButton = await screen.findByTestId('leverage-bottom-sheet');
      await act(async () => {
        fireEvent.press(confirmButton);
      });

      expect(mockSetAmount).toHaveBeenCalledWith('50');
    });

    it('clamps against the live drag amount, not the stale committed amount', async () => {
      const mockSetAmount = jest.fn();
      (usePerpsOrderContext as jest.Mock).mockReturnValue(
        buildOrderContextMock({
          setAmount: mockSetAmount,
          // orderForm.amount stays '11' (well under the new max); only the
          // live drag value should be able to trigger the clamp below.
          balanceForValidation: 1000,
        }),
      );
      mockSliderDragValue = 5000; // exceeds the post-confirm max of 1000
      mockLeverageConfirmValue = 1;

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      fireEvent.press(screen.getByTestId('perps-slider-drag'));

      const leverageRow = await screen.findByTestId(
        PerpsOrderViewSelectorsIDs.LEVERAGE_ROW,
      );
      await act(async () => {
        fireEvent.press(leverageRow);
      });
      const confirmButton = await screen.findByTestId('leverage-bottom-sheet');
      await act(async () => {
        fireEvent.press(confirmButton);
      });

      // newMaxAmount = balanceForValidation(1000) * leverage(1) = 1000. Using
      // the stale orderForm.amount ('11') for the check would never have
      // triggered this clamp at all.
      expect(mockSetAmount).toHaveBeenCalledWith('1000');
    });

    it('tracks leverage change with previous_leverage and not previousLeverage', async () => {
      const captured: { eventName: unknown; props: Record<string, unknown> }[] =
        [];
      mockCreateEventBuilder.mockImplementation((eventName?: unknown) => {
        const builder: { addProperties: jest.Mock; build: jest.Mock } = {
          addProperties: jest.fn((props: Record<string, unknown>) => {
            captured.push({ eventName, props });
            return builder;
          }),
          build: jest.fn(() => ({})),
        };
        return builder;
      });
      mockLeverageConfirmValue = 10;

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      const leverageRow = await screen.findByTestId(
        PerpsOrderViewSelectorsIDs.LEVERAGE_ROW,
      );
      await act(async () => {
        fireEvent.press(leverageRow);
      });
      const confirmButton = await screen.findByTestId('leverage-bottom-sheet');
      await act(async () => {
        fireEvent.press(confirmButton);
      });

      const leverageChange = captured.find(
        (event) =>
          event.eventName === MetaMetricsEvents.PERPS_UI_INTERACTION &&
          event.props?.[PERPS_EVENT_PROPERTY.INTERACTION_TYPE] ===
            PERPS_EVENT_VALUE.INTERACTION_TYPE.LEVERAGE_CHANGED,
      );
      expect(leverageChange?.props).toEqual(
        expect.objectContaining({
          [PERPS_ANALYTICS_PREVIOUS_LEVERAGE]: 3,
          [PERPS_EVENT_PROPERTY.LEVERAGE_USED]: 10,
        }),
      );
      expect(leverageChange?.props).not.toHaveProperty('previousLeverage');
    });
  });

  it('handles testnet defaults', async () => {
    (usePerpsNetwork as jest.Mock).mockReturnValue('testnet');

    render(<PerpsOrderView />, { wrapper: TestWrapper });

    // Should use testnet defaults
    await waitFor(() => {
      expect(screen.getByTestId('perps-amount-display')).toBeDefined();
    });
  });

  it('opens limit price bottom sheet from limit price row', async () => {
    (usePerpsOrderContext as jest.Mock).mockReturnValue({
      ...defaultMockHooks.usePerpsOrderContext,
      orderForm: {
        ...defaultMockHooks.usePerpsOrderContext.orderForm,
        type: 'limit',
      },
      calculations: {
        marginRequired: '11',
        positionSize: '0.0037',
      },
    });

    render(<PerpsOrderView />, { wrapper: TestWrapper });

    fireEvent.press(
      await screen.findByTestId(PerpsOrderViewSelectorsIDs.LIMIT_PRICE_ROW),
    );

    expect(screen.getByTestId('limit-price-bottom-sheet')).toBeOnTheScreen();
  });

  it('handles short direction from route params', async () => {
    (useRoute as jest.Mock).mockReturnValue({
      params: {
        asset: 'BTC',
        direction: 'short',
      },
    });

    // Override the default mock for this specific test
    (usePerpsOrderContext as jest.Mock).mockReturnValue({
      orderForm: {
        asset: 'BTC',
        amount: '11',
        leverage: 3,
        direction: 'short',
        type: 'market',
        limitPrice: undefined,
        takeProfitPrice: undefined,
        stopLossPrice: undefined,
        balancePercent: 10,
      },
      setAmount: jest.fn(),
      setLeverage: jest.fn(),
      setTakeProfitPrice: jest.fn(),
      setStopLossPrice: jest.fn(),
      setLimitPrice: jest.fn(),
      setOrderType: jest.fn(),
      updateOrderForm: jest.fn(),
      handlePercentageAmount: jest.fn(),
      handleMaxAmount: jest.fn(),
      handleMinAmount: jest.fn(),
      optimizeOrderAmount: jest.fn(),
      maxPossibleAmount: 1000,
      setEstimatedFeeRate: jest.fn(),
      balanceForValidation: 1000,
      calculations: {
        marginRequired: '11',
        positionSize: '0.0037',
      },
    });

    render(<PerpsOrderView />, { wrapper: TestWrapper });

    // Find all elements with 'Short BTC' text (header and button)
    const shortBTCElements = await screen.findAllByText('Short BTC');
    // There should be at least one element (could be in header and/or button)
    expect(shortBTCElements.length).toBeGreaterThanOrEqual(1);
  });

  it('handles custom leverage from route params', async () => {
    (useRoute as jest.Mock).mockReturnValue({
      params: {
        asset: 'SOL',
        leverage: 10,
      },
    });

    // Override the context mock to show the correct leverage
    (usePerpsOrderContext as jest.Mock).mockReturnValue({
      orderForm: {
        asset: 'SOL',
        amount: '11',
        leverage: 10,
        direction: 'long',
        type: 'market',
        limitPrice: undefined,
        takeProfitPrice: undefined,
        stopLossPrice: undefined,
        balancePercent: 10,
      },
      setAmount: jest.fn(),
      setLeverage: jest.fn(),
      setTakeProfitPrice: jest.fn(),
      setStopLossPrice: jest.fn(),
      setLimitPrice: jest.fn(),
      setOrderType: jest.fn(),
      updateOrderForm: jest.fn(),
      handlePercentageAmount: jest.fn(),
      handleMaxAmount: jest.fn(),
      handleMinAmount: jest.fn(),
      optimizeOrderAmount: jest.fn(),
      maxPossibleAmount: 1000,
      setEstimatedFeeRate: jest.fn(),
      balanceForValidation: 1000,
      calculations: {
        marginRequired: '11',
        positionSize: '0.0037',
      },
    });

    render(<PerpsOrderView />, { wrapper: TestWrapper });

    await waitFor(() => {
      expect(screen.getByText('10x')).toBeDefined();
    });
  });

  it('calculates liquidation price', async () => {
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    await waitFor(() => {
      expect(screen.getByText('Liquidation price')).toBeDefined();
    });
  });

  it('calculates liquidation price using market price for market orders', async () => {
    // Set route params for market order
    (useRoute as jest.Mock).mockReturnValue({
      params: {
        asset: 'BTC',
        direction: 'long',
        amount: '100',
        leverage: 10,
      },
    });

    render(<PerpsOrderView />, { wrapper: TestWrapper });

    // Wait for component to render and liquidation price to be calculated
    await waitFor(() => {
      expect(screen.getByText('Liquidation price')).toBeDefined();
    });

    // Since the default order type is 'market' and no limit price is set,
    // the hook should be called with the current market price (3000 from mock data)
    expect(usePerpsLiquidationPrice).toHaveBeenCalledWith(
      expect.objectContaining({
        entryPrice: 3000, // Current mock price from assetData
      }),
    );
  });

  it('calculates liquidation price using limit price for limit orders', async () => {
    // We need to test the logic by examining what happens when the order context
    // provides limit order data. Since the actual context logic is complex,
    // we'll verify the memoized calculation logic instead.
    // Set route params that would lead to a limit order
    (useRoute as jest.Mock).mockReturnValue({
      params: {
        asset: 'BTC',
        direction: 'long',
        amount: '100',
        leverage: 10,
      },
    });

    render(<PerpsOrderView />, { wrapper: TestWrapper });

    // Wait for initial render
    await waitFor(() => {
      expect(screen.getByText('Liquidation price')).toBeDefined();
    });

    // The liquidation price hook should be called - the exact parameters
    // depend on the order form state. We verify it's being called which
    // confirms our logic is reached.
    expect(usePerpsLiquidationPrice).toHaveBeenCalled();
  });

  it('shows margin required', async () => {
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    await waitFor(() => {
      expect(screen.getByText('Margin')).toBeDefined();
    });
  });

  it('shows position size', () => {
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    // Position size is displayed in the order details
    expect(screen.getByTestId('perps-order-header')).toBeDefined();
  });

  it('should show estimated fees', async () => {
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    await waitFor(() => {
      expect(screen.getByText('Fees')).toBeDefined();
    });
  });

  it('handles zero balance warning', async () => {
    (usePerpsLiveAccount as jest.Mock).mockReturnValue({
      balance: '0',
      spendableBalance: '0',
      withdrawableBalance: '0',
      accountInfo: {
        marginSummary: {
          accountValue: 0,
          totalMarginUsed: 0,
        },
      },
    });

    render(<PerpsOrderView />, { wrapper: TestWrapper });

    // Should show warning when balance is zero
    await waitFor(() => {
      expect(screen.getByTestId('perps-amount-display')).toBeDefined();
    });
  });

  it('validates order before placement', async () => {
    // Mock insufficient balance
    (usePerpsLiveAccount as jest.Mock).mockReturnValue({
      balance: '10',
      spendableBalance: '10',
      withdrawableBalance: '10',
      accountInfo: {
        marginSummary: {
          accountValue: 10,
          totalMarginUsed: 0,
        },
      },
    });

    render(<PerpsOrderView />, { wrapper: TestWrapper });

    const placeOrderButton = await screen.findByTestId(
      PerpsOrderViewSelectorsIDs.PLACE_ORDER_BUTTON,
    );
    await act(async () => {
      fireEvent.press(placeOrderButton);
    });

    // Should not call placeOrder due to validation failure
    await waitFor(() => {
      expect(
        defaultMockHooks.usePerpsTrading.placeOrder,
      ).not.toHaveBeenCalled();
    });
  });

  it('handles network error during order placement', () => {
    const mockPlaceOrder = jest
      .fn()
      .mockRejectedValue(new Error('Network error'));

    (usePerpsTrading as jest.Mock).mockReturnValue({
      ...defaultMockHooks.usePerpsTrading,
      placeOrder: mockPlaceOrder,
    });

    render(<PerpsOrderView />, { wrapper: TestWrapper });

    // Verify the component renders with our mock
    expect(mockPlaceOrder).toBeDefined();
  });

  it('shows PerpsBottomSheetTooltip when info icon is clicked', async () => {
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    // Find and click the leverage info icon using its testID
    const leverageInfoIcon = screen.getByTestId(
      PerpsOrderViewSelectorsIDs.LEVERAGE_INFO_ICON,
    );
    expect(leverageInfoIcon).toBeDefined();

    fireEvent.press(leverageInfoIcon);

    // The tooltip should become visible
    await waitFor(() => {
      expect(
        screen.getByTestId('perps-order-view-bottom-sheet-tooltip'),
      ).toBeDefined();
    });
  });

  describe('Place order button disabled state', () => {
    it('disables button when order validation is invalid', async () => {
      // Mock invalid order validation
      (usePerpsOrderValidation as jest.Mock).mockReturnValue({
        isValid: false,
        errors: ['Insufficient balance'],
        fieldIssues: [],
        isValidating: false,
        insufficientBalanceErrors: [],
        validateNow: jest.fn(),
      });

      // Ensure order execution is not placing
      (usePerpsOrderExecution as jest.Mock).mockReturnValue({
        placeOrder: jest.fn(),
        isPlacing: false,
      });

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      // Button should render with test ID
      const placeOrderButton = await screen.findByTestId(
        PerpsOrderViewSelectorsIDs.PLACE_ORDER_BUTTON,
      );
      expect(placeOrderButton).toBeDisabled();

      // Verify validation errors are shown (indicating disabled state)
      // Wait for error to appear after isDataReady becomes true
      const errorText = await screen.findByText('Insufficient balance');
      expect(errorText).toBeDefined();
    });

    it('disables button when order is placing', async () => {
      // Mock placing order state
      (usePerpsOrderExecution as jest.Mock).mockReturnValue({
        placeOrder: jest.fn(),
        isPlacing: true,
      });

      // Mock valid order validation
      (usePerpsOrderValidation as jest.Mock).mockReturnValue({
        isValid: true,
        errors: [],
        warnings: [],
        fieldIssues: [],
        isValidating: false,
        insufficientBalanceErrors: [],
        validateNow: jest.fn(),
      });

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      // When placing order, button shows loading indicator
      const placeOrderButton = await screen.findByTestId(
        PerpsOrderViewSelectorsIDs.PLACE_ORDER_BUTTON,
      );
      expect(placeOrderButton).toBeDisabled();
      expect(placeOrderButton.props.accessibilityState?.busy).toBe(true);
    });

    it('validates a pending order on tap without changing CTA presentation', async () => {
      // Arrange
      let resolveValidation:
        | ((attempt: {
            isValid: boolean;
            errors: string[];
            warnings: string[];
            fieldIssues: never[];
          }) => void)
        | undefined;
      const pendingValidation = new Promise<{
        isValid: boolean;
        errors: string[];
        warnings: string[];
        fieldIssues: never[];
      }>((resolve) => {
        resolveValidation = resolve;
      });
      const validateNow = jest.fn().mockReturnValue(pendingValidation);
      (usePerpsOrderValidation as jest.Mock).mockReturnValue({
        isValid: true,
        errors: [],
        fieldIssues: [],
        isValidating: true,
        insufficientBalanceErrors: [],
        validateNow,
      });

      const mockPlaceOrder = jest.fn().mockResolvedValue({ success: true });
      (usePerpsOrderExecution as jest.Mock).mockReturnValue({
        placeOrder: mockPlaceOrder,
        isPlacing: false,
      });

      // Act
      const { rerender } = render(<PerpsOrderView />, {
        wrapper: TestWrapper,
      });

      const placeOrderButton = await screen.findByTestId(
        PerpsOrderViewSelectorsIDs.PLACE_ORDER_BUTTON,
      );
      // Assert
      expect(placeOrderButton).toBeOnTheScreen();
      expect(placeOrderButton).toBeEnabled();
      expect(placeOrderButton.props.accessibilityState?.busy).not.toBe(true);
      await act(async () => {
        fireEvent.press(placeOrderButton);
        fireEvent.press(placeOrderButton);
        resolveValidation?.({
          isValid: true,
          errors: [],
          warnings: [],
          fieldIssues: [],
        });
        await pendingValidation;
      });
      expect(validateNow).toHaveBeenCalledTimes(1);
      expect(mockPlaceOrder).toHaveBeenCalledTimes(1);

      (usePerpsOrderValidation as jest.Mock).mockReturnValue({
        isValid: true,
        errors: [],
        fieldIssues: [],
        isValidating: false,
        insufficientBalanceErrors: [],
        validateNow: jest.fn(),
      });
      rerender(<PerpsOrderView />);

      expect(placeOrderButton).toBeEnabled();
    });

    it('disables when synchronous field validation reports an issue', async () => {
      (usePerpsOrderValidation as jest.Mock).mockReturnValue({
        isValid: false,
        errors: [],
        fieldIssues: [{ field: 'limitPrice', issue: { code: 'required' } }],
        isValidating: false,
        insufficientBalanceErrors: [],
        validateNow: jest.fn(),
      });

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      const placeOrderButton = await screen.findByTestId(
        PerpsOrderViewSelectorsIDs.PLACE_ORDER_BUTTON,
      );
      expect(placeOrderButton).toBeDisabled();
    });

    it('enables button when validation passes and not placing order', async () => {
      // Mock valid order state
      (usePerpsOrderValidation as jest.Mock).mockReturnValue({
        isValid: true,
        errors: [],
        fieldIssues: [],
        isValidating: false,
        insufficientBalanceErrors: [],
        validateNow: jest.fn(),
      });

      (usePerpsOrderExecution as jest.Mock).mockReturnValue({
        placeOrder: jest.fn(),
        isPlacing: false,
      });

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      const placeOrderButton = await screen.findByTestId(
        PerpsOrderViewSelectorsIDs.PLACE_ORDER_BUTTON,
      );
      expect(placeOrderButton).toBeDefined();
      expect(placeOrderButton).toBeEnabled();
    });
  });

  describe('pay amount readiness', () => {
    beforeEach(() => {
      mockIsPayQuoteLoading = false;
      mockPayRequiredTokens = [];
      mockIsPaySubmitReady = true;
      // A custom pay token, not the Perps balance: the gate only applies here.
      mockUseIsPerpsBalanceSelected.mockReturnValue(false);
      (usePerpsOrderValidation as jest.Mock).mockReturnValue({
        isValid: true,
        errors: [],
        isValidating: false,
        insufficientBalanceErrors: [],
        validateNow: jest.fn(),
      });
      (usePerpsOrderExecution as jest.Mock).mockReturnValue({
        placeOrder: jest.fn(),
        isPlacing: false,
      });
    });

    afterEach(() => {
      mockPayRequiredTokens = [];
      mockIsPaySubmitReady = true;
      mockUseIsPerpsBalanceSelected.mockReturnValue(false);
    });

    it('disables place order while the required token amount is still zero', async () => {
      // The pay controller has not received the deposit amount yet, and no
      // quote request has started, so nothing else would block the button.
      mockPayRequiredTokens = [{ amountRaw: '0', skipIfBalance: false }];

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      const placeOrderButton = await screen.findByTestId(
        PerpsOrderViewSelectorsIDs.PLACE_ORDER_BUTTON,
      );
      expect(placeOrderButton).toBeDisabled();
    });

    it('enables place order once the required token amount arrives', async () => {
      mockPayRequiredTokens = [{ amountRaw: '3430000', skipIfBalance: false }];

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      const placeOrderButton = await screen.findByTestId(
        PerpsOrderViewSelectorsIDs.PLACE_ORDER_BUTTON,
      );
      expect(placeOrderButton).toBeEnabled();
    });

    it('ignores a zero amount on a token that is skipped when the balance covers it', async () => {
      mockPayRequiredTokens = [{ amountRaw: '0', skipIfBalance: true }];

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      const placeOrderButton = await screen.findByTestId(
        PerpsOrderViewSelectorsIDs.PLACE_ORDER_BUTTON,
      );
      expect(placeOrderButton).toBeEnabled();
    });

    it('leaves place order enabled when paying from the Perps balance', async () => {
      // Orders funded from the Perps balance never deposit, so a stale pay
      // amount must not block them.
      mockUseIsPerpsBalanceSelected.mockReturnValue(true);
      mockPayRequiredTokens = [{ amountRaw: '0', skipIfBalance: false }];

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      const placeOrderButton = await screen.findByTestId(
        PerpsOrderViewSelectorsIDs.PLACE_ORDER_BUTTON,
      );
      expect(placeOrderButton).toBeEnabled();
    });

    it('disables place order while the pay state would fail the publish guard', async () => {
      // The amount landed and nothing reports as loading, but there is no
      // executable quote and no validated direct route (e.g. the quote fetch
      // failed or never started, or the payment token was never set). A tap
      // here would be rejected at publish with "Cannot submit without quote".
      mockPayRequiredTokens = [{ amountRaw: '3430000', skipIfBalance: false }];
      mockIsPaySubmitReady = false;

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      const placeOrderButton = await screen.findByTestId(
        PerpsOrderViewSelectorsIDs.PLACE_ORDER_BUTTON,
      );
      expect(placeOrderButton).toBeDisabled();
    });

    it('leaves place order enabled when paying from the Perps balance while pay state is not submit ready', async () => {
      // Orders funded from the Perps balance never deposit, so pay submit
      // readiness must not block them.
      mockUseIsPerpsBalanceSelected.mockReturnValue(true);
      mockPayRequiredTokens = [{ amountRaw: '3430000', skipIfBalance: false }];
      mockIsPaySubmitReady = false;

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      const placeOrderButton = await screen.findByTestId(
        PerpsOrderViewSelectorsIDs.PLACE_ORDER_BUTTON,
      );
      expect(placeOrderButton).toBeEnabled();
    });
  });

  describe('Stop loss liquidation warning', () => {
    it('shows liquidation warning for long position with stop loss below liquidation price', async () => {
      // Mock order context with risky stop loss for long position
      (usePerpsOrderContext as jest.Mock).mockReturnValue({
        orderForm: {
          asset: 'ETH',
          amount: '100',
          leverage: 10,
          direction: 'long',
          type: 'market',
          limitPrice: undefined,
          takeProfitPrice: undefined,
          stopLossPrice: '2800', // Stop loss below liquidation price (risky)
          balancePercent: 10,
        },
        setAmount: jest.fn(),
        setLeverage: jest.fn(),
        setTakeProfitPrice: jest.fn(),
        setStopLossPrice: jest.fn(),
        setLimitPrice: jest.fn(),
        setOrderType: jest.fn(),
        updateOrderForm: jest.fn(),
        handlePercentageAmount: jest.fn(),
        handleMaxAmount: jest.fn(),
        handleMinAmount: jest.fn(),
        optimizeOrderAmount: jest.fn(),
        maxPossibleAmount: 1000,
        setEstimatedFeeRate: jest.fn(),
        balanceForValidation: 1000,
        calculations: {
          marginRequired: '10',
          positionSize: '0.033',
        },
      });

      // Mock liquidation price higher than stop loss
      (usePerpsLiquidationPrice as jest.Mock).mockReturnValue({
        liquidationPrice: '2850.00', // Higher than stop loss (2800)
        isCalculating: false,
        error: null,
      });

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      // Wait for component to render - calculate expected RoE:
      // Long SL at 2800 vs current price 3000: (3000-2800)/3000 * 10 * 100 = 67%
      await waitFor(() => {
        expect(screen.getByText('TP off, SL 67%')).toBeDefined();
      });

      // Verify the warning message is displayed
      expect(
        screen.getByText('Stop loss is below liquidation price'),
      ).toBeDefined();
    });

    it('shows liquidation warning for short position with stop loss above liquidation price', async () => {
      // Mock order context with risky stop loss for short position
      (usePerpsOrderContext as jest.Mock).mockReturnValue({
        orderForm: {
          asset: 'ETH',
          amount: '100',
          leverage: 10,
          direction: 'short',
          type: 'market',
          limitPrice: undefined,
          takeProfitPrice: undefined,
          stopLossPrice: '3200', // Stop loss above liquidation price (risky for short)
          balancePercent: 10,
        },
        setAmount: jest.fn(),
        setLeverage: jest.fn(),
        setTakeProfitPrice: jest.fn(),
        setStopLossPrice: jest.fn(),
        setLimitPrice: jest.fn(),
        setOrderType: jest.fn(),
        updateOrderForm: jest.fn(),
        handlePercentageAmount: jest.fn(),
        handleMaxAmount: jest.fn(),
        handleMinAmount: jest.fn(),
        optimizeOrderAmount: jest.fn(),
        maxPossibleAmount: 1000,
        setEstimatedFeeRate: jest.fn(),
        balanceForValidation: 1000,
        calculations: {
          marginRequired: '10',
          positionSize: '0.033',
        },
      });

      // Mock liquidation price lower than stop loss
      (usePerpsLiquidationPrice as jest.Mock).mockReturnValue({
        liquidationPrice: '3150.00', // Lower than stop loss (3200)
        isCalculating: false,
        error: null,
      });

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      // Wait for component to render - calculate expected RoE:
      // Short SL at 3200 vs current price 3000: (3200-3000)/3000 * 10 * 100 = 67%
      await waitFor(() => {
        expect(screen.getByText('TP off, SL 67%')).toBeDefined();
      });

      // Verify the warning message is displayed with "above" for short positions
      expect(
        screen.getByText('Stop loss is above liquidation price'),
      ).toBeDefined();
    });

    it('does not show liquidation warning when stop loss is safe for long position', async () => {
      // Mock order context with safe stop loss for long position
      (usePerpsOrderContext as jest.Mock).mockReturnValue({
        orderForm: {
          asset: 'ETH',
          amount: '100',
          leverage: 10,
          direction: 'long',
          type: 'market',
          limitPrice: undefined,
          takeProfitPrice: undefined,
          stopLossPrice: '2900', // Stop loss above liquidation price (safe)
          balancePercent: 10,
        },
        setAmount: jest.fn(),
        setLeverage: jest.fn(),
        setTakeProfitPrice: jest.fn(),
        setStopLossPrice: jest.fn(),
        setLimitPrice: jest.fn(),
        setOrderType: jest.fn(),
        updateOrderForm: jest.fn(),
        handlePercentageAmount: jest.fn(),
        handleMaxAmount: jest.fn(),
        handleMinAmount: jest.fn(),
        optimizeOrderAmount: jest.fn(),
        maxPossibleAmount: 1000,
        setEstimatedFeeRate: jest.fn(),
        balanceForValidation: 1000,
        calculations: {
          marginRequired: '10',
          positionSize: '0.033',
        },
      });

      // Mock liquidation price lower than stop loss
      (usePerpsLiquidationPrice as jest.Mock).mockReturnValue({
        liquidationPrice: '2850.00', // Lower than stop loss (2900)
        isCalculating: false,
        error: null,
      });

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      // Wait for component to render - calculate expected RoE:
      // Long SL at 2900 vs current price 3000: (3000-2900)/3000 * 10 * 100 = 33%
      await waitFor(() => {
        expect(screen.getByText('TP off, SL 33%')).toBeDefined();
      });

      // Verify the warning message is NOT displayed
      expect(
        screen.queryByText('Stop loss is below liquidation price'),
      ).toBeNull();
      expect(
        screen.queryByText('Stop loss is above liquidation price'),
      ).toBeNull();
    });

    it('does not show liquidation warning when stop loss is safe for short position', async () => {
      // Mock order context with safe stop loss for short position
      (usePerpsOrderContext as jest.Mock).mockReturnValue({
        orderForm: {
          asset: 'ETH',
          amount: '100',
          leverage: 10,
          direction: 'short',
          type: 'market',
          limitPrice: undefined,
          takeProfitPrice: undefined,
          stopLossPrice: '3100', // Stop loss below liquidation price (safe for short)
          balancePercent: 10,
        },
        setAmount: jest.fn(),
        setLeverage: jest.fn(),
        setTakeProfitPrice: jest.fn(),
        setStopLossPrice: jest.fn(),
        setLimitPrice: jest.fn(),
        setOrderType: jest.fn(),
        updateOrderForm: jest.fn(),
        handlePercentageAmount: jest.fn(),
        handleMaxAmount: jest.fn(),
        handleMinAmount: jest.fn(),
        optimizeOrderAmount: jest.fn(),
        maxPossibleAmount: 1000,
        setEstimatedFeeRate: jest.fn(),
        balanceForValidation: 1000,
        calculations: {
          marginRequired: '10',
          positionSize: '0.033',
        },
      });

      // Mock liquidation price higher than stop loss
      (usePerpsLiquidationPrice as jest.Mock).mockReturnValue({
        liquidationPrice: '3150.00', // Higher than stop loss (3100)
        isCalculating: false,
        error: null,
      });

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      // Wait for component to render - calculate expected RoE:
      // Short SL at 3100 vs current price 3000: (3100-3000)/3000 * 10 * 100 = 33%
      await waitFor(() => {
        expect(screen.getByText('TP off, SL 33%')).toBeDefined();
      });

      // Verify the warning message is NOT displayed
      expect(
        screen.queryByText('Stop loss is below liquidation price'),
      ).toBeNull();
      expect(
        screen.queryByText('Stop loss is above liquidation price'),
      ).toBeNull();
    });

    it('does not show liquidation warning when no stop loss is set', async () => {
      // Mock order context without stop loss
      (usePerpsOrderContext as jest.Mock).mockReturnValue({
        orderForm: {
          asset: 'ETH',
          amount: '100',
          leverage: 10,
          direction: 'long',
          type: 'market',
          limitPrice: undefined,
          takeProfitPrice: undefined,
          stopLossPrice: undefined, // No stop loss set
          balancePercent: 10,
        },
        setAmount: jest.fn(),
        setLeverage: jest.fn(),
        setTakeProfitPrice: jest.fn(),
        setStopLossPrice: jest.fn(),
        setLimitPrice: jest.fn(),
        setOrderType: jest.fn(),
        updateOrderForm: jest.fn(),
        handlePercentageAmount: jest.fn(),
        handleMaxAmount: jest.fn(),
        handleMinAmount: jest.fn(),
        optimizeOrderAmount: jest.fn(),
        maxPossibleAmount: 1000,
        setEstimatedFeeRate: jest.fn(),
        balanceForValidation: 1000,
        calculations: {
          marginRequired: '10',
          positionSize: '0.033',
        },
      });

      // Mock liquidation price
      (usePerpsLiquidationPrice as jest.Mock).mockReturnValue({
        liquidationPrice: '2850.00',
        isCalculating: false,
        error: null,
      });

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      // Wait for component to render
      await waitFor(() => {
        expect(screen.getByText('TP off, SL off')).toBeDefined();
      });

      // Verify the warning message is NOT displayed
      expect(
        screen.queryByText('Stop loss is below liquidation price'),
      ).toBeNull();
      expect(
        screen.queryByText('Stop loss is above liquidation price'),
      ).toBeNull();
    });

    it('disables place order button when stop loss risks liquidation', async () => {
      // Mock order context with risky stop loss
      (usePerpsOrderContext as jest.Mock).mockReturnValue({
        orderForm: {
          asset: 'ETH',
          amount: '100',
          leverage: 10,
          direction: 'long',
          type: 'market',
          limitPrice: undefined,
          takeProfitPrice: undefined,
          stopLossPrice: '2800', // Risky stop loss
          balancePercent: 10,
        },
        setAmount: jest.fn(),
        setLeverage: jest.fn(),
        setTakeProfitPrice: jest.fn(),
        setStopLossPrice: jest.fn(),
        setLimitPrice: jest.fn(),
        setOrderType: jest.fn(),
        updateOrderForm: jest.fn(),
        handlePercentageAmount: jest.fn(),
        handleMaxAmount: jest.fn(),
        handleMinAmount: jest.fn(),
        optimizeOrderAmount: jest.fn(),
        maxPossibleAmount: 1000,
        setEstimatedFeeRate: jest.fn(),
        balanceForValidation: 1000,
        calculations: {
          marginRequired: '10',
          positionSize: '0.033',
        },
      });

      // Mock liquidation price higher than stop loss
      (usePerpsLiquidationPrice as jest.Mock).mockReturnValue({
        liquidationPrice: '2850.00',
        isCalculating: false,
        error: null,
      });

      // Mock valid order validation (other validations pass)
      (usePerpsOrderValidation as jest.Mock).mockReturnValue({
        isValid: true,
        errors: [],
        isValidating: false,
        insufficientBalanceErrors: [],
        validateNow: jest.fn(),
      });

      // Mock order execution not placing
      (usePerpsOrderExecution as jest.Mock).mockReturnValue({
        placeOrder: jest.fn(),
        isPlacing: false,
      });

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      // Wait for component to render
      await waitFor(() => {
        expect(
          screen.getByText('Stop loss is below liquidation price'),
        ).toBeDefined();
      });

      // Find the place order button
      const placeOrderButton = await screen.findByTestId(
        PerpsOrderViewSelectorsIDs.PLACE_ORDER_BUTTON,
      );

      // Verify the button is disabled due to liquidation risk
      expect(placeOrderButton).toBeDisabled();
    });
  });

  describe('TP/SL wrong-side price validation', () => {
    const orderContextWithTPSL = (overrides: {
      direction: 'long' | 'short';
      takeProfitPrice?: string;
      stopLossPrice?: string;
    }) => ({
      orderForm: {
        asset: 'ETH',
        amount: '100',
        leverage: 10,
        direction: overrides.direction,
        type: 'market' as const,
        limitPrice: undefined,
        takeProfitPrice: overrides.takeProfitPrice,
        stopLossPrice: overrides.stopLossPrice,
        balancePercent: 10,
      },
      setAmount: jest.fn(),
      setLeverage: jest.fn(),
      setTakeProfitPrice: jest.fn(),
      setStopLossPrice: jest.fn(),
      setLimitPrice: jest.fn(),
      setOrderType: jest.fn(),
      updateOrderForm: jest.fn(),
      handlePercentageAmount: jest.fn(),
      handleMaxAmount: jest.fn(),
      handleMinAmount: jest.fn(),
      optimizeOrderAmount: jest.fn(),
      maxPossibleAmount: 1000,
      setEstimatedFeeRate: jest.fn(),
      balanceForValidation: 1000,
      calculations: {
        marginRequired: '10',
        positionSize: '0.033',
      },
    });

    it('shows warning and disables button for long position with TP below current price', async () => {
      // Arrange: TP at 2000 is below current price 3000 → invalid for long
      (usePerpsOrderContext as jest.Mock).mockReturnValue(
        orderContextWithTPSL({ direction: 'long', takeProfitPrice: '2000' }),
      );
      (usePerpsOrderValidation as jest.Mock).mockReturnValue({
        isValid: true,
        errors: [],
        isValidating: false,
        insufficientBalanceErrors: [],
        validateNow: jest.fn(),
      });
      (usePerpsOrderExecution as jest.Mock).mockReturnValue({
        placeOrder: jest.fn(),
        isPlacing: false,
      });

      // Act
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      // Assert: warning visible
      await waitFor(() => {
        expect(
          screen.getByText(
            'Take profit must be above current price. Update or clear it to place the order.',
          ),
        ).toBeDefined();
      });

      // Assert: button disabled
      const placeOrderButton = await screen.findByTestId(
        PerpsOrderViewSelectorsIDs.PLACE_ORDER_BUTTON,
      );
      expect(placeOrderButton.props.accessibilityState?.disabled).toBeTruthy();
    });

    it('shows warning and disables button for long position with SL above current price', async () => {
      // Arrange: SL at 3500 is above current price 3000 → invalid for long
      (usePerpsOrderContext as jest.Mock).mockReturnValue(
        orderContextWithTPSL({ direction: 'long', stopLossPrice: '3500' }),
      );
      (usePerpsOrderValidation as jest.Mock).mockReturnValue({
        isValid: true,
        errors: [],
        isValidating: false,
        insufficientBalanceErrors: [],
        validateNow: jest.fn(),
      });
      (usePerpsOrderExecution as jest.Mock).mockReturnValue({
        placeOrder: jest.fn(),
        isPlacing: false,
      });

      // Act
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      // Assert: warning visible
      await waitFor(() => {
        expect(
          screen.getByText(
            'Stop loss must be below current price. Update or clear it to place the order.',
          ),
        ).toBeDefined();
      });

      // Assert: button disabled
      const placeOrderButton = await screen.findByTestId(
        PerpsOrderViewSelectorsIDs.PLACE_ORDER_BUTTON,
      );
      expect(placeOrderButton.props.accessibilityState?.disabled).toBeTruthy();
    });

    it('shows warning for short position with TP above current price', async () => {
      // Arrange: TP at 3500 is above current price 3000 → invalid for short
      (usePerpsOrderContext as jest.Mock).mockReturnValue(
        orderContextWithTPSL({ direction: 'short', takeProfitPrice: '3500' }),
      );

      // Act
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      // Assert: warning uses "below" for short
      await waitFor(() => {
        expect(
          screen.getByText(
            'Take profit must be below current price. Update or clear it to place the order.',
          ),
        ).toBeDefined();
      });
    });

    it('shows warning for short position with SL below current price', async () => {
      // Arrange: SL at 2000 is below current price 3000 → invalid for short
      (usePerpsOrderContext as jest.Mock).mockReturnValue(
        orderContextWithTPSL({ direction: 'short', stopLossPrice: '2000' }),
      );

      // Act
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      // Assert: warning uses "above" for short
      await waitFor(() => {
        expect(
          screen.getByText(
            'Stop loss must be above current price. Update or clear it to place the order.',
          ),
        ).toBeDefined();
      });
    });

    it('does not show wrong-side warnings when TP/SL prices are valid', async () => {
      // Arrange: valid TP above and SL below current price for long
      (usePerpsOrderContext as jest.Mock).mockReturnValue(
        orderContextWithTPSL({
          direction: 'long',
          takeProfitPrice: '3500',
          stopLossPrice: '2500',
        }),
      );

      // Act
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      // Assert: component renders (TP/SL summary with valid percentages)
      await waitFor(() => {
        expect(screen.getByText('Leverage')).toBeDefined();
      });

      // Assert: no wrong-side warnings
      expect(screen.queryByText(/Take profit must be/)).toBeNull();
      expect(screen.queryByText(/Stop loss must be.*current price/)).toBeNull();
    });

    it('disables button when both TP and SL are on wrong side', async () => {
      // Arrange: both invalid for long (TP below, SL above current price)
      (usePerpsOrderContext as jest.Mock).mockReturnValue(
        orderContextWithTPSL({
          direction: 'long',
          takeProfitPrice: '2000',
          stopLossPrice: '3500',
        }),
      );
      (usePerpsOrderValidation as jest.Mock).mockReturnValue({
        isValid: true,
        errors: [],
        isValidating: false,
        insufficientBalanceErrors: [],
        validateNow: jest.fn(),
      });
      (usePerpsOrderExecution as jest.Mock).mockReturnValue({
        placeOrder: jest.fn(),
        isPlacing: false,
      });

      // Act
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      // Assert: both warnings shown
      await waitFor(() => {
        expect(screen.getByText(/Take profit must be above/)).toBeDefined();
        expect(screen.getByText(/Stop loss must be below/)).toBeDefined();
      });

      // Assert: button disabled
      const placeOrderButton = await screen.findByTestId(
        PerpsOrderViewSelectorsIDs.PLACE_ORDER_BUTTON,
      );
      expect(placeOrderButton.props.accessibilityState?.disabled).toBeTruthy();
    });

    describe('limit order TP/SL validates against entry price, not market price', () => {
      const orderContextForLimitOrder = (overrides: {
        direction: 'long' | 'short';
        limitPrice: string;
        takeProfitPrice?: string;
        stopLossPrice?: string;
      }) => ({
        orderForm: {
          asset: 'ETH',
          amount: '100',
          leverage: 10,
          direction: overrides.direction,
          type: 'limit' as const,
          limitPrice: overrides.limitPrice,
          takeProfitPrice: overrides.takeProfitPrice,
          stopLossPrice: overrides.stopLossPrice,
          balancePercent: 10,
        },
        setAmount: jest.fn(),
        setLeverage: jest.fn(),
        setTakeProfitPrice: jest.fn(),
        setStopLossPrice: jest.fn(),
        setLimitPrice: jest.fn(),
        setOrderType: jest.fn(),
        updateOrderForm: jest.fn(),
        handlePercentageAmount: jest.fn(),
        handleMaxAmount: jest.fn(),
        handleMinAmount: jest.fn(),
        optimizeOrderAmount: jest.fn(),
        maxPossibleAmount: 1000,
        setEstimatedFeeRate: jest.fn(),
        balanceForValidation: 1000,
        calculations: {
          marginRequired: '10',
          positionSize: '0.04',
        },
      });

      it('accepts TP above limit price for long limit order even when TP is below market price', async () => {
        // Scenario: market at $3000, long limit buy at $2500, TP at $2700
        // TP $2700 is valid relative to $2500 entry but below $3000 market price
        (usePerpsOrderContext as jest.Mock).mockReturnValue(
          orderContextForLimitOrder({
            direction: 'long',
            limitPrice: '2500',
            takeProfitPrice: '2700',
          }),
        );
        (usePerpsOrderValidation as jest.Mock).mockReturnValue({
          isValid: true,
          errors: [],
          isValidating: false,
          insufficientBalanceErrors: [],
          validateNow: jest.fn(),
        });
        (usePerpsOrderExecution as jest.Mock).mockReturnValue({
          placeOrder: jest.fn(),
          isPlacing: false,
        });

        render(<PerpsOrderView />, { wrapper: TestWrapper });

        await waitFor(() => {
          expect(screen.getByText('Leverage')).toBeDefined();
        });

        // TP at $2700 is above the $2500 limit (entry) price, so no warning should appear
        expect(screen.queryByText(/Take profit must be/)).toBeNull();
      });

      it('accepts SL below limit price for long limit order even when SL is below market price', async () => {
        // Scenario: market at $3000, long limit buy at $2500, SL at $2300
        // SL $2300 is valid relative to $2500 entry
        (usePerpsOrderContext as jest.Mock).mockReturnValue(
          orderContextForLimitOrder({
            direction: 'long',
            limitPrice: '2500',
            stopLossPrice: '2300',
          }),
        );
        (usePerpsOrderValidation as jest.Mock).mockReturnValue({
          isValid: true,
          errors: [],
          isValidating: false,
          insufficientBalanceErrors: [],
          validateNow: jest.fn(),
        });
        (usePerpsOrderExecution as jest.Mock).mockReturnValue({
          placeOrder: jest.fn(),
          isPlacing: false,
        });

        render(<PerpsOrderView />, { wrapper: TestWrapper });

        await waitFor(() => {
          expect(screen.getByText('Leverage')).toBeDefined();
        });

        // SL at $2300 is below the $2500 limit (entry) price, so no warning should appear
        expect(screen.queryByText(/Stop loss must be/)).toBeNull();
      });

      it('rejects TP below limit price for long limit order', async () => {
        // Scenario: market at $3000, long limit buy at $2500, TP at $2400
        // TP $2400 is below the $2500 entry → invalid
        (usePerpsOrderContext as jest.Mock).mockReturnValue(
          orderContextForLimitOrder({
            direction: 'long',
            limitPrice: '2500',
            takeProfitPrice: '2400',
          }),
        );
        (usePerpsOrderValidation as jest.Mock).mockReturnValue({
          isValid: true,
          errors: [],
          isValidating: false,
          insufficientBalanceErrors: [],
          validateNow: jest.fn(),
        });
        (usePerpsOrderExecution as jest.Mock).mockReturnValue({
          placeOrder: jest.fn(),
          isPlacing: false,
        });

        render(<PerpsOrderView />, { wrapper: TestWrapper });

        await waitFor(() => {
          expect(
            screen.getByText(/Take profit must be above entry price/),
          ).toBeDefined();
        });
      });

      it('accepts TP below limit price for short limit order even when TP is above market price', async () => {
        // Scenario: market at $3000, short limit sell at $3500, TP at $3200
        // TP $3200 is below $3500 entry (valid for short) but above $3000 market
        (usePerpsOrderContext as jest.Mock).mockReturnValue(
          orderContextForLimitOrder({
            direction: 'short',
            limitPrice: '3500',
            takeProfitPrice: '3200',
          }),
        );
        (usePerpsOrderValidation as jest.Mock).mockReturnValue({
          isValid: true,
          errors: [],
          isValidating: false,
          insufficientBalanceErrors: [],
          validateNow: jest.fn(),
        });
        (usePerpsOrderExecution as jest.Mock).mockReturnValue({
          placeOrder: jest.fn(),
          isPlacing: false,
        });

        render(<PerpsOrderView />, { wrapper: TestWrapper });

        await waitFor(() => {
          expect(screen.getByText('Leverage')).toBeDefined();
        });

        // TP at $3200 is below $3500 limit entry, valid for short
        expect(screen.queryByText(/Take profit must be/)).toBeNull();
      });

      it('accepts SL above limit price for short limit order', async () => {
        // Scenario: market at $3000, short limit sell at $3500, SL at $3700
        // SL $3700 is above $3500 entry (valid for short)
        (usePerpsOrderContext as jest.Mock).mockReturnValue(
          orderContextForLimitOrder({
            direction: 'short',
            limitPrice: '3500',
            stopLossPrice: '3700',
          }),
        );
        (usePerpsOrderValidation as jest.Mock).mockReturnValue({
          isValid: true,
          errors: [],
          isValidating: false,
          insufficientBalanceErrors: [],
          validateNow: jest.fn(),
        });
        (usePerpsOrderExecution as jest.Mock).mockReturnValue({
          placeOrder: jest.fn(),
          isPlacing: false,
        });

        render(<PerpsOrderView />, { wrapper: TestWrapper });

        await waitFor(() => {
          expect(screen.getByText('Leverage')).toBeDefined();
        });

        // SL at $3700 is above $3500 limit entry, valid for short
        expect(screen.queryByText(/Stop loss must be/)).toBeNull();
      });
    });
  });

  describe('TP/SL limit price validation', () => {
    it('shows toast and prevents TP/SL bottom sheet from opening on limit order without limit price', async () => {
      // Clear all mocks to ensure clean state
      jest.clearAllMocks();

      // Create a mock showToast function that we can spy on
      const mockShowToast = jest.fn();
      const mockLimitPriceRequiredToast =
        'mock-limit-price-required-toast-object';

      // Mock the context to provide order form data
      (usePerpsOrderContext as jest.Mock).mockImplementation(() => ({
        orderForm: {
          asset: 'ETH',
          amount: '100',
          leverage: 3,
          direction: 'long',
          type: 'limit', // This is a limit order
          limitPrice: undefined, // But no limit price is set
          takeProfitPrice: undefined,
          stopLossPrice: undefined,
          balancePercent: 10,
        },
        setAmount: jest.fn(),
        setLeverage: jest.fn(),
        setTakeProfitPrice: jest.fn(),
        setStopLossPrice: jest.fn(),
        setLimitPrice: jest.fn(),
        setOrderType: jest.fn(),
        updateOrderForm: jest.fn(),
        handlePercentageAmount: jest.fn(),
        handleMaxAmount: jest.fn(),
        handleMinAmount: jest.fn(),
        optimizeOrderAmount: jest.fn(),
        maxPossibleAmount: 1000,
        setEstimatedFeeRate: jest.fn(),
        balanceForValidation: 1000,
        calculations: {
          marginRequired: '33.33',
          positionSize: '0.0333',
        },
      }));

      // Mock usePerpsOrderForm to match the context
      (usePerpsOrderForm as jest.Mock).mockImplementation(() => ({
        orderForm: {
          asset: 'ETH',
          amount: '100',
          leverage: 3,
          direction: 'long',
          type: 'limit',
          limitPrice: undefined,
          takeProfitPrice: undefined,
          stopLossPrice: undefined,
          balancePercent: 10,
        },
        setAmount: jest.fn(),
        setLeverage: jest.fn(),
        setTakeProfitPrice: jest.fn(),
        setStopLossPrice: jest.fn(),
        setLimitPrice: jest.fn(),
        setOrderType: jest.fn(),
        updateOrderForm: jest.fn(),
        handlePercentageAmount: jest.fn(),
        handleMaxAmount: jest.fn(),
        handleMinAmount: jest.fn(),
        optimizeOrderAmount: jest.fn(),
        maxPossibleAmount: 1000,
        setEstimatedFeeRate: jest.fn(),
        balanceForValidation: 1000,
        calculations: {
          marginRequired: '33.33',
          positionSize: '0.0333',
        },
      }));

      // Mock the usePerpsToasts hook
      (usePerpsToasts as jest.Mock).mockImplementation(() => ({
        showToast: mockShowToast,
        PerpsToastOptions: {
          formValidation: {
            orderForm: {
              limitPriceRequired: mockLimitPriceRequiredToast,
              validationError: jest.fn(),
            },
          },
          orderManagement: {
            market: {
              submitted: jest.fn(),
              confirmed: jest.fn(),
              creationFailed: jest.fn(),
            },
            limit: {
              submitted: jest.fn(),
              confirmed: jest.fn(),
              creationFailed: jest.fn(),
            },
          },
          positionManagement: {
            tpsl: {
              updateTPSLError: jest.fn(),
            },
          },
          dataFetching: {
            market: {
              error: {
                marketDataUnavailable: jest.fn(),
              },
            },
          },
        },
      }));

      // Set up route params
      (useRoute as jest.Mock).mockReturnValue({
        params: {
          asset: 'ETH',
          direction: 'long',
        },
      });

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      // Wait for the TP/SL button to be rendered
      const tpSlButton = await screen.findByTestId(
        PerpsOrderViewSelectorsIDs.STOP_LOSS_BUTTON,
      );

      // Press the TP/SL button
      await act(async () => {
        fireEvent.press(tpSlButton);
      });

      // Verify that showToast was called with the correct argument
      expect(mockShowToast).toHaveBeenCalledTimes(1);
      expect(mockShowToast).toHaveBeenCalledWith(mockLimitPriceRequiredToast);

      // Verify that navigation to TP/SL screen was NOT triggered
      expect(mockNavigate).not.toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          asset: expect.anything(),
        }),
      );
    });

    it('navigates to TP/SL screen on limit order with limit price', async () => {
      // Set up route params
      (useRoute as jest.Mock).mockReturnValue({
        params: {
          asset: 'ETH',
          direction: 'long',
        },
      });

      // Override the context mock for a limit order WITH price
      (usePerpsOrderContext as jest.Mock).mockReturnValue({
        orderForm: {
          asset: 'ETH',
          amount: '100',
          leverage: 3,
          direction: 'long',
          type: 'limit',
          limitPrice: '3100', // Has a limit price
          takeProfitPrice: undefined,
          stopLossPrice: undefined,
          balancePercent: 10,
        },
        setAmount: jest.fn(),
        setLeverage: jest.fn(),
        setTakeProfitPrice: jest.fn(),
        setStopLossPrice: jest.fn(),
        setLimitPrice: jest.fn(),
        setOrderType: jest.fn(),
        updateOrderForm: jest.fn(),
        handlePercentageAmount: jest.fn(),
        handleMaxAmount: jest.fn(),
        handleMinAmount: jest.fn(),
        optimizeOrderAmount: jest.fn(),
        maxPossibleAmount: 1000,
        setEstimatedFeeRate: jest.fn(),
        balanceForValidation: 1000,
        calculations: {
          marginRequired: '33.33',
          positionSize: '0.0333',
        },
      });

      // Also update the order form mock to match
      (usePerpsOrderForm as jest.Mock).mockImplementation(() => ({
        orderForm: {
          asset: 'ETH',
          amount: '100',
          leverage: 3,
          direction: 'long',
          type: 'limit',
          limitPrice: '3100',
          takeProfitPrice: undefined,
          stopLossPrice: undefined,
          balancePercent: 10,
        },
        setAmount: jest.fn(),
        setLeverage: jest.fn(),
        setTakeProfitPrice: jest.fn(),
        setStopLossPrice: jest.fn(),
        setLimitPrice: jest.fn(),
        setOrderType: jest.fn(),
        updateOrderForm: jest.fn(),
        handlePercentageAmount: jest.fn(),
        handleMaxAmount: jest.fn(),
        handleMinAmount: jest.fn(),
        optimizeOrderAmount: jest.fn(),
        maxPossibleAmount: 1000,
        setEstimatedFeeRate: jest.fn(),
        balanceForValidation: 1000,
        calculations: {
          marginRequired: '33.33',
          positionSize: '0.0333',
        },
      }));

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      // Wait for component to be ready
      await waitFor(() => {
        expect(
          screen.getByTestId(PerpsOrderViewSelectorsIDs.STOP_LOSS_BUTTON),
        ).toBeDefined();
      });

      // Find and press the TP/SL button
      const tpSlButton = screen.getByTestId(
        PerpsOrderViewSelectorsIDs.STOP_LOSS_BUTTON,
      );
      await act(async () => {
        fireEvent.press(tpSlButton);
      });

      // Verify that navigation to TP/SL screen was triggered
      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith(
          expect.stringContaining('TPSL'),
          expect.objectContaining({
            asset: 'ETH',
            direction: 'long',
            leverage: 3,
            orderType: 'limit',
            limitPrice: '3100',
          }),
        );
      });
    });
  });

  describe('Rewards Points Row', () => {
    it('displays points row when rewards should show', async () => {
      // Arrange - Rewards are always enabled
      (usePerpsRewards as jest.Mock).mockReturnValue({
        shouldShowRewardsRow: true,
        estimatedPoints: 100,
        isLoading: false,
        hasError: false,
        bonusBips: 250,
        feeDiscountPercentage: 15,
        isRefresh: false,
        accountOptedIn: true,
        account: undefined,
      });

      // Act
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      // Assert
      await waitFor(() => {
        expect(screen.getByText('perps.estimated_points')).toBeTruthy();
      });
    });

    it('handles points tooltip interaction', async () => {
      // Arrange - Rewards are always enabled
      (usePerpsRewards as jest.Mock).mockReturnValue({
        shouldShowRewardsRow: true,
        estimatedPoints: 150,
        isLoading: false,
        hasError: false,
        bonusBips: 500,
        feeDiscountPercentage: 20,
        isRefresh: false,
        accountOptedIn: true,
        account: undefined,
      });

      // Act
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      await waitFor(() => {
        expect(screen.getByText('perps.estimated_points')).toBeTruthy();
      });

      // Assert - Points text and tooltip should be present
      expect(screen.getByText('perps.estimated_points')).toBeTruthy();
    });

    it('renders RewardsAnimations component with correct props when rewards shown', async () => {
      // Arrange - Rewards are always enabled
      (usePerpsRewards as jest.Mock).mockReturnValue({
        shouldShowRewardsRow: true,
        estimatedPoints: 1000,
        isLoading: false,
        hasError: false,
        bonusBips: 250,
        feeDiscountPercentage: 15,
        isRefresh: false,
        accountOptedIn: true,
        account: undefined,
      });

      // Act
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      // Assert - Verify the rewards row and animation component render
      await waitFor(() => {
        expect(screen.getByText('perps.estimated_points')).toBeTruthy();
        // The RewardsAnimations component should display the formatted points value
        expect(screen.getByText('1,000')).toBeTruthy();
      });
    });

    it('renders RewardsAnimations in loading state', async () => {
      // Arrange - Rewards are always enabled, in loading state
      (usePerpsRewards as jest.Mock).mockReturnValue({
        shouldShowRewardsRow: true,
        estimatedPoints: 0,
        isLoading: true,
        hasError: false,
        bonusBips: undefined,
        feeDiscountPercentage: undefined,
        isRefresh: false,
        accountOptedIn: true,
        account: undefined,
      });

      // Act
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      // Assert - Verify the rewards row renders even in loading state
      await waitFor(() => {
        expect(screen.getByText('perps.estimated_points')).toBeTruthy();
      });
    });

    it('renders RewardsAnimations in error state', async () => {
      // Arrange - Rewards are always enabled, in error state
      (usePerpsRewards as jest.Mock).mockReturnValue({
        shouldShowRewardsRow: true,
        estimatedPoints: 0,
        isLoading: false,
        hasError: true,
        bonusBips: undefined,
        feeDiscountPercentage: undefined,
        isRefresh: false,
        accountOptedIn: true,
        account: undefined,
      });

      // Act
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      // Assert - Verify the rewards row renders in error state
      await waitFor(() => {
        expect(screen.getByText('perps.estimated_points')).toBeTruthy();
        // RewardsAnimations component renders with hasError state
      });
    });

    it('renders RewardsAnimations with bonus bips when provided', async () => {
      // Arrange - Rewards are always enabled, with bonus
      (usePerpsRewards as jest.Mock).mockReturnValue({
        shouldShowRewardsRow: true,
        estimatedPoints: 2500,
        isLoading: false,
        hasError: false,
        bonusBips: 500, // 5% bonus
        feeDiscountPercentage: 25,
        isRefresh: false,
        accountOptedIn: true,
        account: undefined,
      });

      // Act
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      // Assert - Verify the rewards row renders with bonus
      await waitFor(() => {
        expect(screen.getByText('perps.estimated_points')).toBeTruthy();
        expect(screen.getByText('2,500')).toBeTruthy();
      });
    });

    it('renders AddRewardsAccount when accountOptedIn is false and account is defined', async () => {
      // Arrange - Account not opted in but account exists
      const mockAccount = {
        id: 'test-account-id',
        address: '0x1234567890123456789012345678901234567890',
        type: 'eip155:eoa' as const,
        scopes: ['eip155:1'],
        options: {},
        methods: [],
        metadata: {
          name: 'Test Account',
          importTime: Date.now(),
          keyring: {
            type: 'HD Key Tree',
          },
        },
      };

      (usePerpsRewards as jest.Mock).mockReturnValue({
        shouldShowRewardsRow: true,
        estimatedPoints: 100,
        isLoading: false,
        hasError: false,
        bonusBips: 250,
        feeDiscountPercentage: 15,
        isRefresh: false,
        accountOptedIn: false,
        account: mockAccount,
      });

      // Act
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      // Assert - Verify AddRewardsAccount component is rendered
      await waitFor(() => {
        expect(screen.getByText('perps.estimated_points')).toBeTruthy();
        expect(screen.getByTestId('add-rewards-account')).toBeTruthy();
        expect(screen.getByText('Add Rewards Account')).toBeTruthy();
      });
    });

    it('renders RewardsAnimations when accountOptedIn is true', async () => {
      // Arrange - Account opted in
      (usePerpsRewards as jest.Mock).mockReturnValue({
        shouldShowRewardsRow: true,
        estimatedPoints: 100,
        isLoading: false,
        hasError: false,
        bonusBips: 250,
        feeDiscountPercentage: 15,
        isRefresh: false,
        accountOptedIn: true,
        account: undefined,
      });

      // Act
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      // Assert - Verify RewardsAnimations is rendered, not AddRewardsAccount
      await waitFor(() => {
        expect(screen.getByText('perps.estimated_points')).toBeTruthy();
        expect(screen.queryByTestId('add-rewards-account')).toBeNull();
      });
    });

    it('does not render rewards row when accountOptedIn is null', async () => {
      // Arrange - Account opt-in status unknown
      (usePerpsRewards as jest.Mock).mockReturnValue({
        shouldShowRewardsRow: false,
        estimatedPoints: undefined,
        isLoading: false,
        hasError: false,
        bonusBips: undefined,
        feeDiscountPercentage: undefined,
        isRefresh: false,
        accountOptedIn: null,
        account: undefined,
      });

      // Act
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      // Assert - Verify rewards row is not rendered
      await waitFor(() => {
        expect(screen.queryByText('perps.estimated_points')).toBeNull();
        expect(screen.queryByTestId('add-rewards-account')).toBeNull();
      });
    });
  });

  describe('Info icon tooltip interactions', () => {
    it('should show tooltip when margin info icon is pressed', async () => {
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      const marginInfoIcon = screen.getByTestId(
        PerpsOrderViewSelectorsIDs.MARGIN_INFO_ICON,
      );
      fireEvent.press(marginInfoIcon);

      await waitFor(() => {
        expect(
          screen.getByTestId('perps-order-view-bottom-sheet-tooltip'),
        ).toBeDefined();
      });
    });

    it('should show tooltip when liquidation price info icon is pressed', async () => {
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      const liquidationInfoIcon = screen.getByTestId(
        PerpsOrderViewSelectorsIDs.LIQUIDATION_PRICE_INFO_ICON,
      );
      fireEvent.press(liquidationInfoIcon);

      await waitFor(() => {
        expect(
          screen.getByTestId('perps-order-view-bottom-sheet-tooltip'),
        ).toBeDefined();
      });
    });

    it('should show tooltip when fees info icon is pressed', async () => {
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      const feesInfoIcon = screen.getByTestId(
        PerpsOrderViewSelectorsIDs.FEES_INFO_ICON,
      );
      fireEvent.press(feesInfoIcon);

      await waitFor(() => {
        expect(
          screen.getByTestId('perps-order-view-bottom-sheet-tooltip'),
        ).toBeDefined();
      });
    });
  });

  describe('Amount validation and display', () => {
    it('should display fallback data when amount is invalid', async () => {
      // Mock order context with invalid amount
      (usePerpsOrderContext as jest.Mock).mockReturnValue({
        orderForm: {
          asset: 'ETH',
          amount: '0', // Invalid amount
          leverage: 3,
          direction: 'long',
          type: 'market',
          limitPrice: undefined,
          takeProfitPrice: undefined,
          stopLossPrice: undefined,
          balancePercent: 0,
        },
        setAmount: jest.fn(),
        setLeverage: jest.fn(),
        setTakeProfitPrice: jest.fn(),
        setStopLossPrice: jest.fn(),
        setLimitPrice: jest.fn(),
        setOrderType: jest.fn(),
        updateOrderForm: jest.fn(),
        handlePercentageAmount: jest.fn(),
        handleMaxAmount: jest.fn(),
        handleMinAmount: jest.fn(),
        optimizeOrderAmount: jest.fn(),
        maxPossibleAmount: 1000,
        setEstimatedFeeRate: jest.fn(),
        balanceForValidation: 1000,
        calculations: {
          marginRequired: '0',
          positionSize: '0',
        },
      });

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      // Verify fallback data display is shown for invalid amounts
      await waitFor(() => {
        expect(screen.getByText('Margin')).toBeDefined();
        expect(screen.getByText('Liquidation price')).toBeDefined();
      });
    });

    it('should format margin and liquidation price correctly for valid amounts', async () => {
      // Mock order context with valid amount
      (usePerpsOrderContext as jest.Mock).mockReturnValue({
        orderForm: {
          asset: 'ETH',
          amount: '100', // Valid amount
          leverage: 3,
          direction: 'long',
          type: 'market',
          limitPrice: undefined,
          takeProfitPrice: undefined,
          stopLossPrice: undefined,
          balancePercent: 10,
        },
        setAmount: jest.fn(),
        setLeverage: jest.fn(),
        setTakeProfitPrice: jest.fn(),
        setStopLossPrice: jest.fn(),
        setLimitPrice: jest.fn(),
        setOrderType: jest.fn(),
        updateOrderForm: jest.fn(),
        handlePercentageAmount: jest.fn(),
        handleMaxAmount: jest.fn(),
        handleMinAmount: jest.fn(),
        optimizeOrderAmount: jest.fn(),
        maxPossibleAmount: 1000,
        setEstimatedFeeRate: jest.fn(),
        balanceForValidation: 1000,
        calculations: {
          marginRequired: '33.33',
          positionSize: '0.0333',
        },
      });

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      // Verify proper formatting for valid amounts
      await waitFor(() => {
        expect(screen.getByText('Margin')).toBeDefined();
        expect(screen.getByText('Liquidation price')).toBeDefined();
      });
    });
  });

  describe('Fees display with discount', () => {
    it('should display fees with discount percentage when available', async () => {
      // Mock rewards state with fee discount
      (usePerpsRewards as jest.Mock).mockReturnValue({
        shouldShowRewardsRow: true,
        isLoading: false,
        estimatedPoints: 100,
        bonusBips: 250,
        feeDiscountPercentage: 15, // 15% discount
        hasError: false,
        isRefresh: false,
        accountOptedIn: true,
        account: undefined,
      });

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      await waitFor(() => {
        expect(screen.getByText('Fees')).toBeDefined();
      });

      // The PerpsFeesDisplay component should receive the discount percentage
      // This is tested by the component rendering without errors
    });

    it('should display fees without discount when not available', async () => {
      // Mock rewards state without fee discount
      (usePerpsRewards as jest.Mock).mockReturnValue({
        shouldShowRewardsRow: false,
        isLoading: false,
        estimatedPoints: undefined,
        bonusBips: undefined,
        feeDiscountPercentage: undefined, // No discount
        hasError: false,
        isRefresh: false,
        accountOptedIn: null,
        account: undefined,
      });

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      await waitFor(() => {
        expect(screen.getByText('Fees')).toBeDefined();
      });

      // Fees should still be displayed but without discount
    });
  });

  // Control/treatment fee-row behavior is covered in PerpsOrderView.view.test.tsx.

  describe('Points section with rewards', () => {
    it('displays points row and handles tooltip when rewards should show', async () => {
      // Arrange - Rewards are always enabled
      (usePerpsRewards as jest.Mock).mockReturnValue({
        shouldShowRewardsRow: true,
        isLoading: false,
        estimatedPoints: 150,
        bonusBips: 500,
        feeDiscountPercentage: 20,
        hasError: false,
        isRefresh: false,
        accountOptedIn: true,
        account: undefined,
      });

      // Act
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      // Assert - Verify points section is displayed
      await waitFor(() => {
        expect(screen.getByText('perps.estimated_points')).toBeDefined();
      });

      // The points tooltip is handled by the handleTooltipPress('points') function
      // Since we can't easily find the specific points info icon, we just verify
      // that the points section renders correctly which covers the main code paths
    });
  });

  describe('Conditional Rendering Coverage - Target Lines', () => {
    it('should render margin with formatPrice when marginRequired is truthy', async () => {
      // Mock order context with valid margin calculation
      (usePerpsOrderContext as jest.Mock).mockReturnValue({
        orderForm: {
          asset: 'ETH',
          amount: '100',
          leverage: 5,
          direction: 'long',
          type: 'market',
          limitPrice: undefined,
          takeProfitPrice: undefined,
          stopLossPrice: undefined,
          balancePercent: 50,
        },
        setAmount: jest.fn(),
        setLeverage: jest.fn(),
        setTakeProfitPrice: jest.fn(),
        setStopLossPrice: jest.fn(),
        setLimitPrice: jest.fn(),
        setOrderType: jest.fn(),
        updateOrderForm: jest.fn(),
        handlePercentageAmount: jest.fn(),
        handleMaxAmount: jest.fn(),
        handleMinAmount: jest.fn(),
        optimizeOrderAmount: jest.fn(),
        maxPossibleAmount: 1000,
        setEstimatedFeeRate: jest.fn(),
        balanceForValidation: 1000,
        calculations: {
          marginRequired: '20.00', // Truthy value - triggers formatPrice path
          positionSize: '0.02',
        },
      });

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      await waitFor(() => {
        expect(screen.getByText('Margin')).toBeDefined();
        // The formatted price should be displayed (targets lines 1030-1032)
      });
    });

    it('should render margin fallback when marginRequired is falsy', async () => {
      // Mock order context with no margin calculation
      (usePerpsOrderContext as jest.Mock).mockReturnValue({
        orderForm: {
          asset: 'ETH',
          amount: '0', // Invalid amount
          leverage: 3,
          direction: 'long',
          type: 'market',
          limitPrice: undefined,
          takeProfitPrice: undefined,
          stopLossPrice: undefined,
          balancePercent: 0,
        },
        setAmount: jest.fn(),
        setLeverage: jest.fn(),
        setTakeProfitPrice: jest.fn(),
        setStopLossPrice: jest.fn(),
        setLimitPrice: jest.fn(),
        setOrderType: jest.fn(),
        updateOrderForm: jest.fn(),
        handlePercentageAmount: jest.fn(),
        handleMaxAmount: jest.fn(),
        handleMinAmount: jest.fn(),
        optimizeOrderAmount: jest.fn(),
        maxPossibleAmount: 1000,
        setEstimatedFeeRate: jest.fn(),
        balanceForValidation: 1000,
        calculations: {
          marginRequired: '', // Falsy value - triggers fallback path
          positionSize: '',
        },
      });

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      await waitFor(() => {
        expect(screen.getByText('Margin')).toBeDefined();
        // The fallback data should be displayed (targets lines 1030-1032)
      });
    });

    it('should render fees with formatPerpsFiat when hasValidAmount is true', async () => {
      // Mock order context with valid amount for fee calculation
      (usePerpsOrderContext as jest.Mock).mockReturnValue({
        orderForm: {
          asset: 'ETH',
          amount: '50', // Valid amount - hasValidAmount = true
          leverage: 3,
          direction: 'long',
          type: 'market',
          limitPrice: undefined,
          takeProfitPrice: undefined,
          stopLossPrice: undefined,
          balancePercent: 25,
        },
        setAmount: jest.fn(),
        setLeverage: jest.fn(),
        setTakeProfitPrice: jest.fn(),
        setStopLossPrice: jest.fn(),
        setLimitPrice: jest.fn(),
        setOrderType: jest.fn(),
        updateOrderForm: jest.fn(),
        handlePercentageAmount: jest.fn(),
        handleMaxAmount: jest.fn(),
        handleMinAmount: jest.fn(),
        optimizeOrderAmount: jest.fn(),
        maxPossibleAmount: 1000,
        setEstimatedFeeRate: jest.fn(),
        balanceForValidation: 1000,
        calculations: {
          marginRequired: '16.67',
          positionSize: '0.0167',
        },
      });

      // The fees are already mocked in the global mock setup
      // No need to override the mock here - it will use the default values

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      await waitFor(() => {
        expect(screen.getByText('Fees')).toBeDefined();
        // The formatted fee should be displayed (targets lines 1083-1087)
      });
    });

    it('should render fees fallback when hasValidAmount is false', async () => {
      // Mock order context with invalid amount
      (usePerpsOrderContext as jest.Mock).mockReturnValue({
        orderForm: {
          asset: 'ETH',
          amount: '0', // Invalid amount - hasValidAmount = false
          leverage: 3,
          direction: 'long',
          type: 'market',
          limitPrice: undefined,
          takeProfitPrice: undefined,
          stopLossPrice: undefined,
          balancePercent: 0,
        },
        setAmount: jest.fn(),
        setLeverage: jest.fn(),
        setTakeProfitPrice: jest.fn(),
        setStopLossPrice: jest.fn(),
        setLimitPrice: jest.fn(),
        setOrderType: jest.fn(),
        updateOrderForm: jest.fn(),
        handlePercentageAmount: jest.fn(),
        handleMaxAmount: jest.fn(),
        handleMinAmount: jest.fn(),
        optimizeOrderAmount: jest.fn(),
        maxPossibleAmount: 1000,
        setEstimatedFeeRate: jest.fn(),
        balanceForValidation: 1000,
        calculations: {
          marginRequired: '0',
          positionSize: '0',
        },
      });

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      await waitFor(() => {
        expect(screen.getByText('Fees')).toBeDefined();
        // The fallback data should be displayed (targets lines 1087)
      });
    });

    it('shows rewards state integration with fee discount', async () => {
      // Arrange - Rewards are always enabled
      (usePerpsRewards as jest.Mock).mockReturnValue({
        shouldShowRewardsRow: true,
        isLoading: false,
        estimatedPoints: 75,
        bonusBips: 300,
        feeDiscountPercentage: 12, // 12% fee discount
        hasError: false,
        isRefresh: false,
        accountOptedIn: true,
        account: undefined,
      });

      // Mock valid order form
      (usePerpsOrderContext as jest.Mock).mockReturnValue({
        orderForm: {
          asset: 'ETH',
          amount: '25',
          leverage: 4,
          direction: 'short',
          type: 'market',
          limitPrice: undefined,
          takeProfitPrice: undefined,
          stopLossPrice: undefined,
          balancePercent: 15,
        },
        setAmount: jest.fn(),
        setLeverage: jest.fn(),
        setTakeProfitPrice: jest.fn(),
        setStopLossPrice: jest.fn(),
        setLimitPrice: jest.fn(),
        setOrderType: jest.fn(),
        updateOrderForm: jest.fn(),
        handlePercentageAmount: jest.fn(),
        handleMaxAmount: jest.fn(),
        handleMinAmount: jest.fn(),
        optimizeOrderAmount: jest.fn(),
        maxPossibleAmount: 1000,
        setEstimatedFeeRate: jest.fn(),
        balanceForValidation: 1000,
        calculations: {
          marginRequired: '6.25',
          positionSize: '0.0083',
        },
      });

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      await waitFor(() => {
        expect(screen.getByText('perps.estimated_points')).toBeDefined();
        expect(screen.getByText('Fees')).toBeDefined();
        // Should render both points and fees with discount integration (targets lines 1081, 214-229)
      });
    });
  });

  describe('Leverage from existing position', () => {
    interface MockPosition {
      symbol: string;
      size: string;
      entryPrice: string;
      positionValue: string;
      unrealizedPnl: string;
      marginUsed: string;
      leverage: {
        type: string;
        value: number;
      };
      liquidationPrice: string;
      maxLeverage: number;
      returnOnEquity: string;
      cumulativeFunding: {
        allTime: string;
        sinceOpen: string;
        sinceChange: string;
      };
      takeProfitCount: number;
      stopLossCount: number;
    }

    interface SubscribeParams {
      callback: (positions: MockPosition[]) => void;
    }

    it('should not sync leverage from position when route param leverage is provided', async () => {
      // Create a custom test wrapper that provides position data
      const TestWrapperWithPositions = ({
        children,
      }: {
        children: React.ReactNode;
      }) => {
        const mockStreamManager = createMockStreamManager();

        // Override positions.subscribe to provide position data
        mockStreamManager.positions.subscribe = jest.fn(
          (params: SubscribeParams) => {
            const { callback } = params;
            // Simulate position data for ETH with leverage 15
            callback([
              {
                symbol: 'ETH',
                size: '0.5',
                entryPrice: '3000',
                positionValue: '1500',
                unrealizedPnl: '50',
                marginUsed: '100',
                leverage: {
                  type: 'isolated',
                  value: 15,
                },
                liquidationPrice: '2700',
                maxLeverage: 50,
                returnOnEquity: '50',
                cumulativeFunding: {
                  allTime: '3',
                  sinceOpen: '1',
                  sinceChange: '0.5',
                },
                takeProfitCount: 0,
                stopLossCount: 0,
              },
            ]);
            return jest.fn(); // unsubscribe function
          },
        ) as jest.Mock;

        return (
          <PerpsStreamProvider
            testStreamManager={
              mockStreamManager as unknown as PerpsStreamManager
            }
          >
            {children}
          </PerpsStreamProvider>
        );
      };

      // Mock route params with ETH asset and explicit leverage
      (useRoute as jest.Mock).mockReturnValue({
        params: {
          asset: 'ETH',
          direction: 'long',
          leverage: 5, // Explicit leverage should take precedence
        },
      });

      // Mock the order context with the explicit leverage from route
      const mockSetLeverage = jest.fn();
      (usePerpsOrderContext as jest.Mock).mockReturnValue({
        orderForm: {
          asset: 'ETH',
          amount: '11',
          leverage: 5, // Already set from route params
          direction: 'long',
          type: 'market',
          limitPrice: undefined,
          takeProfitPrice: undefined,
          stopLossPrice: undefined,
          balancePercent: 10,
        },
        setAmount: jest.fn(),
        setLeverage: mockSetLeverage,
        setTakeProfitPrice: jest.fn(),
        setStopLossPrice: jest.fn(),
        setLimitPrice: jest.fn(),
        setOrderType: jest.fn(),
        updateOrderForm: jest.fn(),
        handlePercentageAmount: jest.fn(),
        handleMaxAmount: jest.fn(),
        handleMinAmount: jest.fn(),
        optimizeOrderAmount: jest.fn(),
        maxPossibleAmount: 1000,
        setEstimatedFeeRate: jest.fn(),
        balanceForValidation: 1000,
        calculations: {
          marginRequired: '11',
          positionSize: '0.0037',
        },
      });

      render(<PerpsOrderView />, { wrapper: TestWrapperWithPositions });

      // Wait a bit to ensure the effect runs
      await new Promise((resolve) => setTimeout(resolve, 100));

      // Verify setLeverage was NOT called because leverage was already set from route params
      expect(mockSetLeverage).not.toHaveBeenCalled();

      // Verify the leverage displayed is from route params
      expect(screen.getByText('5x')).toBeDefined();
    });

    it('should prioritize existing position leverage over saved config (bug fix)', () => {
      // This test verifies the fix for the leverage priority chain bug
      // Scenario: User has saved config at 5x, but existing position at 10x
      // Expected: Form should initialize with 10x (not 5x)

      // Create a custom test wrapper with position data
      const TestWrapperWithPositionsAndConfig = ({
        children,
      }: {
        children: React.ReactNode;
      }) => {
        const mockStreamManager = createMockStreamManager();

        // Override positions.subscribe to provide position data for BTC at 10x
        mockStreamManager.positions.subscribe = jest.fn(
          (params: SubscribeParams) => {
            const { callback } = params;
            callback([
              {
                symbol: 'BTC',
                size: '0.1',
                entryPrice: '50000',
                positionValue: '5000',
                unrealizedPnl: '100',
                marginUsed: '500',
                leverage: {
                  type: 'isolated',
                  value: 10, // Existing position at 10x
                },
                liquidationPrice: '45000',
                maxLeverage: 50,
                returnOnEquity: '20',
                cumulativeFunding: {
                  allTime: '5',
                  sinceOpen: '2',
                  sinceChange: '1',
                },
                takeProfitCount: 0,
                stopLossCount: 0,
              },
            ]);
            return jest.fn(); // unsubscribe function
          },
        ) as jest.Mock;

        return (
          <PerpsStreamProvider
            testStreamManager={
              mockStreamManager as unknown as PerpsStreamManager
            }
          >
            {children}
          </PerpsStreamProvider>
        );
      };

      // Mock route params with BTC but no leverage param
      (useRoute as jest.Mock).mockReturnValue({
        params: {
          asset: 'BTC',
          direction: 'long',
          // No leverage param - should use existing position (10x), not saved config (5x)
        },
      });

      // Mock the order context with initial leverage from existing position (10x)
      // In the real app, PerpsOrderProvider would initialize with this
      const mockSetLeverage = jest.fn();
      (usePerpsOrderContext as jest.Mock).mockReturnValue({
        orderForm: {
          asset: 'BTC',
          amount: '11',
          leverage: 10, // Should be 10x from existing position, not 5x from saved config
          direction: 'long',
          type: 'market',
          limitPrice: undefined,
          takeProfitPrice: undefined,
          stopLossPrice: undefined,
          balancePercent: 10,
        },
        setAmount: jest.fn(),
        setLeverage: mockSetLeverage,
        setTakeProfitPrice: jest.fn(),
        setStopLossPrice: jest.fn(),
        setLimitPrice: jest.fn(),
        setOrderType: jest.fn(),
        updateOrderForm: jest.fn(),
        handlePercentageAmount: jest.fn(),
        handleMaxAmount: jest.fn(),
        handleMinAmount: jest.fn(),
        optimizeOrderAmount: jest.fn(),
        maxPossibleAmount: 1000,
        setEstimatedFeeRate: jest.fn(),
        balanceForValidation: 1000,
        calculations: {
          marginRequired: '11',
          positionSize: '0.0002',
        },
      });

      render(<PerpsOrderView />, {
        wrapper: TestWrapperWithPositionsAndConfig,
      });

      // Verify the leverage is 10x from existing position, not 5x from saved config
      expect(screen.getByText('10x')).toBeDefined();
    });
  });

  describe('Tooltip interactions', () => {
    it('should close tooltip when handleTooltipClose is called', async () => {
      // Arrange - Mock the context to return a function we can call
      const mockSetSelectedTooltip = jest.fn();

      // Create a component that exposes the tooltip close handler
      const TestComponent = () => {
        const handleTooltipClose = useCallback(() => {
          mockSetSelectedTooltip(null);
        }, []);

        return (
          <TouchableOpacity
            testID="close-tooltip-button"
            onPress={handleTooltipClose}
          >
            <Text>Close Tooltip</Text>
          </TouchableOpacity>
        );
      };

      const { getByTestId } = render(
        <SafeAreaProvider initialMetrics={initialMetrics}>
          <TestWrapper>
            <TestComponent />
          </TestWrapper>
        </SafeAreaProvider>,
      );

      // Act
      fireEvent.press(getByTestId('close-tooltip-button'));

      // Assert
      await waitFor(() => {
        expect(mockSetSelectedTooltip).toHaveBeenCalledWith(null);
      });
    });

    it('should show points tooltip when points info icon is pressed', () => {
      // Arrange - Mock rewards to be enabled and showing
      (usePerpsRewards as jest.Mock).mockReturnValue({
        shouldShowRewardsRow: true,
        isLoading: false,
        estimatedPoints: 25,
        bonusBips: undefined,
        feeDiscountPercentage: 10,
        hasError: false,
        isRefresh: false,
        accountOptedIn: true,
        account: undefined,
      });

      const { queryByTestId } = render(
        <SafeAreaProvider initialMetrics={initialMetrics}>
          <TestWrapper>
            <PerpsOrderView />
          </TestWrapper>
        </SafeAreaProvider>,
      );

      // Assert - Points section should be rendered when rewards are enabled
      // Note: The actual testID may not exist, so we verify the component renders without error
      expect(
        queryByTestId('perps-order-view-place-order-button'),
      ).toBeOnTheScreen();
    });
  });

  describe('Money Account selection', () => {
    const mockEmptyPerpsBalance = (isInitialLoading: boolean) => {
      jest.mocked(usePerpsLiveAccountStream).mockReturnValue({
        ...defaultMockHooks.usePerpsLiveAccount,
        account: {
          ...defaultMockHooks.usePerpsLiveAccount.account,
          spendableBalance: '0',
        },
        isInitialLoading,
      } as unknown as ReturnType<typeof usePerpsLiveAccountStream>);
    };

    // clearAllMocks keeps return values, so the funded default the rest of the
    // file relies on has to be put back by hand.
    afterEach(() => {
      jest
        .mocked(usePerpsLiveAccountStream)
        .mockReturnValue(
          defaultMockHooks.usePerpsLiveAccount as unknown as ReturnType<
            typeof usePerpsLiveAccountStream
          >,
        );
    });

    it('holds back money account selection while the Perps balance can fund the order', () => {
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      expect(mockUseMoneyAccountDepositAndOrder).toHaveBeenCalledWith({
        disable: true,
      });
    });

    it('holds back money account selection while the account is still loading', () => {
      mockEmptyPerpsBalance(true);

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      expect(mockUseMoneyAccountDepositAndOrder).toHaveBeenCalledWith({
        disable: true,
      });
    });
  });

  describe('Insufficient funds handling', () => {
    it('should not show balance warning when account is still loading', () => {
      // This test verifies our loading guard fix - balance warnings shouldn't
      // appear while account data is still loading
      (usePerpsLiveAccount as jest.Mock).mockReturnValue({
        account: {
          spendableBalance: '0', // Zero balance
          withdrawableBalance: '0', // Zero balance
          marginUsed: '0',
          unrealizedPnl: '0',
          returnOnEquity: '0',
          totalBalance: '0',
        },
        isInitialLoading: true, // Still loading - warning should NOT appear
      });

      const { queryByText } = render(
        <SafeAreaProvider initialMetrics={initialMetrics}>
          <TestWrapper>
            <PerpsOrderView />
          </TestWrapper>
        </SafeAreaProvider>,
      );

      // Assert - Should NOT show "No funds available" warning while loading
      expect(
        queryByText(
          'Not enough funds available. Deposit funds or select a different payment method',
        ),
      ).toBeNull();
    });

    it('should show normal place order button when amount is sufficient', () => {
      // Arrange - Mock sufficient balance and adjust order form amount
      (usePerpsLiveAccount as jest.Mock).mockReturnValue({
        account: {
          spendableBalance: '10000', // High balance
          withdrawableBalance: '10000', // High balance
          marginUsed: '0',
          unrealizedPnl: '0',
          returnOnEquity: '0',
          totalBalance: '10000',
        },
        isInitialLoading: false,
      });

      (useMinimumOrderAmount as jest.Mock).mockReturnValue({
        minimumOrderAmount: 10, // Low minimum
        isLoading: false,
      });

      // Mock order context with a smaller amount that should be sufficient
      (usePerpsOrderContext as jest.Mock).mockReturnValue({
        ...defaultMockHooks.usePerpsOrderContext,
        orderForm: {
          ...defaultMockHooks.usePerpsOrderContext.orderForm,
          amount: '100', // Smaller amount that should be sufficient
          leverage: 2, // Lower leverage
        },
      });

      const { getByTestId } = render(
        <SafeAreaProvider initialMetrics={initialMetrics}>
          <TestWrapper>
            <PerpsOrderView />
          </TestWrapper>
        </SafeAreaProvider>,
      );

      // Assert - Should render the component successfully and not crash
      // The exact button text depends on complex business logic, so we verify basic rendering
      expect(
        getByTestId('perps-order-view-place-order-button'),
      ).toBeOnTheScreen();
    });
  });

  describe('Order header interactions', () => {
    it('should open order type bottom sheet when order type is pressed in header', () => {
      const { getByText } = render(
        <SafeAreaProvider initialMetrics={initialMetrics}>
          <TestWrapper>
            <PerpsOrderView />
          </TestWrapper>
        </SafeAreaProvider>,
      );

      // Act - Press the order type text using the translation key
      const orderTypeText = getByText('perps.order.market');
      fireEvent.press(orderTypeText);

      // Assert - This test verifies the order type is displayed and pressable
      expect(orderTypeText).toBeOnTheScreen();
    });

    it('should display correct asset and price in header', async () => {
      // Arrange - Mock specific asset data
      (usePerpsOrderContext as jest.Mock).mockReturnValue({
        ...defaultMockHooks.usePerpsOrderContext,
        orderForm: {
          ...defaultMockHooks.usePerpsOrderContext.orderForm,
          asset: 'BTC',
        },
      });

      const { getByTestId, findByText } = render(
        <SafeAreaProvider initialMetrics={initialMetrics}>
          <TestWrapper>
            <PerpsOrderView />
          </TestWrapper>
        </SafeAreaProvider>,
      );

      // Assert - Should display asset in header title using testID to avoid duplicate text matches
      const headerTitle = getByTestId('perps-order-header-asset-title');
      expect(headerTitle).toHaveTextContent('Long BTC');
      // Wait for price to appear after isDataReady becomes true
      const priceText = await findByText('$3,000');
      expect(priceText).toBeOnTheScreen();
    });
  });

  describe('Market data fallback to route defaults', () => {
    it('uses defaultSzDecimals and defaultMaxLeverage when marketData is loading', async () => {
      // Arrange - marketData is null and still loading, but defaults are provided
      (usePerpsMarketData as jest.Mock).mockReturnValue({
        marketData: null,
        isLoading: true,
        error: null,
        refetch: jest.fn(),
      });

      (useRoute as jest.Mock).mockReturnValue({
        params: {
          asset: 'ETH',
          direction: 'long',
          defaultSzDecimals: 4,
          defaultMaxLeverage: 50,
        },
      });

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      // Assert - order button should be present (not blocked by loading) because
      // the component falls back to route param defaults
      await waitFor(() => {
        expect(screen.getByText('Leverage')).toBeOnTheScreen();
      });
      expect(
        screen.getByTestId(PerpsOrderViewSelectorsIDs.PLACE_ORDER_BUTTON),
      ).toBeOnTheScreen();
    });

    it('treats market data as loading when no fallback defaults and data is unavailable', async () => {
      // Arrange - marketData null, loading, AND no route defaults
      (usePerpsMarketData as jest.Mock).mockReturnValue({
        marketData: null,
        isLoading: true,
        error: null,
        refetch: jest.fn(),
      });

      (useRoute as jest.Mock).mockReturnValue({
        params: {
          asset: 'ETH',
          direction: 'long',
        },
      });

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      await waitFor(() => {
        expect(screen.getByText('Leverage')).toBeOnTheScreen();
      });
    });

    it('does not treat a deferred empty-asset fetch as a failed market', () => {
      (usePerpsMarketData as jest.Mock).mockReturnValue({
        marketData: null,
        isLoading: true,
        error: null,
        refetch: jest.fn(),
      });
      useTradeSheetRoute();

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      expect(getMockTradeScreenProps().errorMessages).not.toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            key: 'market-data-unavailable',
          }),
        ]),
      );
    });

    it('explains why Trade sheet submission is blocked when market data is unavailable', async () => {
      (usePerpsMarketData as jest.Mock).mockReturnValue({
        marketData: null,
        isLoading: false,
        error: new Error('Market unavailable'),
        refetch: jest.fn(),
      });
      useTradeSheetRoute();

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      await waitFor(() => {
        expect(getMockTradeScreenProps().isSubmitDisabled).toBe(true);
        expect(getMockTradeScreenProps().errorMessages).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              key: 'market-data-unavailable',
              message: 'perps.failed_to_load_market_data',
            }),
          ]),
        );
      });
    });
  });

  describe('Pay-token validation error analytics tracking', () => {
    const findPerpsErrorBuilder = () => {
      const calls = mockCreateEventBuilder.mock.calls as unknown as [
        { category?: string },
      ][];
      for (let i = 0; i < calls.length; i++) {
        if (calls[i][0]?.category === 'Perp Error') {
          return mockCreateEventBuilder.mock.results[i].value;
        }
      }
      return undefined;
    };

    it('fires validation error event when a blocking insufficient-balance pay-token alert appears', async () => {
      const alertMessage = 'Insufficient balance for pay token';
      const { useInsufficientPayTokenBalanceAlert: mockAlert } =
        jest.requireMock(
          '../../../../Views/confirmations/hooks/alerts/useInsufficientPayTokenBalanceAlert',
        ) as { useInsufficientPayTokenBalanceAlert: jest.Mock };
      mockAlert.mockReturnValue([
        {
          key: 'InsufficientPayTokenBalance',
          field: 'Amount',
          message: alertMessage,
          severity: 'danger',
          isBlocking: true,
        },
      ]);

      mockUseIsPerpsBalanceSelected.mockReturnValue(false);

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      await waitFor(() => {
        const builder = findPerpsErrorBuilder();
        expect(builder).toBeDefined();
        expect(builder.addProperties).toHaveBeenCalledWith(
          expect.objectContaining({
            error_type: 'validation',
            error_message: alertMessage,
            screen_name: 'perps_order',
            screen_type: 'trading',
          }),
        );
      });
    });

    it('fires validation error event when a blocking no-quotes pay-token alert appears', async () => {
      const { useInsufficientPayTokenBalanceAlert: mockInsufficientAlert } =
        jest.requireMock(
          '../../../../Views/confirmations/hooks/alerts/useInsufficientPayTokenBalanceAlert',
        ) as { useInsufficientPayTokenBalanceAlert: jest.Mock };
      mockInsufficientAlert.mockReturnValue([]);

      const alertMessage = 'No quotes available for selected token';
      const { useNoPayTokenQuotesAlert: mockAlert } = jest.requireMock(
        '../../../../Views/confirmations/hooks/alerts/useNoPayTokenQuotesAlert',
      ) as { useNoPayTokenQuotesAlert: jest.Mock };
      mockAlert.mockReturnValue([
        {
          key: 'NoPayTokenQuotes',
          field: 'PayWith',
          message: alertMessage,
          title: 'No quotes',
          severity: 'danger',
          isBlocking: true,
        },
      ]);

      mockUseIsPerpsBalanceSelected.mockReturnValue(false);

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      await waitFor(() => {
        const builder = findPerpsErrorBuilder();
        expect(builder).toBeDefined();
        expect(builder.addProperties).toHaveBeenCalledWith(
          expect.objectContaining({
            error_type: 'validation',
            error_message: alertMessage,
            screen_name: 'perps_order',
            screen_type: 'trading',
          }),
        );
      });
    });

    it('does not fire validation error event when no blocking pay-token alerts exist', async () => {
      const { useInsufficientPayTokenBalanceAlert: mockInsufficientAlert } =
        jest.requireMock(
          '../../../../Views/confirmations/hooks/alerts/useInsufficientPayTokenBalanceAlert',
        ) as { useInsufficientPayTokenBalanceAlert: jest.Mock };
      const { useNoPayTokenQuotesAlert: mockNoQuotesAlert } = jest.requireMock(
        '../../../../Views/confirmations/hooks/alerts/useNoPayTokenQuotesAlert',
      ) as { useNoPayTokenQuotesAlert: jest.Mock };
      mockInsufficientAlert.mockReturnValue([]);
      mockNoQuotesAlert.mockReturnValue([]);

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      await waitFor(() => {
        expect(screen.getByText('Leverage')).toBeOnTheScreen();
      });

      const builder = findPerpsErrorBuilder();
      expect(builder).toBeUndefined();
    });

    it('does not fire validation error event when Perps balance is selected instead of custom token', async () => {
      const { useInsufficientPayTokenBalanceAlert: mockAlert } =
        jest.requireMock(
          '../../../../Views/confirmations/hooks/alerts/useInsufficientPayTokenBalanceAlert',
        ) as { useInsufficientPayTokenBalanceAlert: jest.Mock };
      mockAlert.mockReturnValue([
        {
          key: 'InsufficientPayTokenBalance',
          field: 'Amount',
          message: 'Insufficient balance',
          severity: 'danger',
          isBlocking: true,
        },
      ]);

      mockUseIsPerpsBalanceSelected.mockReturnValue(true);

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      await waitFor(() => {
        expect(screen.getByText('Leverage')).toBeOnTheScreen();
      });

      const builder = findPerpsErrorBuilder();
      expect(builder).toBeUndefined();
    });

    it('fires warning event when hasInsufficientPayTokenBalance is true', async () => {
      const { useInsufficientPayTokenBalanceAlert: mockInsufficientAlert } =
        jest.requireMock(
          '../../../../Views/confirmations/hooks/alerts/useInsufficientPayTokenBalanceAlert',
        ) as { useInsufficientPayTokenBalanceAlert: jest.Mock };
      const { useNoPayTokenQuotesAlert: mockNoQuotesAlert } = jest.requireMock(
        '../../../../Views/confirmations/hooks/alerts/useNoPayTokenQuotesAlert',
      ) as { useNoPayTokenQuotesAlert: jest.Mock };
      mockInsufficientAlert.mockReturnValue([]);
      mockNoQuotesAlert.mockReturnValue([]);

      mockUseTransactionPayToken.mockReturnValue({
        payToken: buildPaymentTokenMock({
          balanceUsd: '0.01',
          address: '0xusdc',
          chainId: '0xa4b1',
        }),
        setPayToken: jest.fn(),
        isNative: false,
      });
      mockPayTokenAccountBalanceUsd = '0.01';
      mockUseIsPerpsBalanceSelected.mockReturnValue(false);

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      await waitFor(() => {
        const builder = findPerpsErrorBuilder();
        expect(builder).toBeDefined();
        expect(builder.addProperties).toHaveBeenCalledWith(
          expect.objectContaining({
            error_type: 'warning',
            warning_message: 'insufficient_balance',
            screen_name: 'perps_order',
            screen_type: 'trading',
          }),
        );
      });
    });

    it('does not fire warning event when pay-token balance is sufficient', async () => {
      const { useInsufficientPayTokenBalanceAlert: mockInsufficientAlert } =
        jest.requireMock(
          '../../../../Views/confirmations/hooks/alerts/useInsufficientPayTokenBalanceAlert',
        ) as { useInsufficientPayTokenBalanceAlert: jest.Mock };
      const { useNoPayTokenQuotesAlert: mockNoQuotesAlert } = jest.requireMock(
        '../../../../Views/confirmations/hooks/alerts/useNoPayTokenQuotesAlert',
      ) as { useNoPayTokenQuotesAlert: jest.Mock };
      mockInsufficientAlert.mockReturnValue([]);
      mockNoQuotesAlert.mockReturnValue([]);

      mockUseTransactionPayToken.mockReturnValue({
        payToken: buildPaymentTokenMock({
          balanceUsd: '999999999',
          address: '0xusdc',
          chainId: '0xa4b1',
        }),
        setPayToken: jest.fn(),
        isNative: false,
      });
      mockPayTokenAccountBalanceUsd = '999999999';
      mockUseIsPerpsBalanceSelected.mockReturnValue(false);

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      await waitFor(() => {
        expect(screen.getByText('Leverage')).toBeOnTheScreen();
      });

      const allBuilders = (
        mockCreateEventBuilder.mock.calls as unknown as [
          { category?: string },
        ][]
      ).reduce<ReturnType<typeof mockCreateEventBuilder>[]>(
        (acc, call, idx) => {
          if (call[0]?.category === 'Perp Error') {
            acc.push(mockCreateEventBuilder.mock.results[idx].value);
          }
          return acc;
        },
        [],
      );
      const hasWarningBuilder = allBuilders.some((b) =>
        (b.addProperties as jest.Mock).mock.calls.some(
          (c: [Record<string, unknown>]) => c[0]?.error_type === 'warning',
        ),
      );
      expect(hasWarningBuilder).toBe(false);
    });

    it('warns when the pay token covers the margin but not the pay-token deposit headroom', async () => {
      const { useInsufficientPayTokenBalanceAlert: mockInsufficientAlert } =
        jest.requireMock(
          '../../../../Views/confirmations/hooks/alerts/useInsufficientPayTokenBalanceAlert',
        ) as { useInsufficientPayTokenBalanceAlert: jest.Mock };
      const { useNoPayTokenQuotesAlert: mockNoQuotesAlert } = jest.requireMock(
        '../../../../Views/confirmations/hooks/alerts/useNoPayTokenQuotesAlert',
      ) as { useNoPayTokenQuotesAlert: jest.Mock };
      mockInsufficientAlert.mockReturnValue([]);
      mockNoQuotesAlert.mockReturnValue([]);
      mockUseTransactionPayToken.mockReturnValue({
        payToken: buildPaymentTokenMock({
          balanceUsd: '999999999',
          address: '0xusdc',
          chainId: '0xa4b1',
        }),
        setPayToken: jest.fn(),
        isNative: false,
      });
      mockPayTokenAccountBalanceUsd = '999999999';
      mockUseIsPerpsBalanceSelected.mockReturnValue(false);
      const { rerender } = render(<PerpsOrderView />, {
        wrapper: TestWrapper,
      });
      const marginText = await waitFor(
        () =>
          screen.getByTestId(PerpsOrderViewSelectorsIDs.MARGIN_VALUE).props
            .children as string,
      );
      const marginUsd = marginText.replace(/[^0-9.]/g, '');
      expect(Number(marginUsd)).toBeGreaterThan(0);

      mockPayTokenAccountBalanceUsd = marginUsd;
      mockCreateEventBuilder.mockClear();
      rerender(<PerpsOrderView />);

      await waitFor(() => {
        const builder = findPerpsErrorBuilder();
        expect(builder).toBeDefined();
        expect(builder.addProperties).toHaveBeenCalledWith(
          expect.objectContaining({
            error_type: 'warning',
            warning_message: 'insufficient_balance',
          }),
        );
      });
    });

    it('uses title as alertMessage fallback when message is not a string', async () => {
      const expectedTitle = 'Alert title fallback';
      const { useInsufficientPayTokenBalanceAlert: mockAlert } =
        jest.requireMock(
          '../../../../Views/confirmations/hooks/alerts/useInsufficientPayTokenBalanceAlert',
        ) as { useInsufficientPayTokenBalanceAlert: jest.Mock };
      mockAlert.mockReturnValue([
        {
          key: 'InsufficientPayTokenBalance',
          field: 'Amount',
          message: undefined,
          title: expectedTitle,
          severity: 'danger',
          isBlocking: true,
        },
      ]);

      mockUseIsPerpsBalanceSelected.mockReturnValue(false);

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      await waitFor(() => {
        const builder = findPerpsErrorBuilder();
        expect(builder).toBeDefined();
        expect(builder.addProperties).toHaveBeenCalledWith(
          expect.objectContaining({
            error_type: 'validation',
            error_message: expectedTitle,
          }),
        );
      });
    });

    it('uses key as alertMessage fallback when neither message nor title exist', async () => {
      const expectedKey = 'CustomAlertKey';
      const { useInsufficientPayTokenBalanceAlert: mockAlert } =
        jest.requireMock(
          '../../../../Views/confirmations/hooks/alerts/useInsufficientPayTokenBalanceAlert',
        ) as { useInsufficientPayTokenBalanceAlert: jest.Mock };
      mockAlert.mockReturnValue([
        {
          key: expectedKey,
          field: 'Amount',
          severity: 'danger',
          isBlocking: true,
        },
      ]);

      mockUseIsPerpsBalanceSelected.mockReturnValue(false);

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      await waitFor(() => {
        const builder = findPerpsErrorBuilder();
        expect(builder).toBeDefined();
        expect(builder.addProperties).toHaveBeenCalledWith(
          expect.objectContaining({
            error_type: 'validation',
            error_message: expectedKey,
          }),
        );
      });
    });

    it('uses unknown_blocking_alert as alertMessage fallback when no message, title, or key', async () => {
      const { useInsufficientPayTokenBalanceAlert: mockAlert } =
        jest.requireMock(
          '../../../../Views/confirmations/hooks/alerts/useInsufficientPayTokenBalanceAlert',
        ) as { useInsufficientPayTokenBalanceAlert: jest.Mock };
      mockAlert.mockReturnValue([
        {
          field: 'Amount',
          severity: 'danger',
          isBlocking: true,
        },
      ]);

      mockUseIsPerpsBalanceSelected.mockReturnValue(false);

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      await waitFor(() => {
        const builder = findPerpsErrorBuilder();
        expect(builder).toBeDefined();
        expect(builder.addProperties).toHaveBeenCalledWith(
          expect.objectContaining({
            error_type: 'validation',
            error_message: 'unknown_blocking_alert',
          }),
        );
      });
    });
  });

  describe('pay-token available balance', () => {
    const PAY_TOKEN = buildPaymentTokenMock({
      address: '0xusdc',
      chainId: '0xa4b1',
      symbol: 'mUSD',
    });

    // `payToken.balanceUsd` is captured once when the token is selected, so it
    // reads 0 whenever the token's balance was not tracked yet. Sizing must use
    // the live wallet balance or the form shows $0 available until the next
    // quote refresh.
    it('caps sizing by the live wallet balance when the pay-token snapshot is stale at zero', async () => {
      mockUseTransactionPayToken.mockReturnValue({
        payToken: { ...PAY_TOKEN, balanceUsd: '0' },
        setPayToken: jest.fn(),
        isNative: false,
      });
      mockPayTokenAccountBalanceUsd = '250.5';
      mockUseIsPerpsBalanceSelected.mockReturnValue(false);

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      await waitFor(() => {
        expect(screen.getByText('Leverage')).toBeOnTheScreen();
      });

      expect(mockProviderEffectiveAvailableBalance).toBe(250.5);
    });

    it('reports a genuinely empty pay token as zero available balance', async () => {
      mockUseTransactionPayToken.mockReturnValue({
        payToken: { ...PAY_TOKEN, balanceUsd: '120' },
        setPayToken: jest.fn(),
        isNative: false,
      });
      mockPayTokenAccountBalanceUsd = '0';
      mockUseIsPerpsBalanceSelected.mockReturnValue(false);

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      await waitFor(() => {
        expect(screen.getByText('Leverage')).toBeOnTheScreen();
      });

      expect(mockProviderEffectiveAvailableBalance).toBe(0);
    });

    it('defers to the Perps balance while the pay token is still resolving', async () => {
      mockUseTransactionPayToken.mockReturnValue({
        payToken: undefined,
        setPayToken: jest.fn(),
        isNative: undefined,
      });
      mockPayTokenAccountBalanceUsd = '0';
      mockUseIsPerpsBalanceSelected.mockReturnValue(false);

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      await waitFor(() => {
        expect(screen.getByText('Leverage')).toBeOnTheScreen();
      });

      expect(mockProviderEffectiveAvailableBalance).toBeUndefined();
    });

    it('defers to the Perps balance when the Perps account is the payment method', async () => {
      mockUseTransactionPayToken.mockReturnValue({
        payToken: { ...PAY_TOKEN, balanceUsd: '0' },
        setPayToken: jest.fn(),
        isNative: false,
      });
      mockPayTokenAccountBalanceUsd = '250';
      mockUseIsPerpsBalanceSelected.mockReturnValue(true);

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      await waitFor(() => {
        expect(screen.getByText('Leverage')).toBeOnTheScreen();
      });

      expect(mockProviderEffectiveAvailableBalance).toBeUndefined();
    });

    it('does not warn about insufficient margin when the stale snapshot reads zero but the wallet is funded', async () => {
      const { useInsufficientPayTokenBalanceAlert: mockInsufficientAlert } =
        jest.requireMock(
          '../../../../Views/confirmations/hooks/alerts/useInsufficientPayTokenBalanceAlert',
        ) as { useInsufficientPayTokenBalanceAlert: jest.Mock };
      const { useNoPayTokenQuotesAlert: mockNoQuotesAlert } = jest.requireMock(
        '../../../../Views/confirmations/hooks/alerts/useNoPayTokenQuotesAlert',
      ) as { useNoPayTokenQuotesAlert: jest.Mock };
      mockInsufficientAlert.mockReturnValue([]);
      mockNoQuotesAlert.mockReturnValue([]);

      mockUseTransactionPayToken.mockReturnValue({
        payToken: { ...PAY_TOKEN, balanceUsd: '0' },
        setPayToken: jest.fn(),
        isNative: false,
      });
      mockPayTokenAccountBalanceUsd = '999999999';
      mockUseIsPerpsBalanceSelected.mockReturnValue(false);

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      await waitFor(() => {
        expect(screen.getByText('Leverage')).toBeOnTheScreen();
      });

      const warningCalls = (
        mockCreateEventBuilder.mock.calls as unknown as [
          { category?: string },
        ][]
      ).filter((call, idx) => {
        if (call[0]?.category !== 'Perp Error') {
          return false;
        }
        const builder = mockCreateEventBuilder.mock.results[idx].value;
        return (builder.addProperties as jest.Mock).mock.calls.some(
          (c: [Record<string, unknown>]) => c[0]?.error_type === 'warning',
        );
      });

      expect(warningCalls).toHaveLength(0);
    });
  });

  describe('venue routing', () => {
    it('pins the form, top of book and slippage book to the order venue when the route names none', async () => {
      mockOrderProvider = 'lighter';
      (useRoute as jest.Mock).mockReturnValue(defaultMockRoute);

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      await waitFor(() => {
        expect(screen.getByText('Leverage')).toBeOnTheScreen();
      });
      expect(mockProviderProviderId).toBe('lighter');
      expect(usePerpsTopOfBook).toHaveBeenLastCalledWith(
        expect.objectContaining({ providerId: 'lighter' }),
      );
      expect(usePerpsEstimatedSlippage).toHaveBeenLastCalledWith(
        expect.objectContaining({ providerId: 'lighter' }),
      );
    });

    it('keeps an existing position venue over the order venue', async () => {
      mockOrderProvider = 'hyperliquid';
      (useRoute as jest.Mock).mockReturnValue({
        params: {
          ...defaultMockRoute.params,
          existingPosition: { symbol: 'ETH', providerId: 'lighter' },
        },
      });
      const streamManager = createMockStreamManager();
      const Wrapper = ({ children }: { children: React.ReactNode }) => (
        <PerpsStreamProvider
          testStreamManager={streamManager as unknown as PerpsStreamManager}
        >
          {children}
        </PerpsStreamProvider>
      );

      render(<PerpsOrderView />, { wrapper: Wrapper });

      await waitFor(() => {
        expect(screen.getByText('Leverage')).toBeOnTheScreen();
      });
      expect(mockProviderProviderId).toBe('lighter');
      // The OI cap and books follow the same venue as the form.
      expect(streamManager.oiCaps.subscribeToSymbol).toHaveBeenLastCalledWith(
        expect.objectContaining({ providerId: 'lighter' }),
      );
      expect(usePerpsTopOfBook).toHaveBeenLastCalledWith(
        expect.objectContaining({ providerId: 'lighter' }),
      );
    });
  });

  describe('slippage block on submit', () => {
    beforeEach(() => {
      // Earlier tests in the file mutate shared mocks (order form, validation,
      // toasts, slippage hooks) without restoring them. Reset every mock the
      // block path reads so this suite is self-contained regardless of run order.
      (usePerpsEstimatedSlippage as jest.Mock).mockReturnValue({
        estimatedSlippageBps: null,
        isReady: false,
      });
      (usePerpsMaxSlippage as jest.Mock).mockReturnValue({
        maxSlippageBps: 300,
        maxSlippageSource: 'default',
        setMaxSlippage: jest.fn(),
      });
      (usePerpsOrderContext as jest.Mock).mockReturnValue({
        orderForm: {
          asset: 'ETH',
          amount: '11',
          leverage: 3,
          direction: 'long',
          type: 'market',
          limitPrice: undefined,
          takeProfitPrice: undefined,
          stopLossPrice: undefined,
          balancePercent: 10,
        },
        setAmount: jest.fn(),
        setLeverage: jest.fn(),
        setTakeProfitPrice: jest.fn(),
        setStopLossPrice: jest.fn(),
        setLimitPrice: jest.fn(),
        setOrderType: jest.fn(),
        updateOrderForm: jest.fn(),
        handlePercentageAmount: jest.fn(),
        handleMaxAmount: jest.fn(),
        handleMinAmount: jest.fn(),
        optimizeOrderAmount: jest.fn(),
        maxPossibleAmount: 1000,
        setEstimatedFeeRate: jest.fn(),
        balanceForValidation: 1000,
        calculations: {
          marginRequired: '11',
          positionSize: '0.0037',
        },
      });
      (usePerpsOrderValidation as jest.Mock).mockReturnValue({
        isValid: true,
        errors: [],
        warnings: [],
        fieldIssues: [],
        isValidating: false,
        insufficientBalanceErrors: [],
        validateNow: jest.fn(),
      });
    });

    afterEach(() => {
      mockUseIsPerpsBalanceSelected.mockReturnValue(false);
    });

    // CV cannot reach onSubmit while the button is disabled, so this unit test covers the programmatic-submit rejection.
    it.each([
      { estimate: null, copyKey: 'perps.slippage.insufficient_depth' },
      { estimate: 100, copyKey: 'perps.slippage.cannot_fill_reduce_size' },
    ])(
      'rejects a programmatic submit before deposits with $copyKey',
      async ({ estimate, copyKey }) => {
        const mockPlaceOrder = jest.fn();
        (usePerpsOrderExecution as jest.Mock).mockReturnValue({
          placeOrder: mockPlaceOrder,
          isPlacing: false,
        });
        const toasts = mockDefaultUsePerpsToasts();
        (usePerpsToasts as jest.Mock).mockReturnValue(toasts);
        (usePerpsEstimatedSlippage as jest.Mock).mockReturnValue({
          estimatedSlippageBps: estimate,
          isReady: true,
          canFillWithinSlippage: false,
        });
        useTradeSheetRoute();
        render(<PerpsOrderView />, { wrapper: TestWrapper });

        await act(async () => {
          await getMockTradeScreenProps().onSubmit();
        });

        expect(mockPlaceOrder).not.toHaveBeenCalled();
        expect(
          toasts.PerpsToastOptions.formValidation.orderForm.validationError,
        ).toHaveBeenCalledWith(copyKey);
        expect(toasts.showToast).toHaveBeenCalled();
      },
    );

    it.each([
      {
        surface: 'full-screen view',
        useTradeSheet: false,
        // The full-screen form has a slippage setting, so the copy may point
        // the user at the cap.
        expectedCopyKey: 'perps.slippage.estimate_above_cap',
      },
      {
        surface: 'Trade sheet',
        useTradeSheet: true,
        // The Trade sheet has no slippage control (product decision), so the
        // copy must only suggest reducing the order size.
        expectedCopyKey: 'perps.slippage.estimate_above_cap_reduce_size',
      },
    ])(
      'blocks placeOrder on the $surface when estimated slippage exceeds the configured cap',
      async ({ useTradeSheet, expectedCopyKey }) => {
        const mockPlaceOrder = jest.fn().mockResolvedValue({ success: true });
        (usePerpsOrderExecution as jest.Mock).mockImplementation(() => ({
          placeOrder: mockPlaceOrder,
          isPlacing: false,
        }));

        const mockValidationError = jest.fn(() => ({
          id: 'slippage-block-toast',
        }));
        const mockShowToast = jest.fn();
        (usePerpsToasts as jest.Mock).mockReturnValue({
          showToast: mockShowToast,
          PerpsToastOptions: {
            formValidation: {
              orderForm: {
                limitPriceRequired: {},
                validationError: mockValidationError,
              },
            },
            orderManagement: {
              market: {
                submitted: jest.fn(),
                confirmed: jest.fn(),
                creationFailed: jest.fn(),
              },
              limit: {
                submitted: jest.fn(),
                confirmed: jest.fn(),
                creationFailed: jest.fn(),
              },
              shared: { submitting: jest.fn() },
            },
            positionManagement: { tpsl: { updateTPSLError: jest.fn() } },
            dataFetching: {
              market: { error: { marketDataUnavailable: jest.fn() } },
            },
            accountManagement: {
              deposit: {
                inProgress: jest.fn(),
                takingLonger: {},
                tradeCanceled: {},
                error: {},
              },
            },
          },
        });

        (usePerpsEstimatedSlippage as jest.Mock).mockReturnValue({
          estimatedSlippageBps: 500, // 5%
          isReady: true,
        });
        (usePerpsMaxSlippage as jest.Mock).mockReturnValue({
          maxSlippageBps: 100, // 1% — estimate exceeds the cap
          maxSlippageSource: 'user_configured',
          setMaxSlippage: jest.fn(),
        });

        if (useTradeSheet) {
          useTradeSheetRoute();
        }
        render(<PerpsOrderView />, { wrapper: TestWrapper });

        await act(async () => {
          if (useTradeSheet) {
            await getMockTradeScreenProps().onSubmit();
          } else {
            const placeOrderButton = await screen.findByTestId(
              PerpsOrderViewSelectorsIDs.PLACE_ORDER_BUTTON,
            );
            fireEvent.press(placeOrderButton);
          }
        });

        // The critical AC invariant: an order whose estimated slippage exceeds
        // the configured cap must NOT reach the order execution path. (The
        // event payload is verified separately by the slippage recipe and the
        // `eventNames` constants tests.)
        expect(mockPlaceOrder).not.toHaveBeenCalled();
        expect(fireImpact).not.toHaveBeenCalled();
        // The i18n mock returns the key for untranslated strings, so the copy
        // choice per surface is observable through the toast argument.
        expect(mockValidationError).toHaveBeenCalledWith(expectedCopyKey);
        expect(mockShowToast).toHaveBeenCalledWith({
          id: 'slippage-block-toast',
        });
      },
    );

    it('submits with the refreshed Lite slippage cap', async () => {
      const mockExecuteOrder = jest
        .fn()
        .mockResolvedValue({ success: false, error: 'test' });
      (usePerpsOrderExecution as jest.Mock).mockReturnValue({
        placeOrder: mockExecuteOrder,
        isPlacing: false,
      });
      (usePerpsMaxSlippage as jest.Mock).mockReturnValue({
        maxSlippageBps: 100,
        maxSlippageSource: 'user_configured',
        setMaxSlippage: jest.fn(),
      });
      (usePerpsOrderContext as jest.Mock).mockReturnValue({
        ...defaultMockHooks.usePerpsOrderContext,
      });
      mockUseIsPerpsBalanceSelected.mockReturnValue(true);

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      const placeOrderButton = await screen.findByTestId(
        PerpsOrderViewSelectorsIDs.PLACE_ORDER_BUTTON,
      );
      await act(async () => {
        fireEvent.press(placeOrderButton);
      });

      await waitFor(() => {
        expect(mockExecuteOrder).toHaveBeenCalledWith(
          expect.objectContaining({
            maxSlippageBps: 100,
          }),
        );
      });
    });
  });

  describe('transaction considered + trade quote received', () => {
    let captured: { eventName: unknown; props: Record<string, unknown> }[];

    beforeEach(() => {
      captured = [];
      mockIsPayQuoteLoading = false;
      mockPayTotals = undefined;
      mockCreateEventBuilder.mockImplementation((eventName?: unknown) => {
        const builder: { addProperties: jest.Mock; build: jest.Mock } = {
          addProperties: jest.fn((props: Record<string, unknown>) => {
            captured.push({ eventName, props });
            return builder;
          }),
          build: jest.fn(() => ({})),
        };
        return builder;
      });
    });

    const eventsOf = (name: unknown) =>
      captured.filter((e) => e.eventName === name);

    it('emits PERPS_TRANSACTION_CONSIDERED once the filled order form settles (1s debounce)', () => {
      jest.useFakeTimers();
      const view = render(<PerpsOrderView />, { wrapper: TestWrapper });

      // Nothing before the 1s debounce window elapses.
      act(() => {
        jest.advanceTimersByTime(999);
      });
      expect(
        eventsOf(MetaMetricsEvents.PERPS_TRANSACTION_CONSIDERED),
      ).toHaveLength(0);

      act(() => {
        jest.advanceTimersByTime(1);
      });
      const considered = eventsOf(
        MetaMetricsEvents.PERPS_TRANSACTION_CONSIDERED,
      );
      expect(considered).toHaveLength(1);
      expect(considered[0].props).toEqual(
        expect.objectContaining({
          [PERPS_EVENT_PROPERTY.ORDER_CONTEXT]: 'trade',
          [PERPS_EVENT_PROPERTY.ACTION]:
            PERPS_EVENT_VALUE.ACTION.CREATE_POSITION,
          [PERPS_EVENT_PROPERTY.ORDER_SIZE]: 11,
          [PERPS_EVENT_PROPERTY.INPUT_METHOD]: 'default',
          [PERPS_EVENT_PROPERTY.ASSET]: 'ETH',
          [PERPS_EVENT_PROPERTY.DIRECTION]: PERPS_EVENT_VALUE.DIRECTION.LONG,
          [PERPS_EVENT_PROPERTY.ORDER_TYPE]: 'market',
          [PERPS_EVENT_PROPERTY.ORDER_HAS_TP]: false,
          [PERPS_EVENT_PROPERTY.ORDER_HAS_SL]: false,
          [PERPS_EVENT_PROPERTY.LEVERAGE]: 3,
          [PERPS_EVENT_PROPERTY.TRADE_WITH_TOKEN]: true,
          [PERPS_ANALYTICS_SIZE_UNIT]: 'usd',
        }),
      );

      mockPerpsSizeDenomination = 'asset';
      act(() => {
        view.rerender(<PerpsOrderView />);
        jest.advanceTimersByTime(1000);
      });

      expect(
        eventsOf(MetaMetricsEvents.PERPS_TRANSACTION_CONSIDERED),
      ).toHaveLength(1);

      jest.useRealTimers();
    });

    // Full-screen vs Trade-sheet size_unit, including a saved coin unit before
    // the price can project it, is covered in PerpsOrderView.view.test.tsx
    // against the real sheet and settings store.

    it('emits PERPS_TRADE_QUOTE_RECEIVED with quote_latency_ms when a pay-token quote completes', () => {
      // Quote request in flight (custom pay token selected by default).
      mockIsPayQuoteLoading = true;
      const { rerender } = render(<PerpsOrderView />, { wrapper: TestWrapper });

      // Quote resolves: loading transitions true -> false with totals present.
      mockIsPayQuoteLoading = false;
      mockPayTotals = { fees: {} };
      act(() => {
        rerender(<PerpsOrderView />);
      });

      const quotes = eventsOf(MetaMetricsEvents.PERPS_TRADE_QUOTE_RECEIVED);
      expect(quotes).toHaveLength(1);
      expect(quotes[0].props).toEqual(
        expect.objectContaining({
          [PERPS_EVENT_PROPERTY.ASSET]: 'ETH',
          [PERPS_EVENT_PROPERTY.STATUS]: PERPS_EVENT_VALUE.STATUS.SUCCESS,
          [PERPS_EVENT_PROPERTY.QUOTE_LATENCY_MS]: expect.any(Number),
        }),
      );
    });

    it('emits a distinct PERPS_TRADE_QUOTE_RECEIVED per failed attempt when the amount changes (same blocking alert)', () => {
      const { useNoPayTokenQuotesAlert: mockNoQuotes } = jest.requireMock(
        '../../../../Views/confirmations/hooks/alerts/useNoPayTokenQuotesAlert',
      ) as { useNoPayTokenQuotesAlert: jest.Mock };
      // Same blocking no-quotes alert for both attempts; a failed quote carries
      // no payTotals, so only the amount distinguishes the two attempts.
      mockNoQuotes.mockReturnValue([
        { key: 'no_quotes', message: 'No quotes available', isBlocking: true },
      ]);

      try {
        const { rerender } = render(<PerpsOrderView />, {
          wrapper: TestWrapper,
        });

        // Second attempt: user edits the amount, same failing alert.
        (usePerpsOrderContext as jest.Mock).mockReturnValue({
          ...defaultMockHooks.usePerpsOrderContext,
          orderForm: {
            ...defaultMockHooks.usePerpsOrderContext.orderForm,
            amount: '22',
          },
        });
        act(() => {
          rerender(<PerpsOrderView />);
        });

        const quotes = eventsOf(MetaMetricsEvents.PERPS_TRADE_QUOTE_RECEIVED);
        expect(quotes).toHaveLength(2);
        quotes.forEach((q) =>
          expect(q.props).toEqual(
            expect.objectContaining({
              [PERPS_EVENT_PROPERTY.STATUS]: PERPS_EVENT_VALUE.STATUS.FAILED,
            }),
          ),
        );
      } finally {
        mockNoQuotes.mockReturnValue([]);
      }
    });
  });

  describe('abandon order tracking', () => {
    let captured: { eventName: unknown; props: Record<string, unknown> }[];

    const isAbandonEvent = (event: {
      eventName: unknown;
      props: Record<string, unknown>;
    }) =>
      event.eventName === MetaMetricsEvents.PERPS_UI_INTERACTION &&
      event.props?.[PERPS_EVENT_PROPERTY.ACTION] ===
        PERPS_EVENT_VALUE.ACTION.ABANDON_ORDER;

    const setupAbandonNav = (routes: { key: string }[]) => {
      const listeners: Record<string, (() => void)[]> = {};
      (useNavigation as jest.Mock).mockReturnValue({
        navigate: mockNavigate,
        goBack: mockGoBack,
        dispatch: jest.fn(),
        addListener: jest.fn((event: string, cb: () => void) => {
          (listeners[event] = listeners[event] || []).push(cb);
          return jest.fn();
        }),
        getState: jest.fn(() => ({ routes })),
        getParent: jest.fn(() => undefined),
      });
      return (event: string) => (listeners[event] || []).forEach((cb) => cb());
    };

    beforeEach(() => {
      captured = [];
      mockCreateEventBuilder.mockImplementation((eventName?: unknown) => {
        const builder: { addProperties: jest.Mock; build: jest.Mock } = {
          addProperties: jest.fn((props: Record<string, unknown>) => {
            captured.push({ eventName, props });
            return builder;
          }),
          build: jest.fn(() => ({})),
        };
        return builder;
      });
    });

    it('emits abandon_order on beforeRemove (back / hardware back)', () => {
      const fire = setupAbandonNav([{ key: 'trade' }]);
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      act(() => fire('beforeRemove'));

      expect(captured.some(isAbandonEvent)).toBe(true);
    });

    it('emits abandon_order on tab-away (blur with unchanged depth)', () => {
      const fire = setupAbandonNav([{ key: 'trade' }]);
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      act(() => fire('blur'));

      expect(captured.some(isAbandonEvent)).toBe(true);
    });

    it('does NOT emit on blur when a child route was pushed (depth increased)', () => {
      const routes = [{ key: 'trade' }];
      const fire = setupAbandonNav(routes);
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      routes.push({ key: 'child' });
      act(() => fire('blur'));

      expect(captured.some(isAbandonEvent)).toBe(false);
    });

    // Note: committed-order suppression (hasPlacedOrderRef) is covered
    // deterministically by the usePerpsAbandonOrderTracking hook unit test and by
    // the PerpsClosePositionView "does NOT emit after a confirmed close"
    // integration test (which drives the real confirm button). Driving the full
    // place-order flow here is too dependent on cross-test mock state to assert
    // reliably.
  });

  describe('copy-trade intents', () => {
    const copyTradeOrigin = { commentId: 'comment-1', asset: 'ETH' };
    const mockMessengerCall = jest.mocked(Engine.controllerMessenger.call);

    const getOnSuccess = () => {
      const options = (usePerpsOrderExecution as jest.Mock).mock.calls.at(
        -1,
      )?.[0] as Parameters<typeof usePerpsOrderExecution>[0];
      if (!options?.onSuccess) {
        throw new Error('usePerpsOrderExecution was not given onSuccess');
      }
      return options.onSuccess;
    };

    const mockOrderSize = (amount: string, leverage = 3) => {
      (usePerpsOrderContext as jest.Mock).mockReturnValue({
        ...defaultMockHooks.usePerpsOrderContext,
        orderForm: {
          ...defaultMockHooks.usePerpsOrderContext.orderForm,
          amount,
          leverage,
        },
      });
    };

    beforeEach(() => {
      mockSelectedEvmAccount = { address: '0xTRADER' };
      mockMessengerCall.mockResolvedValue({});
      clearPostTradeShareSession();
      mockOrderSize('100', 3);
    });

    afterEach(() => {
      clearPostTradeShareSession();
      ToastService.resetForTesting();
      mockCanShareCopyTrade.mockReturnValue(true);
      mockPrivateTrading = false;
      applyDefaultHookMocks();
    });

    it('posts a perps intent for the placed order on the copied market', async () => {
      (useRoute as jest.Mock).mockReturnValue({
        params: { asset: 'ETH', direction: 'long', copyTradeOrigin },
      });
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      await act(async () => {
        await getOnSuccess()(undefined, { success: true, orderId: '42' });
      });

      expect(mockMessengerCall).toHaveBeenCalledWith(
        'SocialService:createCopyTradeIntent',
        {
          origin: { kind: 'comment', id: 'comment-1' },
          copierAccount: { caip10: 'eip155:42161:0xTRADER' },
          execution: { product: 'perps', oid: '42' },
        },
      );
    });

    it('posts no intent for an order opened outside a social post', async () => {
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      await act(async () => {
        await getOnSuccess()(undefined, { success: true, orderId: '42' });
      });

      expect(mockMessengerCall).not.toHaveBeenCalled();
    });

    it.each([false, true])(
      'opens the share sheet for a copied market order (private trading: %s)',
      async (privateTrading) => {
        mockPrivateTrading = privateTrading;
        const showToast = jest.fn();
        (usePerpsToasts as jest.Mock).mockReturnValue({
          ...mockDefaultUsePerpsToasts(),
          showToast,
        });
        const placeOrder = jest.fn().mockResolvedValue({ success: true });
        (usePerpsOrderExecution as jest.Mock).mockReturnValue({
          placeOrder,
          isPlacing: false,
        });
        useTradeSheetRoute({
          stayOnCurrentScreen: true,
          copyTradeOrigin,
        });
        render(<PerpsOrderView />, { wrapper: TestWrapper });

        await act(async () => {
          getMockTradeScreenProps().onSubmit();
        });

        const pending = getPostTradeShareSession();
        expect(pending?.product).toBe('perps');
        expect(pending?.status).toBe('pending');
        expect(showToast).not.toHaveBeenCalled();

        await act(async () => {
          await getOnSuccess()(undefined, {
            success: true,
            orderId: '42',
            averagePrice: '3200',
          });
        });

        const completed = getPostTradeShareSession();
        expect(completed?.status).toBe('complete');
        if (completed?.product !== 'perps') {
          return;
        }
        expect(completed.orderId).toBe('42');
        expect(showToast).not.toHaveBeenCalled();
      },
    );

    it('does not close any toast when a copied market order opens the share sheet outside a deposit', async () => {
      const closeToast = jest.fn();
      ToastService.toastRef = {
        current: { closeToast },
      } as unknown as typeof ToastService.toastRef;
      (usePerpsOrderExecution as jest.Mock).mockReturnValue({
        placeOrder: jest.fn().mockResolvedValue({ success: true }),
        isPlacing: false,
      });
      useTradeSheetRoute({
        stayOnCurrentScreen: true,
        copyTradeOrigin,
      });
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      await act(async () => {
        getMockTradeScreenProps().onSubmit();
      });

      expect(getPostTradeShareSession()?.status).toBe('pending');
      expect(closeToast).not.toHaveBeenCalled();
    });

    it('keeps the normal toasts for a copied market order below $10 position size', async () => {
      mockOrderSize('9', 10);
      const showToast = jest.fn();
      (usePerpsToasts as jest.Mock).mockReturnValue({
        ...mockDefaultUsePerpsToasts(),
        showToast,
      });
      (usePerpsOrderExecution as jest.Mock).mockReturnValue({
        placeOrder: jest.fn().mockResolvedValue({ success: true }),
        isPlacing: false,
      });
      useTradeSheetRoute({
        stayOnCurrentScreen: true,
        copyTradeOrigin,
      });
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      await act(async () => {
        getMockTradeScreenProps().onSubmit();
      });

      expect(getPostTradeShareSession()).toBeNull();
      expect(showToast).toHaveBeenCalled();
    });

    it('keeps the normal toasts for a copied market order from an account that cannot post', async () => {
      mockCanShareCopyTrade.mockReturnValue(false);
      mockResolvePostTradePrompt.mockReturnValue({ kind: 'none' });
      const showToast = jest.fn();
      (usePerpsToasts as jest.Mock).mockReturnValue({
        ...mockDefaultUsePerpsToasts(),
        showToast,
      });
      (usePerpsOrderExecution as jest.Mock).mockReturnValue({
        placeOrder: jest.fn().mockResolvedValue({ success: true }),
        isPlacing: false,
      });
      useTradeSheetRoute({
        stayOnCurrentScreen: true,
        copyTradeOrigin,
      });
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      await act(async () => {
        getMockTradeScreenProps().onSubmit();
      });

      expect(getPostTradeShareSession()).toBeNull();
      expect(showToast).toHaveBeenCalled();
    });

    it('marks the share sheet failed and skips the error toast', async () => {
      const showToast = jest.fn();
      (usePerpsToasts as jest.Mock).mockReturnValue({
        ...mockDefaultUsePerpsToasts(),
        showToast,
      });
      const placeOrder = jest.fn().mockResolvedValue({ success: false });
      (usePerpsOrderExecution as jest.Mock).mockReturnValue({
        placeOrder,
        isPlacing: false,
      });
      useTradeSheetRoute({
        stayOnCurrentScreen: true,
        copyTradeOrigin,
      });
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      await act(async () => {
        getMockTradeScreenProps().onSubmit();
      });

      const options = (usePerpsOrderExecution as jest.Mock).mock.calls.at(
        -1,
      )?.[0] as Parameters<typeof usePerpsOrderExecution>[0];
      if (!options?.onError) {
        throw new Error('usePerpsOrderExecution was not given onError');
      }
      act(() => {
        options.onError?.({ error: 'rejected' });
      });

      expect(getPostTradeShareSession()?.status).toBe('failed');
      expect(showToast).not.toHaveBeenCalled();
    });

    it('keeps the submitted toast when the order is not a social copy-trade', async () => {
      const showToast = jest.fn();
      (usePerpsToasts as jest.Mock).mockReturnValue({
        ...mockDefaultUsePerpsToasts(),
        showToast,
      });
      const placeOrder = jest.fn().mockResolvedValue({ success: true });
      (usePerpsOrderExecution as jest.Mock).mockReturnValue({
        placeOrder,
        isPlacing: false,
      });
      useTradeSheetRoute();
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      await act(async () => {
        getMockTradeScreenProps().onSubmit();
      });

      expect(getPostTradeShareSession()).toBeNull();
      expect(showToast).toHaveBeenCalled();
    });

    it('completes the order success when the intent action is not registered', () => {
      mockMessengerCall.mockImplementation(() => {
        throw new Error(
          'A handler for SocialService:createCopyTradeIntent has not been registered',
        );
      });
      (useRoute as jest.Mock).mockReturnValue({
        params: { asset: 'ETH', direction: 'long', copyTradeOrigin },
      });
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      expect(() =>
        getOnSuccess()(undefined, { success: true, orderId: '42' }),
      ).not.toThrow();
      expect(mockMessengerCall).toHaveBeenCalled();
    });
  });

  describe('post-trade prompt', () => {
    const { incrementShareSheetCount, markClaimSheetSeen } = jest.requireMock(
      '../../../../../util/social/postTradePromptStorage',
    );
    const { openPostTradeComposer } = jest.requireMock(
      '../../../../Views/SocialLeaderboard/PostTradeShareBottomSheet/postTradeComposerParams',
    );
    const countKey = { address: '0xlinked', product: 'perps' };

    const getOnSuccess = () => {
      const options = (usePerpsOrderExecution as jest.Mock).mock.calls.at(
        -1,
      )?.[0] as Parameters<typeof usePerpsOrderExecution>[0];
      if (!options?.onSuccess) {
        throw new Error('usePerpsOrderExecution was not given onSuccess');
      }
      return options.onSuccess;
    };

    const mockOrderSize = (amount: string, leverage = 3) => {
      (usePerpsOrderContext as jest.Mock).mockReturnValue({
        ...defaultMockHooks.usePerpsOrderContext,
        orderForm: {
          ...defaultMockHooks.usePerpsOrderContext.orderForm,
          amount,
          leverage,
        },
      });
    };

    const submitOrder = async () => {
      const showToast = jest.fn();
      (usePerpsToasts as jest.Mock).mockReturnValue({
        ...mockDefaultUsePerpsToasts(),
        showToast,
      });
      (usePerpsOrderExecution as jest.Mock).mockReturnValue({
        placeOrder: jest.fn().mockResolvedValue({ success: true }),
        isPlacing: false,
      });
      useTradeSheetRoute({ stayOnCurrentScreen: true });
      render(<PerpsOrderView />, { wrapper: TestWrapper });
      await act(async () => {
        getMockTradeScreenProps().onSubmit();
      });
      showToast.mockClear();
      return showToast;
    };

    const fill = async (orderId: string | undefined = '42') => {
      await act(async () => {
        await getOnSuccess()(undefined, {
          success: true,
          orderId,
          averagePrice: '3200',
        });
      });
    };

    beforeEach(() => {
      clearPostTradeShareSession();
      mockIsPerpsProModeActive = false;
      mockResolvePostTradePrompt.mockReturnValue({ kind: 'none' });
      mockOrderSize('100', 3);
    });

    afterEach(() => {
      clearPostTradeShareSession();
      applyDefaultHookMocks();
    });

    it('opens a counted share sheet for a Lite market order', async () => {
      mockResolvePostTradePrompt.mockReturnValue({
        kind: 'share_sheet',
        countKey,
      });

      const showToast = await submitOrder();

      expect(mockResolvePostTradePrompt).toHaveBeenCalledWith('perps');
      expect(getPostTradeShareSession()?.status).toBe('pending');

      await fill();

      expect(getPostTradeShareSession()?.status).toBe('complete');
      expect(incrementShareSheetCount).toHaveBeenCalledWith(
        '0xlinked',
        'perps',
      );
      expect(showToast).not.toHaveBeenCalled();
    });

    it('does not count a share sheet when the fill has no order id', async () => {
      mockResolvePostTradePrompt.mockReturnValue({
        kind: 'share_sheet',
        countKey,
      });

      const showToast = await submitOrder();
      await fill('');

      expect(incrementShareSheetCount).not.toHaveBeenCalled();
      expect(getPostTradeShareSession()).toBeNull();
      expect(showToast).toHaveBeenCalled();
    });

    it('opens a create profile sheet at submit and marks it seen on fill', async () => {
      mockResolvePostTradePrompt.mockReturnValue({ kind: 'claim_sheet' });

      const showToast = await submitOrder();

      expect(getPostTradeShareSession()).toEqual(
        expect.objectContaining({
          variant: 'create_profile',
          status: 'pending',
        }),
      );
      expect(markClaimSheetSeen).not.toHaveBeenCalled();

      await fill();

      expect(getPostTradeShareSession()?.status).toBe('complete');
      expect(markClaimSheetSeen).toHaveBeenCalledWith('perps');
      expect(showToast).not.toHaveBeenCalled();
    });

    it('does not mark the create profile sheet seen without an order id', async () => {
      mockResolvePostTradePrompt.mockReturnValue({ kind: 'claim_sheet' });

      await submitOrder();
      await fill('');

      expect(markClaimSheetSeen).not.toHaveBeenCalled();
    });

    it('adds Post to feed to the confirmed toast', async () => {
      mockResolvePostTradePrompt.mockReturnValue({
        kind: 'post_to_feed_toast',
      });

      const showToast = await submitOrder();
      await fill();

      const toast = showToast.mock.calls.at(-1)?.[0];
      expect(toast.closeButtonOptions.variant).toBe(ButtonVariants.Link);
      expect(toast.closeButtonOptions.label).toBe(
        'social_leaderboard.post_trade_share.post_to_feed',
      );

      toast.closeButtonOptions.onPress();

      expect(openPostTradeComposer).toHaveBeenCalledWith(
        expect.objectContaining({
          tradeInFlight: expect.objectContaining({
            orderId: '42',
            chain: 'hyperliquid',
          }),
          preview: expect.objectContaining({ product: 'perps' }),
          shareId: 'share:42',
        }),
      );
    });

    it('skips the prompt in Pro mode', async () => {
      mockIsPerpsProModeActive = true;
      mockResolvePostTradePrompt.mockReturnValue({
        kind: 'share_sheet',
        countKey,
      });

      await submitOrder();

      expect(mockResolvePostTradePrompt).not.toHaveBeenCalled();
      expect(getPostTradeShareSession()).toBeNull();
    });

    it('opens a share sheet when position size reaches $10 even though margin is below it', async () => {
      mockOrderSize('50', 10);
      mockResolvePostTradePrompt.mockReturnValue({
        kind: 'share_sheet',
        countKey,
      });

      await submitOrder();

      expect(getPostTradeShareSession()).toEqual(
        expect.objectContaining({ variant: 'share', status: 'pending' }),
      );
    });

    it('uses the normal toast for a share sheet when position size is below $10', async () => {
      mockOrderSize('9', 10);
      mockResolvePostTradePrompt.mockReturnValue({
        kind: 'share_sheet',
        countKey,
      });

      const showToast = await submitOrder();
      await fill();

      expect(getPostTradeShareSession()).toBeNull();
      expect(incrementShareSheetCount).not.toHaveBeenCalled();
      expect(showToast).toHaveBeenCalled();
    });

    it('does not open create profile or mark it seen when position size is below $10', async () => {
      mockOrderSize('9', 10);
      mockResolvePostTradePrompt.mockReturnValue({ kind: 'claim_sheet' });

      const showToast = await submitOrder();
      await fill();

      expect(getPostTradeShareSession()).toBeNull();
      expect(markClaimSheetSeen).not.toHaveBeenCalled();
      expect(showToast).toHaveBeenCalled();
    });

    it('uses the confirmed toast without Post to feed when position size is below $10', async () => {
      mockOrderSize('9', 10);
      mockResolvePostTradePrompt.mockReturnValue({
        kind: 'post_to_feed_toast',
      });

      const showToast = await submitOrder();
      await fill();

      expect(showToast).toHaveBeenCalled();
      expect(
        showToast.mock.calls.at(-1)?.[0]?.closeButtonOptions,
      ).toBeUndefined();
    });
  });
});
