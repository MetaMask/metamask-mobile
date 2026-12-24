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
import { Text, toast } from '@metamask/design-system-react-native';
import { PaymentOverride } from '@metamask/transaction-pay-controller';
import { SafeAreaProvider, Metrics } from 'react-native-safe-area-context';
import type { ReactTestInstance } from 'react-test-renderer';
import Engine from '../../../../../core/Engine';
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
  useHasExistingPosition,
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
  PERPS_CONSTANTS,
  PERPS_EVENT_PROPERTY,
  PERPS_EVENT_VALUE,
} from '@metamask/perps-controller';
import { PERPS_ANALYTICS_SIZE_UNIT } from '../../constants/perpsAnalytics';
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
  isMaxAmountKnown: true,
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

const mockRejectOnLeave = jest.fn().mockResolvedValue(undefined);
jest.mock('../../../../Views/confirmations/hooks/useConfirmActions', () => ({
  useConfirmActions: jest.fn(() => ({
    onConfirm: jest.fn(),
    onReject: mockRejectOnLeave,
  })),
}));

const mockUseInitPerpsPaymentToken = jest.fn();
jest.mock('./useInitPerpsPaymentToken', () => ({
  useInitPerpsPaymentToken: (...args: unknown[]) =>
    mockUseInitPerpsPaymentToken(...args),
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

let mockPaymentOverride: PaymentOverride | undefined;
let mockTradeWithAnyTokenEnabled = false;
let mockCrossMarginEnabled = false;
let mockPerpsSizeDenomination: 'usd' | 'asset' = 'usd';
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
      const {
        selectPerpsCrossMarginEnabledFlag,
        selectPerpsTradeWithAnyTokenEnabledFlag,
      } = jest.requireActual('../../selectors/featureFlags');
      if (selector === selectPerpsCrossMarginEnabledFlag) {
        return mockCrossMarginEnabled;
      }
      const { selectPerpsOrderBookPreferences, selectPerpsOrderProvider } =
        jest.requireActual('../../selectors/perpsController');
      if (selector === selectPerpsOrderProvider) {
        return mockOrderProvider;
      }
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
  isAmountDisabled: boolean;
  onSliderValueChange: (value: number) => void;
  onSliderDragEnd: (value: number) => void;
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
const mockNavDispatch = jest.fn();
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
    isMaxAmountKnown: true,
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
  // A test that overrides fees must not leave an unknown fee for the next one.
  (
    jest.requireMock('../../hooks') as { usePerpsOrderFees: jest.Mock }
  ).usePerpsOrderFees.mockReturnValue({
    totalFee: 45,
    undiscountedTotalFee: 45,
    protocolFee: 45,
    metamaskFee: 0,
    totalFeeRate: 0.00045,
    protocolFeeRate: 0.00045,
    metamaskFeeRate: 0,
    isLoadingMetamaskFee: false,
    error: null,
  });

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
    mockCrossMarginEnabled = false;
    jest.useRealTimers();
    jest.clearAllMocks();
    (useHasExistingPosition as jest.Mock).mockReturnValue({
      hasPosition: false,
      isLoading: false,
      error: null,
    });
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
      dispatch: mockNavDispatch,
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
      isMaxAmountKnown: true,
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

  describe('venue-balance order (Lighter)', () => {
    it('does not reject an unrelated approval when dismissed before the form mounts', () => {
      jest.mocked(global.requestAnimationFrame).mockImplementation(() => 1);
      useTradeSheetRoute({ providerId: 'lighter' });

      const { unmount } = render(<PerpsOrderView />, { wrapper: TestWrapper });
      unmount();

      expect(mockRejectBeforeForm).not.toHaveBeenCalled();
    });

    it('skips pay-token setup, Money Account selection and approval rejection', () => {
      useTradeSheetRoute({ providerId: 'lighter' });

      const { unmount } = render(<PerpsOrderView />, { wrapper: TestWrapper });
      unmount();

      expect(mockUseInitPerpsPaymentToken).toHaveBeenCalledWith(
        expect.any(String),
        { disabled: true },
      );
      expect(mockUseMoneyAccountDepositAndOrder).toHaveBeenCalledWith(
        expect.objectContaining({ disable: true }),
      );
      expect(mockRejectOnLeave).not.toHaveBeenCalled();
    });

    it.each(['lighter', 'hyperliquid'] as const)(
      'validates the order against the %s venue',
      (providerId) => {
        useTradeSheetRoute({ providerId });

        render(<PerpsOrderView />, { wrapper: TestWrapper });

        expect(usePerpsOrderValidation).toHaveBeenCalledWith(
          expect.objectContaining({ providerId }),
        );
      },
    );

    it.each(['lighter', 'hyperliquid'] as const)(
      'quotes fees and liquidation price on the %s venue',
      (providerId) => {
        const { usePerpsOrderFees } = jest.requireMock<{
          usePerpsOrderFees: jest.Mock;
        }>('../../hooks');
        useTradeSheetRoute({ providerId });

        render(<PerpsOrderView />, { wrapper: TestWrapper });

        expect(usePerpsOrderFees).toHaveBeenCalledWith(
          expect.objectContaining({ providerId }),
        );
        expect(usePerpsLiquidationPrice).toHaveBeenCalledWith(
          expect.objectContaining({ providerId }),
        );
      },
    );

    it('reads market data for the order venue', () => {
      useTradeSheetRoute({ providerId: 'lighter' });

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      expect(usePerpsMarketData).toHaveBeenCalledWith(
        expect.objectContaining({ providerId: 'lighter' }),
      );
    });

    it.each(['lighter', 'hyperliquid'] as const)(
      'routes the placed order to the %s venue',
      async (providerId) => {
        useTradeSheetRoute({ providerId });
        const mockPlaceOrder = jest.fn().mockResolvedValue({ success: true });
        (usePerpsOrderExecution as jest.Mock).mockReturnValue({
          placeOrder: mockPlaceOrder,
          isPlacing: false,
        });

        render(<PerpsOrderView />, { wrapper: TestWrapper });
        await act(async () => {
          await getMockTradeScreenProps().onSubmit();
        });

        await waitFor(() => expect(mockPlaceOrder).toHaveBeenCalled());
        expect(mockPlaceOrder).toHaveBeenCalledWith(
          expect.objectContaining({ providerId }),
        );
      },
    );

    it.each([
      ['lighter', false],
      ['hyperliquid', true],
    ] as const)(
      'with an unrelated pending transaction, %s shows Pay with: %s',
      (providerId, showsPayWith) => {
        mockTradeWithAnyTokenEnabled = true;
        useTradeSheetRoute({ providerId });

        render(<PerpsOrderView />, { wrapper: TestWrapper });

        expect(getMockTradeScreenProps().showPayWith).toBe(showsPayWith);
      },
    );

    it('does not bind or prefill an unrelated pending transaction', () => {
      const { useTransactionCustomAmount } = jest.requireMock<{
        useTransactionCustomAmount: jest.Mock;
      }>(
        '../../../../Views/confirmations/hooks/transactions/useTransactionCustomAmount',
      );
      useTradeSheetRoute({ providerId: 'lighter' });

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      expect(useTransactionCustomAmount).toHaveBeenCalledWith(
        expect.objectContaining({ disableDepositPrefill: true }),
      );
    });

    it('keeps pay-token setup and approval rejection for HyperLiquid', () => {
      useTradeSheetRoute({ providerId: 'hyperliquid' });

      const { unmount } = render(<PerpsOrderView />, { wrapper: TestWrapper });
      unmount();

      expect(mockUseInitPerpsPaymentToken).toHaveBeenCalledWith(
        expect.any(String),
        { disabled: false },
      );
      expect(mockRejectOnLeave).toHaveBeenCalledWith(undefined, true);
    });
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
    ]);
  });

  it('caps the Trade sheet leverage at the Core default without market data', () => {
    // Arrange
    (usePerpsMarketData as jest.Mock).mockReturnValue({
      marketData: null,
      isLoading: false,
      error: null,
      refetch: jest.fn(),
    });
    useTradeSheetRoute();

    // Act
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    // Assert
    expect(getMockLeverageScreenProps().maxLeverage).toBe(
      PERPS_CONSTANTS.DefaultMaxLeverage,
    );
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

    it('blocks a pay-with-token order while the order fee is unknown', () => {
      // Arrange: the deposit is sized from the fee, so it cannot be sized yet
      mockUseIsPerpsBalanceSelected.mockReturnValue(false);
      mockPayTotals = payTotalsWithUsdFee('0.15');
      (
        jest.requireMock('../../hooks') as { usePerpsOrderFees: jest.Mock }
      ).usePerpsOrderFees.mockReturnValue({
        totalFee: undefined,
        undiscountedTotalFee: undefined,
        protocolFee: undefined,
        metamaskFee: undefined,
        totalFeeRate: undefined,
        protocolFeeRate: undefined,
        metamaskFeeRate: undefined,
        isLoadingMetamaskFee: false,
        error: 'fee quote failed',
      });
      useTradeSheetRoute();

      // Act
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      // Assert
      expect(getMockTradeScreenProps().isSubmitDisabled).toBe(true);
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

  describe('Fees row deposit fee', () => {
    const payTotalsWithUsdFee = (usd: string) => ({
      fees: {
        provider: { usd },
        sourceNetwork: { estimate: { usd: '0' } },
        targetNetwork: { usd: '0' },
      },
    });

    it('adds the pay-token deposit fee to the order fees', () => {
      mockUseIsPerpsBalanceSelected.mockReturnValue(false);
      mockPayTotals = payTotalsWithUsdFee('5');

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      expect(
        screen.getByTestId(PerpsOrderViewSelectorsIDs.FEES_VALUE),
      ).toHaveTextContent('$50');
    });

    it('excludes pay-token quote fees for the Money Account', () => {
      mockPaymentOverride = PaymentOverride.MoneyAccount;
      mockUseIsPerpsBalanceSelected.mockReturnValue(false);
      mockPayTotals = payTotalsWithUsdFee('5');

      render(<PerpsOrderView />, { wrapper: TestWrapper });

      expect(
        screen.getByTestId(PerpsOrderViewSelectorsIDs.FEES_VALUE),
      ).toHaveTextContent('$45');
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

  it('disables the Trade sheet slider and ignores drags while the max amount is unknown', () => {
    const setAmount = jest.fn();
    (usePerpsOrderContext as jest.Mock).mockReturnValue({
      ...defaultMockHooks.usePerpsOrderContext,
      setAmount,
      maxPossibleAmount: 0,
      isMaxAmountKnown: false,
    });
    useTradeSheetRoute();
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    expect(getMockTradeScreenProps().isAmountDisabled).toBe(true);
    act(() => getMockTradeScreenProps().onSliderValueChange(25));
    act(() => getMockTradeScreenProps().onSliderDragEnd(25));

    expect(setAmount).not.toHaveBeenCalled();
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

  it('shows the price placeholder for an unresolved Perps balance', () => {
    // Arrange
    mockUseIsPerpsBalanceSelected.mockReturnValue(true);
    const currentOrderContext =
      (usePerpsOrderContext as jest.Mock).mock.results[0]?.value ??
      (usePerpsOrderContext as jest.Mock)();
    (usePerpsOrderContext as jest.Mock).mockReturnValue({
      ...currentOrderContext,
      perpsAvailableToTrade: undefined,
      isAvailableToTradeLoading: true,
    });
    (usePerpsLiveAccountStream as jest.Mock).mockReturnValue({
      ...defaultMockHooks.usePerpsLiveAccount,
      account: {
        ...defaultMockHooks.usePerpsLiveAccount.account,
        spendableBalance: undefined,
      },
    });
    useTradeSheetRoute();

    // Act
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    // Assert: an unknown balance is not $0.00
    expect(getMockTradeScreenProps().payWithBalance).toBe(
      PERPS_CONSTANTS.FallbackPriceDisplay,
    );
  });

  it('leaves the Trade sheet as soon as the order is submitted, before execution settles', async () => {
    let resolveOrder: (result: { success: boolean }) => void = () => undefined;
    const placeOrder = jest.fn(
      async () =>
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

  it('returns to the market page on the exchange the order went to', async () => {
    const placeOrder = jest.fn().mockResolvedValue({ success: true });
    (usePerpsOrderExecution as jest.Mock).mockReturnValue({
      placeOrder,
      isPlacing: false,
      error: undefined,
    });
    useTradeSheetRoute({ providerId: 'lighter' });
    render(<PerpsOrderView />, { wrapper: TestWrapper });

    await act(async () => {
      await getMockTradeScreenProps().onSubmit();
    });

    expect(mockNavigate).toHaveBeenCalledWith(
      Routes.PERPS.ROOT,
      expect.objectContaining({
        screen: Routes.PERPS.MARKET_DETAILS,
        params: expect.objectContaining({ providerId: 'lighter' }),
      }),
    );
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

    const arrangePendingValidation = () => {
      let resolveValidation: (result: ValidationResult) => void = () =>
        undefined;
      const validateNow = jest.fn(
        async () =>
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
      act(() => {
        submission = getMockTradeScreenProps().onSubmit();
      });
      expect(validateNow).toHaveBeenCalledTimes(1);

      const settleValidation = async () =>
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
      const { placeOrder, settleValidation } = arrangePendingValidation();

      act(() => {
        mockTradeSheetOnClose?.();
      });
      expect(mockGoBack).toHaveBeenCalledTimes(1);
      await settleValidation();

      expectNoOrder(placeOrder);
    });

    it('does not place an order once the view unmounted', async () => {
      const { placeOrder, settleValidation, unmount } =
        arrangePendingValidation();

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
    const flushAsync = async () =>
      new Promise<void>((resolve) => setTimeout(resolve, 0));

    beforeEach(() => {
      jest.mocked(toast.dismiss).mockClear();
      clearPostTradeShareSession();
    });
    afterEach(() => {
      clearPostTradeShareSession();
    });

    const arrangeDepositFlow = (options?: {
      validationPending?: boolean;
      stayOnCurrentScreen?: boolean;
      copyTradeOrigin?: { commentId: string; asset: string };
      routeParams?: Record<string, unknown>;
    }) => {
      mockTradeWithAnyTokenEnabled = true;
      mockUseIsPerpsBalanceSelected.mockReturnValue(false);
      if (options?.validationPending) {
        (usePerpsOrderValidation as jest.Mock).mockReturnValue({
          isValid: true,
          errors: [],
          warnings: [],
          fieldIssues: [],
          isValidating: true,
          insufficientBalanceErrors: [],
          validateNow: jest.fn().mockResolvedValue({
            isValid: true,
            errors: [],
            warnings: [],
            fieldIssues: [],
          }),
        });
      }
      const { useTransactionMetadataRequest } = jest.requireMock(
        '../../../../Views/confirmations/hooks/transactions/useTransactionMetadataRequest',
      ) as { useTransactionMetadataRequest: jest.Mock };
      useTransactionMetadataRequest.mockReturnValue(transactionMeta);

      let resolveConfirm: () => void = () => undefined;
      let confirmOptions: { onError?: (error: unknown) => void } | undefined;
      const onConfirm = jest.fn(
        async (confirmCallOptions?: { onError?: (error: unknown) => void }) =>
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
        ...options?.routeParams,
        ...(options?.stayOnCurrentScreen ? { stayOnCurrentScreen: true } : {}),
        ...(options?.copyTradeOrigin
          ? { copyTradeOrigin: options.copyTradeOrigin }
          : {}),
      });
      const { unmount } = render(<PerpsOrderView />, { wrapper: TestWrapper });

      const submit = async () =>
        act(async () => {
          getMockTradeScreenProps().onSubmit();
          await flushAsync();
        });
      const settleConfirm = async (error?: unknown) =>
        act(async () => {
          if (error !== undefined) {
            confirmOptions?.onError?.(error);
          }
          resolveConfirm();
          await flushAsync();
        });
      const confirmDepositOnChain = async () =>
        act(async () => {
          onDepositConfirmed?.();
          await flushAsync();
        });
      const dismissSheet = () =>
        act(() => {
          mockTradeSheetOnClose?.();
        });

      return {
        onConfirm,
        handleDepositConfirm,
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
      expect(toast.dismiss).toHaveBeenCalledTimes(1);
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
      expect(toast.dismiss).not.toHaveBeenCalled();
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

  // The market page the trader came from is still below this screen, so the
  // post-order navigation has to pop back to it. Pushing a duplicate leaves the
  // order screen underneath and Back returns here instead of to Perps home.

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
    isMaxAmountKnown: true,
    setEstimatedFeeRate: jest.fn(),
    balanceForValidation: 1000,
    perpsAvailableToTrade: 1000,
    isAvailableToTradeLoading: false,
    ...overrides,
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

  describe('Rewards Points Row', () => {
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

  // Control/treatment fee-row behavior is covered in PerpsOrderView.view.test.tsx.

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
      });
    };

    // clearAllMocks keeps return values, so the funded default the rest of the
    // file relies on has to be put back by hand.
    afterEach(() => {
      jest
        .mocked(usePerpsLiveAccountStream)
        .mockReturnValue(defaultMockHooks.usePerpsLiveAccount);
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
  });

  describe('Market data fallback to route defaults', () => {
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

    it('blocks placeOrder on the Trade sheet when estimated slippage exceeds the configured cap', async () => {
      // The Trade sheet has no slippage control, so the copy must only
      // suggest reducing the order size.
      const expectedCopyKey = 'perps.slippage.exceeds_max_reduce_size';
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

      useTradeSheetRoute();
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      await act(async () => {
        await getMockTradeScreenProps().onSubmit();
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
      mockCanShareCopyTrade.mockReturnValue(true);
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

    it('opens the share sheet for a copied market order and skips the success toast', async () => {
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
    });

    it('does not close any toast when a copied market order opens the share sheet outside a deposit', async () => {
      jest.mocked(toast.dismiss).mockClear();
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
      expect(toast.dismiss).not.toHaveBeenCalled();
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

    it('does not prompt a share sheet for a Lighter order', async () => {
      mockResolvePostTradePrompt.mockReturnValue({
        kind: 'share_sheet',
        countKey,
      });
      const showToast = jest.fn();
      (usePerpsToasts as jest.Mock).mockReturnValue({
        ...mockDefaultUsePerpsToasts(),
        showToast,
      });
      (usePerpsOrderExecution as jest.Mock).mockReturnValue({
        placeOrder: jest.fn().mockResolvedValue({ success: true }),
        isPlacing: false,
      });
      useTradeSheetRoute({ stayOnCurrentScreen: true, providerId: 'lighter' });
      render(<PerpsOrderView />, { wrapper: TestWrapper });

      await act(async () => {
        await getMockTradeScreenProps().onSubmit();
      });

      expect(mockResolvePostTradePrompt).not.toHaveBeenCalled();
      expect(getPostTradeShareSession()).toBeNull();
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
      expect(toast.actionButtonLabel).toBe(
        'social_leaderboard.post_trade_share.post_to_feed',
      );

      toast.actionButtonOnPress();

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
        showToast.mock.calls.at(-1)?.[0]?.actionButtonLabel,
      ).toBeUndefined();
    });
  });
});
