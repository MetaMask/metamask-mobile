import React from 'react';
import {
  RefreshControl,
  StyleSheet,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import type { CaipChainId } from '@metamask/utils';
import {
  FeatureId,
  MetaMetricsSwapsEventSource,
  MetricsSwapType,
} from '@metamask/bridge-controller';
import { fireEvent, act } from '@testing-library/react-native';
import { merge } from 'lodash';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import { strings } from '../../../../../../../locales/i18n';
import { createBridgeTestState } from '../../../testUtils';
import {
  evmAccountAddress,
  initialState,
  solanaAccountAddress,
  solanaAccountId,
} from '../../../_mocks_/initialState';
import { createMockTokenWithBalance } from '../../../testUtils/fixtures';
import { useLimitOrderSwapInputs } from '../../../hooks/useLimitOrderSwapsInput';
import { useSwapsLimitOrderPriceAdjust } from '../../../hooks/useSwapsLimitOrderPriceAdjust';
import { useSwapsLimitOrderKeypad } from '../../../hooks/useSwapsLimitOrderKeypad';
import { useHasMissingAssetsPriceData } from '../../../hooks/useHasMissingAssetsPriceData';
import { useIsHardwareWalletForBridge } from '../../../hooks/useIsHardwareWalletForBridge';
import { useLimitOrderMinAmount } from '../../../hooks/useLimitOrderMinAmount';
import { useLimitOrders } from '../../../hooks/useLimitOrders';
import { useSentinelFeeTokenValidation } from '../../../hooks/useSentinelFeeTokenValidation';
import { LimitOrderState } from '../../../api/limitOrders/getLimitOrders/types';
import type {
  HardwareTier,
  NetworkTier,
} from '../../../../../../util/deviceCapability/types';
import {
  LIMIT_ORDERS_CONSTRAINED_REFETCH_INTERVAL,
  LIMIT_ORDERS_REFETCH_INTERVAL,
  LimitOrderExecutionType,
  LimitOrderPriceComparisonDirection,
  getSwapsLimitOrderExpirationLabel,
} from '../../../constants/limitOrders';
import { BridgeViewSelectorsIDs } from '../BridgeView.testIds';
import { OrdersTabKey } from '../../../components/OrdersTabs';
import Routes from '../../../../../../constants/navigation/Routes';
import { SwapsFeatureIdProvider } from '../../../providers/SwapsFeatureIdProvider';
import BridgeLimitOrderView from './index';
import { useAnalytics } from '../../../../../hooks/useAnalytics/useAnalytics';
import { MetaMetricsEvents } from '../../../../../../core/Analytics';
import { OrderType } from '../../../types/advancedOrders';

const expectAdvancedOrderProperties = (
  event: { category: string },
  properties: {
    location: string;
    feature_id: FeatureId;
    order_type: OrderType;
    error?: string;
  } & Record<string, unknown>,
) => {
  const { createEventBuilder } = useAnalytics();

  expect(createEventBuilder).toHaveBeenCalledWith(event);
  const callIndex = jest
    .mocked(createEventBuilder)
    .mock.calls.map((call) => call[0])
    .lastIndexOf(event);
  const added = jest.mocked(createEventBuilder).mock.results[callIndex].value
    .addProperties.mock.calls[0][0] as Record<string, unknown>;

  expect(added).toEqual(properties);
  expect(added).toHaveProperty('order_type');
};

/**
 * Unit tests for BridgeLimitOrderView orchestration (keypad footer swap,
 * dismiss/commit wiring, preset handlers, banner composition). CV covers tab
 * navigation and mock orders data; these branches need isolated hook mocks to
 * assert callback composition.
 */

jest.mock(
  '../../../../../../multichain-accounts/controllers/account-tree-controller',
  () => ({
    accountTreeControllerInit: jest.fn(() => ({
      controller: {
        state: { accountTree: { wallets: {} } },
      },
    })),
  }),
);

let mockInitialLimitOrdersTab = 'openOrders';

jest.mock('../../../hooks/useBridgeSession', () => {
  const ReactActual = jest.requireActual('react');

  return {
    useBridgeSession: () => {
      const [limitOrdersTab, setLimitOrdersTab] = ReactActual.useState(
        mockInitialLimitOrdersTab,
      );

      return {
        selectedTab: 'limit',
        renderedTab: 'limit',
        setSelectedTab: jest.fn(),
        setRenderedTab: jest.fn(),
        limitOrdersTab,
        setLimitOrdersTab,
        latestSourceBalance: {
          displayBalance: '1.0',
          atomicBalance: undefined,
        },
      };
    },
  };
});

jest.mock('../../../hooks/useBridgeQuoteData/BridgeQuoteDataContext', () => ({
  useBridgeQuoteDataContext: jest.fn(),
}));

jest.mock('../../../hooks/useInsufficientBalance', () => ({
  __esModule: true,
  default: jest.fn(() => false),
}));

jest.mock('../../../hooks/useHasSufficientGas', () => ({
  useHasSufficientGas: jest.fn(() => true),
}));

jest.mock('../../../hooks/useIsHardwareWalletForBridge', () => ({
  useIsHardwareWalletForBridge: jest.fn(() => false),
}));

jest.mock('../../../hooks/useLimitOrderSwapsInput', () => ({
  useLimitOrderSwapInputs: jest.fn(),
}));

const mockRefreshOpenOrders = jest.fn();
const mockRefreshHistory = jest.fn();

// OrdersTabs is stubbed out below, so this view's data-fetching is never
// actually exercised here; CV covers the real query wiring and rendering.
jest.mock('../../../hooks/useLimitOrders', () => ({
  useLimitOrders: jest.fn(({ states }: { states: string[] }) => ({
    orders: [],
    isLoading: false,
    isError: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: jest.fn(),
    refetch: jest.fn(),
    refresh: states.includes('OPEN')
      ? mockRefreshOpenOrders
      : mockRefreshHistory,
  })),
}));

jest.mock('../../../hooks/useSwapsLimitOrderPriceAdjust', () => ({
  useSwapsLimitOrderPriceAdjust: jest.fn(),
}));

jest.mock('../../../hooks/useSwapsLimitOrderKeypad', () => ({
  useSwapsLimitOrderKeypad: jest.fn(),
}));

jest.mock('../../../hooks/useHasMissingAssetsPriceData', () => ({
  useHasMissingAssetsPriceData: jest.fn(() => false),
}));

jest.mock('../../../hooks/useSentinelFeeTokenValidation', () => ({
  useSentinelFeeTokenValidation: jest.fn(),
}));

let mockHardwareTier: HardwareTier | null = 'HIGH';
let mockNetworkTier: NetworkTier | null = 'WIFI';

jest.mock('../../../../../../util/deviceCapability', () => ({
  getHardwareTier: () => mockHardwareTier,
}));

jest.mock('../../../../../../hooks/useNetworkTier', () => ({
  useNetworkTier: () => mockNetworkTier,
}));

const mockNavigate = jest.fn();
const mockUseIsFocused = jest.fn();

jest.mock('@react-navigation/native', () => {
  const actualNav = jest.requireActual('@react-navigation/native');
  return {
    ...actualNav,
    useIsFocused: () => mockUseIsFocused(),
    useNavigation: () => ({
      navigate: mockNavigate,
    }),
  };
});

jest.mock('../../../components/SwapsKeypad', () => {
  const ReactActual = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');

  return {
    SwapsKeypad: ReactActual.forwardRef(
      (
        {
          children,
          onLayout,
          onClose,
        }: {
          children?: React.ReactNode;
          onLayout?: (event: LayoutChangeEvent) => void;
          onClose?: () => void;
        },
        ref: React.Ref<unknown>,
      ) => {
        ReactActual.useImperativeHandle(ref, () => ({
          open: jest.fn(),
          close: jest.fn(),
          isOpen: jest.fn(() => false),
        }));

        return (
          <View
            testID="mock-swaps-keypad"
            onLayout={onLayout}
            onTouchEnd={onClose}
          >
            {children}
          </View>
        );
      },
    ),
  };
});

jest.mock('../../../hooks/useLimitOrderMinAmount', () => ({
  useLimitOrderMinAmount: jest.fn(),
}));

const mockBridgeLimitOrderFooterView = jest.fn();

jest.mock('./BridgeLimitOrderFooterView', () => ({
  BridgeLimitOrderFooterView: (props: unknown) => {
    mockBridgeLimitOrderFooterView(props);
    return null;
  },
}));

jest.mock('../../../components/SwapsInputs', () => {
  const ReactActual = jest.requireActual('react');
  const { View, Text, TextInput } = jest.requireActual('react-native');

  return {
    SwapsInputs: ({
      sourceTokenAreaTestID,
      destTokenAreaTestID,
      destTokenAmount,
      onSourceInputPress,
      onFlipPress,
    }: {
      sourceTokenAreaTestID?: string;
      destTokenAreaTestID?: string;
      destTokenAmount?: string;
      onSourceInputPress?: () => void;
      onFlipPress?: () => void;
    }) => (
      <View>
        <TextInput
          testID="limit-source-token-area-input"
          onPressIn={onSourceInputPress}
        />
        <View testID={sourceTokenAreaTestID} />
        <View testID={destTokenAreaTestID} />
        <TextInput testID="limit-dest-token-area-input" />
        <Text testID="limit-dest-token-amount">{destTokenAmount}</Text>
        <View testID="limit-flip-tokens" onTouchEnd={onFlipPress} />
      </View>
    ),
  };
});

let mockOnOrdersTabChange: ((tab: string) => void) | undefined;
let mockOrdersActiveTab: string | undefined;

jest.mock('../../../components/OrdersTabs', () => ({
  __esModule: true,
  ...jest.requireActual('../../../components/OrdersTabs'),
  default: ({
    activeTab,
    onTabChange,
  }: {
    activeTab?: string;
    onTabChange?: (tab: string) => void;
  }) => {
    mockOrdersActiveTab = activeTab;
    mockOnOrdersTabChange = onTabChange;
    return null;
  },
}));

// Each banner decides its own visibility (covered in its own test file), so
// these stubs always render to assert which banners the view composes.
jest.mock('../../../components/SwapsBanners', () => {
  const { View } = jest.requireActual('react-native');

  return {
    SwapsBanners: ({ children }: { children?: React.ReactNode }) => children,
    HardwareWalletUnsupportedBanner: () => (
      <View testID="mock-hardware-wallet-unsupported-banner" />
    ),
    MissingAssetsPriceDataBanner: () => (
      <View testID="mock-missing-assets-price-data-banner" />
    ),
    DestAssetRequireActivateBanner: () => (
      <View testID="mock-dest-asset-require-activate-banner" />
    ),
    TokenWarningBanner: () => <View testID="mock-token-warning-banner" />,
  };
});

const mockLimitOrderPriceAdjustCard = jest.fn();

jest.mock('../../../components/LimitOrderPriceAdjustCard', () => {
  const ReactActual = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');

  return {
    LimitOrderPriceAdjustCard: (props: {
      hasVisibleBanner: boolean;
      onMarketPresetPress?: () => void;
      onCustomPresetPress?: () => void;
      onLimitPriceInputPress?: () => void;
      isLimitPriceInputPressDisabled?: boolean;
    }) => {
      mockLimitOrderPriceAdjustCard(props);
      const {
        hasVisibleBanner,
        onMarketPresetPress,
        onCustomPresetPress,
        onLimitPriceInputPress,
        isLimitPriceInputPressDisabled,
      } = props;
      return (
        <View
          testID={
            hasVisibleBanner
              ? 'limit-order-price-adjust-with-banner'
              : 'limit-order-price-adjust-without-banner'
          }
        >
          <View
            testID="limit-order-limit-price-input"
            onTouchEnd={onLimitPriceInputPress}
            pointerEvents={isLimitPriceInputPressDisabled ? 'none' : 'auto'}
          />
          <View
            testID="limit-order-market-preset"
            onTouchEnd={onMarketPresetPress}
          />
          <View
            testID="limit-order-custom-preset"
            onTouchEnd={onCustomPresetPress}
          />
        </View>
      );
    },
  };
});

jest.mock('../../../components/LimitOrderDetails', () => {
  const ReactActual = jest.requireActual('react');
  const { View, Text } = jest.requireActual('react-native');

  return {
    __esModule: true,
    default: ({
      costTolerance,
      onCostTolerancePress,
      expiration,
      onExpirationPress,
    }: {
      costTolerance: string;
      onCostTolerancePress: () => void;
      expiration: string;
      onExpirationPress: () => void;
    }) => (
      <View>
        <View
          testID="limit-order-details-expiration-row"
          onTouchEnd={onExpirationPress}
        >
          <Text>{expiration}</Text>
        </View>
        <View
          testID="limit-order-details-cost-tolerance-row"
          onTouchEnd={onCostTolerancePress}
        >
          <Text>{costTolerance}</Text>
        </View>
      </View>
    ),
  };
});

const mockSourceToken = createMockTokenWithBalance({
  symbol: 'ETH',
  name: 'Ether',
});
const mockDestToken = createMockTokenWithBalance({
  symbol: 'USDC',
});

const mockCommitCustomPercent = jest.fn();
const mockCloseKeypad = jest.fn();
const mockHandleMarketPress = jest.fn();
const mockHandleCustomPress = jest.fn();
const mockFocusCustomPercent = jest.fn();
const mockFocusAmount = jest.fn();
const mockFocusLimitPrice = jest.fn();
const mockHandleKeypadClose = jest.fn();
const mockHandleFlipTokensPress = jest.fn();

let mockIsAmountFocused = false;
let mockIsCustomPercentFocused = false;
let mockSourceAmount = '';

function buildSwapInputsMock() {
  return {
    destToken: mockDestToken,
    enabledChainIds: ['eip155:1'] as CaipChainId[],
    handleDestTokenPress: jest.fn(),
    handleFlipTokensPress: mockHandleFlipTokensPress,
    handleSourceMaxPress: jest.fn(),
    handleSourcePresetAmountSelect: jest.fn(),
    handleSourceTokenPress: jest.fn(),
    isFlipDisabled: false,
    isSourceNetworkGasSponsored: false,
    sourceAmount: mockSourceAmount,
    sourceAmountInput: {
      amount: mockSourceAmount,
      selection: undefined,
      handleFocus: jest.fn(),
      handleSelectionChange: jest.fn(),
      canToggle: false,
      fiatRate: undefined,
      handleToggle: jest.fn(),
      inputPrefix: undefined,
      secondaryValue: undefined,
      balanceCheckAmount: undefined,
      keypadValue: mockSourceAmount,
      keypadCurrency: 'ETH',
      keypadDecimals: 18,
      handleKeypadChange: jest.fn(),
      resetToTokenMode: jest.fn(),
      syncFiatAmountToTokenAmount: jest.fn(),
      isFiatMode: false,
    },
    sourceToken: mockSourceToken,
  };
}

function buildPriceAdjustMock() {
  return {
    commitCustomPercent: mockCommitCustomPercent,
    counterFiatRate: undefined,
    counterToken: mockSourceToken,
    customValue: '',
    handleCustomPress: mockHandleCustomPress,
    handleCustomValueChange: jest.fn(),
    handleLimitPriceChange: jest.fn(),
    handleMarketPress: mockHandleMarketPress,
    handlePercentPress: jest.fn(),
    isCustomActive: false,
    isLimitFiatMode: false,
    isLimitPriceLoading: false,
    executionType: LimitOrderExecutionType.SELL,
    limitPrice: '1',
    limitPriceDecimals: 18,
    marketComparison: undefined,
    isTriggerPriceNearMarket: false,
    priceComparisonDirection: LimitOrderPriceComparisonDirection.AT_OR_ABOVE,
    onAmountTypeTogglePress: undefined,
    onQuoteUnitPress: jest.fn(),
    quotedSymbol: 'USDC',
    quotedToken: mockSourceToken,
    secondaryValue: undefined,
    value: '1',
  };
}

function buildKeypadMock() {
  return {
    close: mockCloseKeypad,
    customPercentSelection: undefined,
    focusAmount: mockFocusAmount,
    focusCustomPercent: mockFocusCustomPercent,
    focusLimitPrice: mockFocusLimitPrice,
    handleChange: jest.fn(),
    handleCustomPercentSelectionChange: jest.fn(),
    handleKeypadClose: mockHandleKeypadClose,
    handleLimitPriceSelectionChange: jest.fn(),
    isAmountFocused: mockIsAmountFocused,
    isCustomPercentFocused: mockIsCustomPercentFocused,
    isCustomPercentKeypadOpen: mockIsCustomPercentFocused,
    keypadProps: {
      value: mockSourceAmount,
      currency: 'ETH',
      decimals: 18,
    },
    keypadRef: { current: null },
    limitPriceSelection: undefined,
  };
}

function getLimitOrderView() {
  return (
    <SwapsFeatureIdProvider featureId={FeatureId.LIMIT_ORDER}>
      <BridgeLimitOrderView
        location={MetaMetricsSwapsEventSource.TransactionDetails}
      />
    </SwapsFeatureIdProvider>
  );
}

function renderLimitOrderView(
  bridgeReducerOverrides: NonNullable<
    Parameters<typeof createBridgeTestState>[0]
  >['bridgeReducerOverrides'] = {},
) {
  return renderWithProvider(getLimitOrderView(), {
    state: createBridgeTestState({
      bridgeReducerOverrides: {
        sourceToken: mockSourceToken,
        ...bridgeReducerOverrides,
      },
    }),
  });
}

describe('BridgeLimitOrderView', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsAmountFocused = false;
    mockIsCustomPercentFocused = false;
    mockSourceAmount = '';
    mockHardwareTier = 'HIGH';
    mockNetworkTier = 'WIFI';
    mockUseIsFocused.mockReturnValue(true);
    mockInitialLimitOrdersTab = OrdersTabKey.OpenOrders;
    mockOrdersActiveTab = undefined;

    jest
      .mocked(useLimitOrderSwapInputs)
      .mockImplementation(() => buildSwapInputsMock());
    jest
      .mocked(useSwapsLimitOrderPriceAdjust)
      .mockImplementation(() => buildPriceAdjustMock());
    jest
      .mocked(useSwapsLimitOrderKeypad)
      .mockImplementation(() => buildKeypadMock());
    jest.mocked(useHasMissingAssetsPriceData).mockReturnValue(false);
    jest.mocked(useIsHardwareWalletForBridge).mockReturnValue(false);
    jest.mocked(useLimitOrderMinAmount).mockReturnValue({
      formattedMinAmountInSelectedCurrency: '$50.00',
      hasError: false,
      minAmountUsd: 50,
      isBelowMinAmount: false,
    });
    jest.mocked(useSentinelFeeTokenValidation).mockReturnValue({
      isValid: true,
      retry: jest.fn(),
    });
  });

  it('renders the limit order container and source token input', () => {
    const { getByTestId } = renderLimitOrderView();

    expect(
      getByTestId(BridgeViewSelectorsIDs.LIMIT_ORDER_CONTAINER),
    ).toBeOnTheScreen();
    expect(
      getByTestId(BridgeViewSelectorsIDs.LIMIT_SOURCE_TOKEN_INPUT),
    ).toBeOnTheScreen();
    expect(
      getByTestId(BridgeViewSelectorsIDs.LIMIT_DEST_TOKEN_INPUT),
    ).toBeOnTheScreen();
  });

  it('lets the limit price keypad take the decimals the limit price is set with', () => {
    jest.mocked(useSwapsLimitOrderPriceAdjust).mockImplementation(() => ({
      ...buildPriceAdjustMock(),
      limitPriceDecimals: 11,
    }));

    renderLimitOrderView();

    expect(useSwapsLimitOrderKeypad).toHaveBeenCalledWith(
      expect.objectContaining({ limitPriceDecimals: 11 }),
    );
  });

  it('renders the destination amount the source amount buys at the limit price', () => {
    mockSourceAmount = '2';
    jest.mocked(useSwapsLimitOrderPriceAdjust).mockImplementation(() => ({
      ...buildPriceAdjustMock(),
      limitPrice: '3000',
    }));

    const { getByTestId } = renderLimitOrderView();

    // 2 * 3000 = 6000
    expect(getByTestId('limit-dest-token-amount')).toHaveTextContent('6000');
  });

  it.each([{ sourceAmount: '' }, { sourceAmount: '0' }])(
    'leaves the destination amount undefined when the source amount is "$sourceAmount"',
    ({ sourceAmount }) => {
      mockSourceAmount = sourceAmount;

      const { getByTestId } = renderLimitOrderView();

      // Undefined lets the input fall back to its muted "0" placeholder
      // instead of rendering a real zero value.
      expect(getByTestId('limit-dest-token-amount')).toHaveTextContent('');
    },
  );

  it('flips the tokens with the destination amount as the new source amount', () => {
    mockSourceAmount = '2';
    jest.mocked(useSwapsLimitOrderPriceAdjust).mockImplementation(() => ({
      ...buildPriceAdjustMock(),
      limitPrice: '3000',
    }));

    const { getByTestId } = renderLimitOrderView();

    fireEvent(getByTestId('limit-flip-tokens'), 'touchEnd');

    expect(mockHandleFlipTokensPress).toHaveBeenCalledWith('6000');
  });

  it('flips the tokens without an amount when the destination amount is zero', () => {
    mockSourceAmount = '';

    const { getByTestId } = renderLimitOrderView();

    fireEvent(getByTestId('limit-flip-tokens'), 'touchEnd');

    expect(mockHandleFlipTokensPress).toHaveBeenCalledWith(undefined);
  });

  it('does not render recurring You get copy on the dest token row', () => {
    const { queryByText } = renderLimitOrderView();

    expect(
      queryByText(strings('bridge.recurring.you_get')),
    ).not.toBeOnTheScreen();
  });

  it('renders amount quick picks when the amount keypad is focused without a source amount', () => {
    mockIsAmountFocused = true;
    mockSourceAmount = '';

    const { getByText, queryByTestId } = renderLimitOrderView();

    expect(getByText('25%')).toBeOnTheScreen();
    expect(
      queryByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON_KEYPAD),
    ).not.toBeOnTheScreen();
  });

  it('renders the keypad confirm button when the amount keypad is focused with a non-zero source amount', () => {
    mockIsAmountFocused = true;
    mockSourceAmount = '2';

    const { getByTestId, queryByText } = renderLimitOrderView();

    expect(
      getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON_KEYPAD),
    ).toBeOnTheScreen();
    expect(queryByText('25%')).not.toBeOnTheScreen();
    expect(
      getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON_KEYPAD).props
        .accessibilityState?.disabled,
    ).toBeFalsy();
    expect(
      getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON_KEYPAD).props
        .accessibilityState?.busy,
    ).not.toBe(true);
  });

  it('renders the keypad confirm button when the limit price keypad is focused with a non-zero source amount', () => {
    mockIsAmountFocused = false;
    mockIsCustomPercentFocused = false;
    mockSourceAmount = '2';

    const { getByTestId } = renderLimitOrderView();

    expect(
      getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON_KEYPAD),
    ).toBeOnTheScreen();
  });

  it('disables the keypad confirm button when the limit price is zero', () => {
    mockSourceAmount = '2';
    jest.mocked(useSwapsLimitOrderPriceAdjust).mockImplementation(() => ({
      ...buildPriceAdjustMock(),
      limitPrice: '0',
      value: '0',
    }));

    const { getByTestId } = renderLimitOrderView();

    expect(
      getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON_KEYPAD).props
        .accessibilityState?.disabled,
    ).toBe(true);
  });

  it('disables the keypad confirm button without a loading state when a traded asset has no price data', () => {
    mockIsAmountFocused = true;
    mockSourceAmount = '2';
    jest.mocked(useHasMissingAssetsPriceData).mockReturnValue(true);

    const { getByTestId } = renderLimitOrderView();

    expect(
      getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON_KEYPAD).props
        .accessibilityState?.disabled,
    ).toBe(true);
    expect(
      getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON_KEYPAD).props
        .accessibilityState?.busy,
    ).not.toBe(true);
    expect(
      getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON_KEYPAD),
    ).toHaveTextContent(strings('bridge.limit.create_order'));
  });

  it('disables the keypad confirm button for a hardware wallet account', () => {
    // Limit orders cannot be signed by a hardware wallet. Quote fetching used
    // to block this implicitly; the view now gates the CTA directly.
    mockIsAmountFocused = true;
    mockSourceAmount = '2';
    jest.mocked(useIsHardwareWalletForBridge).mockReturnValue(true);

    const { getByTestId } = renderLimitOrderView();

    expect(
      getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON_KEYPAD).props
        .accessibilityState?.disabled,
    ).toBe(true);
  });

  it('disables the keypad confirm button for an unSentinel fee-token pair', () => {
    mockIsAmountFocused = true;
    mockSourceAmount = '2';
    jest.mocked(useSentinelFeeTokenValidation).mockReturnValue({
      isValid: false,
      reason: 'unsupported-pair',
      supportedTokenSymbols: ['ETH', 'USDC'],
      retry: jest.fn(),
    });

    const { getByTestId } = renderLimitOrderView();

    expect(
      getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON_KEYPAD).props
        .accessibilityState?.disabled,
    ).toBe(true);
  });

  it('disables the keypad confirm button and shows the minimum when the amount is below it', () => {
    mockIsAmountFocused = true;
    mockSourceAmount = '0.001';
    jest.mocked(useLimitOrderMinAmount).mockReturnValue({
      formattedMinAmountInSelectedCurrency: '€40.00',
      hasError: false,
      minAmountUsd: 50,
      isBelowMinAmount: true,
    });

    const { getByTestId } = renderLimitOrderView();

    expect(
      getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON_KEYPAD).props
        .accessibilityState?.disabled,
    ).toBe(true);
    expect(
      getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON_KEYPAD),
    ).toHaveTextContent(
      strings('bridge.limit.min_order_amount', { amount: '€40.00' }),
    );
  });

  it('fails closed when the minimum cannot be validated', () => {
    mockIsAmountFocused = true;
    mockSourceAmount = '2';
    jest.mocked(useLimitOrderMinAmount).mockReturnValue({
      formattedMinAmountInSelectedCurrency: undefined,
      hasError: true,
      minAmountUsd: 50,
      isBelowMinAmount: false,
    });

    const { getByTestId } = renderLimitOrderView();
    const confirmButton = getByTestId(
      BridgeViewSelectorsIDs.CONFIRM_BUTTON_KEYPAD,
    );
    fireEvent.press(confirmButton);

    expect(confirmButton.props.accessibilityState?.disabled).toBe(true);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('checks the source token and amount against the minimum', () => {
    mockSourceAmount = '0.001';

    renderLimitOrderView();

    expect(useLimitOrderMinAmount).toHaveBeenCalledWith({
      sourceToken: mockSourceToken,
      sourceAmount: '0.001',
    });
  });

  it('disables the footer confirm button and shows the minimum when the amount is below it', () => {
    jest.mocked(useLimitOrderMinAmount).mockReturnValue({
      formattedMinAmountInSelectedCurrency: '£1.00',
      hasError: false,
      minAmountUsd: 1,
      isBelowMinAmount: true,
    });

    renderLimitOrderView();

    expect(mockBridgeLimitOrderFooterView).toHaveBeenLastCalledWith(
      expect.objectContaining({
        ctaDisabled: true,
        ctaLabel: strings('bridge.limit.min_order_amount', {
          amount: '£1.00',
        }),
      }),
    );
  });

  it('disables the footer confirm button when the limit price is zero', () => {
    jest.mocked(useSwapsLimitOrderPriceAdjust).mockImplementation(() => ({
      ...buildPriceAdjustMock(),
      limitPrice: '0',
      value: '0',
    }));

    renderLimitOrderView();

    expect(mockBridgeLimitOrderFooterView).toHaveBeenLastCalledWith(
      expect.objectContaining({
        ctaDisabled: true,
      }),
    );
  });

  it('enables the footer confirm button with the create order label when the amount meets the minimum', () => {
    renderLimitOrderView();

    expect(mockBridgeLimitOrderFooterView).toHaveBeenLastCalledWith(
      expect.objectContaining({
        ctaDisabled: false,
        ctaLabel: strings('bridge.limit.create_order'),
      }),
    );
  });

  it('composes the token warning, activation, hardware wallet, and missing price banners', () => {
    const { getByTestId } = renderLimitOrderView();

    expect(
      getByTestId('mock-hardware-wallet-unsupported-banner'),
    ).toBeOnTheScreen();
    expect(getByTestId('mock-token-warning-banner')).toBeOnTheScreen();
    expect(
      getByTestId('mock-dest-asset-require-activate-banner'),
    ).toBeOnTheScreen();
    expect(
      getByTestId('mock-missing-assets-price-data-banner'),
    ).toBeOnTheScreen();
  });

  it('commits the custom percent and closes the keypad when dismiss runs while custom percent is focused', () => {
    mockIsCustomPercentFocused = true;

    const { getByTestId } = renderLimitOrderView();

    fireEvent(
      getByTestId(BridgeViewSelectorsIDs.LIMIT_ORDER_DISMISS_AREA),
      'responderRelease',
    );

    expect(mockCommitCustomPercent).toHaveBeenCalledTimes(1);
    expect(mockCloseKeypad).toHaveBeenCalledTimes(1);
  });

  it('closes the keypad without committing custom percent when dismiss runs while custom percent is not focused', () => {
    mockIsCustomPercentFocused = false;

    const { getByTestId } = renderLimitOrderView();

    fireEvent(
      getByTestId(BridgeViewSelectorsIDs.LIMIT_ORDER_DISMISS_AREA),
      'responderRelease',
    );

    expect(mockCommitCustomPercent).not.toHaveBeenCalled();
    expect(mockCloseKeypad).toHaveBeenCalledTimes(1);
  });

  it('commits custom percent when source amount is pressed while custom percent is focused', () => {
    mockIsCustomPercentFocused = true;

    const { getByTestId } = renderLimitOrderView();

    fireEvent(getByTestId('limit-source-token-area-input'), 'pressIn');

    expect(mockCommitCustomPercent).toHaveBeenCalledTimes(1);
    expect(mockFocusAmount).toHaveBeenCalledTimes(1);
  });

  it('commits custom percent when limit price is pressed while custom percent is focused', () => {
    mockIsCustomPercentFocused = true;

    const { getByTestId } = renderLimitOrderView();

    fireEvent(getByTestId('limit-order-limit-price-input'), 'touchEnd');

    expect(mockCommitCustomPercent).toHaveBeenCalledTimes(1);
    expect(mockFocusLimitPrice).toHaveBeenCalledTimes(1);
  });

  it('disables limit price input presses while the custom percent keypad is open', () => {
    mockIsCustomPercentFocused = true;

    const { getByTestId } = renderLimitOrderView();

    expect(
      getByTestId('limit-order-limit-price-input').props.pointerEvents,
    ).toBe('none');
  });

  it('tells the keypad hook when the keypad closes', () => {
    const { getByTestId } = renderLimitOrderView();

    fireEvent(getByTestId('mock-swaps-keypad'), 'touchEnd');

    expect(mockHandleKeypadClose).toHaveBeenCalledTimes(1);
  });

  it('enables limit price input presses while the custom percent keypad is closed', () => {
    mockIsCustomPercentFocused = false;

    const { getByTestId } = renderLimitOrderView();

    expect(
      getByTestId('limit-order-limit-price-input').props.pointerEvents,
    ).toBe('auto');
  });

  it('does not commit custom percent when source amount is pressed while custom percent is not focused', () => {
    mockIsCustomPercentFocused = false;

    const { getByTestId } = renderLimitOrderView();

    fireEvent(getByTestId('limit-source-token-area-input'), 'pressIn');

    expect(mockCommitCustomPercent).not.toHaveBeenCalled();
    expect(mockFocusAmount).toHaveBeenCalledTimes(1);
  });

  it('calls handleMarketPress and closes the keypad when the market preset is pressed', () => {
    const { getByTestId } = renderLimitOrderView();

    fireEvent(getByTestId('limit-order-market-preset'), 'touchEnd');

    expect(mockHandleMarketPress).toHaveBeenCalledTimes(1);
    expect(mockCloseKeypad).toHaveBeenCalledTimes(1);
    expect(mockCommitCustomPercent).not.toHaveBeenCalled();
  });

  it('calls handleCustomPress and focuses custom percent when the custom preset is pressed', () => {
    const { getByTestId } = renderLimitOrderView();

    fireEvent(getByTestId('limit-order-custom-preset'), 'touchEnd');

    expect(mockHandleCustomPress).toHaveBeenCalledTimes(1);
    expect(mockFocusCustomPercent).toHaveBeenCalledTimes(1);
  });

  describe('keypad overlap', () => {
    const layoutEvent = (layout: { y?: number; height?: number }) => ({
      nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 0, ...layout } },
    });

    const getContentPaddingBottom = (scroll: { props: unknown }) =>
      StyleSheet.flatten(
        (scroll.props as { contentContainerStyle?: StyleProp<ViewStyle> })
          .contentContainerStyle,
      )?.paddingBottom;

    it('pads the scroll content by the part of it the keypad covers', () => {
      const { getByTestId } = renderLimitOrderView();
      const scroll = getByTestId(BridgeViewSelectorsIDs.LIMIT_ORDER_SCROLL);

      expect(getContentPaddingBottom(scroll)).toBe(0);

      act(() => {
        fireEvent(scroll, 'layout', layoutEvent({ height: 600 }));
        fireEvent(
          getByTestId('mock-swaps-keypad'),
          'layout',
          layoutEvent({ y: 350, height: 300 }),
        );
      });

      expect(
        getContentPaddingBottom(
          getByTestId(BridgeViewSelectorsIDs.LIMIT_ORDER_SCROLL),
        ),
      ).toBe(250);
    });

    it('removes the padding when the keypad closes', () => {
      const { getByTestId } = renderLimitOrderView();

      act(() => {
        fireEvent(
          getByTestId(BridgeViewSelectorsIDs.LIMIT_ORDER_SCROLL),
          'layout',
          layoutEvent({ height: 600 }),
        );
        fireEvent(
          getByTestId('mock-swaps-keypad'),
          'layout',
          layoutEvent({ y: 350, height: 300 }),
        );
      });
      act(() => {
        fireEvent(getByTestId('mock-swaps-keypad'), 'touchEnd');
      });

      expect(
        getContentPaddingBottom(
          getByTestId(BridgeViewSelectorsIDs.LIMIT_ORDER_SCROLL),
        ),
      ).toBe(0);
    });
  });

  it('renders the price adjust card without banner spacing before banners report layout height', () => {
    const { getByTestId, queryByTestId } = renderLimitOrderView();

    expect(
      getByTestId('limit-order-price-adjust-without-banner'),
    ).toBeOnTheScreen();
    expect(
      queryByTestId('limit-order-price-adjust-with-banner'),
    ).not.toBeOnTheScreen();
  });

  it('displays 3% when the cost tolerance is not set', () => {
    const { getByText } = renderLimitOrderView();

    expect(getByText('3%')).toBeOnTheScreen();
  });

  it('keeps the session cost tolerance when the limit orders screen mounts', () => {
    const { getByText, store } = renderLimitOrderView({
      limitOrderCostTolerance: '3',
    });

    expect(getByText('3%')).toBeOnTheScreen();
    expect(store.getState().bridge.limitOrderCostTolerance).toBe('3');
  });

  it('renders the expiration preset selected earlier in the session', () => {
    const { getByText, store } = renderLimitOrderView({
      limitOrderExpirationMinutes: 10080,
    });

    expect(
      getByText(getSwapsLimitOrderExpirationLabel(10080)),
    ).toBeOnTheScreen();
    expect(store.getState().bridge.limitOrderExpirationMinutes).toBe(10080);
  });

  it('navigates to the limit order default cost tolerance modal when the cost tolerance row is pressed', () => {
    const { getByTestId } = renderLimitOrderView();

    fireEvent(
      getByTestId('limit-order-details-cost-tolerance-row'),
      'touchEnd',
    );

    expect(mockNavigate).toHaveBeenCalledWith(Routes.BRIDGE.MODALS.ROOT, {
      screen:
        Routes.BRIDGE.MODALS.SWAPS_LIMIT_ORDER_DEFAULT_COST_TOLERANCE_MODAL,
    });
  });

  it('displays 1 hour as the default expiration', () => {
    const { getByText } = renderLimitOrderView();

    expect(getByText(getSwapsLimitOrderExpirationLabel(60))).toBeOnTheScreen();
  });

  it('navigates to the expiration modal when the expiration row is pressed', () => {
    const { getByTestId } = renderLimitOrderView();

    fireEvent(getByTestId('limit-order-details-expiration-row'), 'touchEnd');

    expect(mockNavigate).toHaveBeenCalledWith(Routes.BRIDGE.MODALS.ROOT, {
      screen: Routes.BRIDGE.MODALS.SWAPS_LIMIT_ORDER_EXPIRATION_MODAL,
      params: {
        selectedMinutes: 60,
        onSelect: expect.any(Function),
      },
    });
  });

  it('submits the session expiration to the confirmation modal', () => {
    mockIsAmountFocused = true;
    mockSourceAmount = '2';
    const { getByTestId } = renderLimitOrderView({
      limitOrderExpirationMinutes: 10080,
      limitOrderCostTolerance: '0.5',
    });

    fireEvent.press(getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON_KEYPAD));

    expect(mockNavigate).toHaveBeenCalledWith(
      Routes.BRIDGE.MODALS.ROOT,
      expect.objectContaining({
        screen: Routes.BRIDGE.MODALS.LIMIT_ORDER_CONFIRMATION_MODAL,
        params: expect.objectContaining({
          expiry: getSwapsLimitOrderExpirationLabel(10080),
          order: expect.objectContaining({
            expiresInMinutes: 10080,
          }),
        }),
      }),
    );
  });

  it('hands the entry point location to the confirmation modal', () => {
    mockIsAmountFocused = true;
    mockSourceAmount = '2';
    const { getByTestId } = renderLimitOrderView();

    fireEvent.press(getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON_KEYPAD));

    expect(mockNavigate).toHaveBeenCalledWith(
      Routes.BRIDGE.MODALS.ROOT,
      expect.objectContaining({
        screen: Routes.BRIDGE.MODALS.LIMIT_ORDER_CONFIRMATION_MODAL,
        params: expect.objectContaining({
          location: MetaMetricsSwapsEventSource.TransactionDetails,
        }),
      }),
    );
  });

  it('navigates to the confirmation modal with the fiat limit price as entered', () => {
    mockIsAmountFocused = true;
    mockSourceAmount = '2';
    jest.mocked(useSwapsLimitOrderPriceAdjust).mockImplementation(() => ({
      ...buildPriceAdjustMock(),
      isLimitFiatMode: true,
      limitPrice: '3000',
      executionType: LimitOrderExecutionType.SELL,
      priceComparisonDirection: LimitOrderPriceComparisonDirection.AT_OR_ABOVE,
    }));

    const { getByTestId } = renderLimitOrderView();

    fireEvent.press(getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON_KEYPAD));

    expect(mockNavigate).toHaveBeenCalledWith(
      Routes.BRIDGE.MODALS.ROOT,
      expect.objectContaining({
        screen: Routes.BRIDGE.MODALS.LIMIT_ORDER_CONFIRMATION_MODAL,
        params: expect.objectContaining({
          triggerPrice: expect.not.stringContaining(mockSourceToken.symbol),
          // Handed over as entered: the confirmation sheet converts it to USD
          // with the rate live when the order is created.
          triggerInput: {
            executionType: LimitOrderExecutionType.SELL,
            isLimitFiatMode: true,
            limitPrice: '3000',
            priceComparisonDirection:
              LimitOrderPriceComparisonDirection.AT_OR_ABOVE,
          },
        }),
      }),
    );
  });

  it('navigates to the confirmation modal with a limit price quoted in token units', () => {
    mockIsAmountFocused = true;
    mockSourceAmount = '2';
    jest.mocked(useSwapsLimitOrderPriceAdjust).mockImplementation(() => ({
      ...buildPriceAdjustMock(),
      counterToken: mockDestToken,
      isLimitFiatMode: false,
      limitPrice: '0.04',
      priceComparisonDirection: LimitOrderPriceComparisonDirection.AT_OR_BELOW,
      value: '0.04',
    }));

    const { getByTestId } = renderLimitOrderView();

    fireEvent.press(getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON_KEYPAD));

    expect(mockNavigate).toHaveBeenCalledWith(
      Routes.BRIDGE.MODALS.ROOT,
      expect.objectContaining({
        params: expect.objectContaining({
          triggerPrice: '0.04 USDC',
          triggerInput: expect.objectContaining({
            isLimitFiatMode: false,
            limitPrice: '0.04',
            priceComparisonDirection:
              LimitOrderPriceComparisonDirection.AT_OR_BELOW,
          }),
        }),
      }),
    );
  });

  it('condenses the leading zeros of a tiny limit price quoted in token units', () => {
    mockIsAmountFocused = true;
    mockSourceAmount = '2';
    jest.mocked(useSwapsLimitOrderPriceAdjust).mockImplementation(() => ({
      ...buildPriceAdjustMock(),
      counterToken: mockDestToken,
      isLimitFiatMode: false,
      limitPrice: '0.00000000174697',
      value: '0.00000000174697',
    }));

    const { getByTestId } = renderLimitOrderView();

    fireEvent.press(getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON_KEYPAD));

    expect(mockNavigate).toHaveBeenCalledWith(
      Routes.BRIDGE.MODALS.ROOT,
      expect.objectContaining({
        params: expect.objectContaining({
          triggerPrice: '0.0₈1746 USDC',
        }),
      }),
    );
  });

  it('condenses the leading zeros of a tiny fiat limit price', () => {
    mockIsAmountFocused = true;
    mockSourceAmount = '2';
    jest.mocked(useSwapsLimitOrderPriceAdjust).mockImplementation(() => ({
      ...buildPriceAdjustMock(),
      isLimitFiatMode: true,
      limitPrice: '0.000003747',
      value: '0.000003747',
    }));

    const { getByTestId } = renderLimitOrderView();

    fireEvent.press(getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON_KEYPAD));

    expect(mockNavigate).toHaveBeenCalledWith(
      Routes.BRIDGE.MODALS.ROOT,
      expect.objectContaining({
        params: expect.objectContaining({
          triggerPrice: '$0.0₅3747',
        }),
      }),
    );
  });

  it('navigates to the confirmation modal with the destination amount estimated at the limit price', () => {
    mockIsAmountFocused = true;
    mockSourceAmount = '2';
    jest.mocked(useSwapsLimitOrderPriceAdjust).mockImplementation(() => ({
      ...buildPriceAdjustMock(),
      counterToken: mockDestToken,
      executionType: LimitOrderExecutionType.SELL,
      isLimitFiatMode: false,
      limitPrice: '0.04',
      value: '0.04',
    }));

    const { getByTestId } = renderLimitOrderView();

    fireEvent.press(getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON_KEYPAD));

    expect(mockNavigate).toHaveBeenCalledWith(
      Routes.BRIDGE.MODALS.ROOT,
      expect.objectContaining({
        screen: Routes.BRIDGE.MODALS.LIMIT_ORDER_CONFIRMATION_MODAL,
        params: expect.objectContaining({
          estReceivingAmount: '0.08 USDC',
        }),
      }),
    );
  });

  it('saves the selected expiration in minutes when the modal selects an option', () => {
    const { getByTestId, getByText, queryByText, store } =
      renderLimitOrderView();

    fireEvent(getByTestId('limit-order-details-expiration-row'), 'touchEnd');

    const navigateConfig = mockNavigate.mock.calls[0][1] as {
      params: { onSelect: (minutes: number) => void };
    };
    act(() => {
      navigateConfig.params.onSelect(10080);
    });

    expect(
      getByText(getSwapsLimitOrderExpirationLabel(10080)),
    ).toBeOnTheScreen();
    expect(queryByText(getSwapsLimitOrderExpirationLabel(60))).toBeNull();
    expect(store.getState().bridge.limitOrderExpirationMinutes).toBe(10080);
  });

  it('loads the open orders and the order history in their own states', () => {
    renderLimitOrderView();

    expect(useLimitOrders).toHaveBeenCalledWith(
      expect.objectContaining({
        states: [
          LimitOrderState.Open,
          LimitOrderState.Executing,
          LimitOrderState.Submitted,
        ],
      }),
    );
    expect(useLimitOrders).toHaveBeenCalledWith(
      expect.objectContaining({
        states: [
          LimitOrderState.Filled,
          LimitOrderState.Cancelled,
          LimitOrderState.Expired,
          LimitOrderState.Failed,
        ],
      }),
    );
  });

  it('loads the orders of the EVM account of the selected group when a non-EVM account is selected', () => {
    renderWithProvider(getLimitOrderView(), {
      state: createBridgeTestState(
        { bridgeReducerOverrides: { sourceToken: mockSourceToken } },
        merge({}, initialState, {
          engine: {
            backgroundState: {
              AccountsController: {
                internalAccounts: { selectedAccount: solanaAccountId },
              },
            },
          },
        }),
      ),
    });

    expect(useLimitOrders).toHaveBeenCalledWith(
      expect.objectContaining({
        walletAddress: evmAccountAddress,
        states: expect.arrayContaining([LimitOrderState.Open]),
      }),
    );
    expect(useLimitOrders).toHaveBeenCalledWith(
      expect.objectContaining({
        walletAddress: evmAccountAddress,
        states: expect.arrayContaining([LimitOrderState.Filled]),
      }),
    );
    expect(useLimitOrders).not.toHaveBeenCalledWith(
      expect.objectContaining({ walletAddress: solanaAccountAddress }),
    );
  });

  it('only enables the orders of the selected orders tab', () => {
    renderLimitOrderView();

    expect(useLimitOrders).toHaveBeenLastCalledWith(
      expect.objectContaining({
        states: expect.arrayContaining([LimitOrderState.Filled]),
        enabled: false,
      }),
    );

    act(() => {
      mockOnOrdersTabChange?.(OrdersTabKey.History);
    });

    expect(useLimitOrders).toHaveBeenLastCalledWith(
      expect.objectContaining({
        states: expect.arrayContaining([LimitOrderState.Filled]),
        enabled: true,
      }),
    );
    expect(useLimitOrders).toHaveBeenCalledWith(
      expect.objectContaining({
        states: expect.arrayContaining([LimitOrderState.Open]),
        enabled: false,
      }),
    );
    expect(mockOrdersActiveTab).toBe(OrdersTabKey.History);
  });

  it('shows the orders tab held in the bridge session', () => {
    mockInitialLimitOrdersTab = OrdersTabKey.History;

    renderLimitOrderView();

    expect(mockOrdersActiveTab).toBe(OrdersTabKey.History);
    expect(useLimitOrders).toHaveBeenLastCalledWith(
      expect.objectContaining({
        states: expect.arrayContaining([LimitOrderState.Filled]),
        enabled: true,
      }),
    );
  });

  it.each([
    {
      hardwareTier: 'HIGH',
      networkTier: 'WIFI',
      expected: LIMIT_ORDERS_REFETCH_INTERVAL,
    },
    {
      hardwareTier: 'LOW',
      networkTier: 'FAST_CELLULAR',
      expected: LIMIT_ORDERS_REFETCH_INTERVAL,
    },
    {
      hardwareTier: 'HIGH',
      networkTier: 'SLOW_CELLULAR',
      expected: LIMIT_ORDERS_REFETCH_INTERVAL,
    },
    {
      hardwareTier: 'LOW',
      networkTier: null,
      expected: LIMIT_ORDERS_REFETCH_INTERVAL,
    },
    {
      hardwareTier: null,
      networkTier: 'SLOW_CELLULAR',
      expected: LIMIT_ORDERS_REFETCH_INTERVAL,
    },
    {
      hardwareTier: 'LOW',
      networkTier: 'SLOW_CELLULAR',
      expected: LIMIT_ORDERS_CONSTRAINED_REFETCH_INTERVAL,
    },
    { hardwareTier: 'HIGH', networkTier: 'NONE', expected: undefined },
  ] as {
    hardwareTier: HardwareTier | null;
    networkTier: NetworkTier | null;
    expected: number | undefined;
  }[])(
    'refetches the orders every $expected ms on $hardwareTier hardware over $networkTier network',
    ({ hardwareTier, networkTier, expected }) => {
      mockHardwareTier = hardwareTier;
      mockNetworkTier = networkTier;

      renderLimitOrderView();

      const calls = jest.mocked(useLimitOrders).mock.calls;
      expect(calls.length).toBeGreaterThan(0);
      calls.forEach(([params]) => {
        expect(params.refetchInterval).toBe(expected);
      });
    },
  );

  it('does not poll either orders query while the screen is hidden', () => {
    mockUseIsFocused.mockReturnValue(false);

    renderLimitOrderView();

    const calls = jest.mocked(useLimitOrders).mock.calls;
    expect(calls.length).toBeGreaterThan(0);
    calls.forEach(([params]) => {
      expect(params.refetchInterval).toBeUndefined();
    });
  });

  describe('limit price loading', () => {
    it.each([true, false])(
      'passes isLimitPriceLoading %s from the price adjust hook to the card',
      (isLimitPriceLoading) => {
        jest.mocked(useSwapsLimitOrderPriceAdjust).mockImplementation(() => ({
          ...buildPriceAdjustMock(),
          isLimitPriceLoading,
        }));

        renderLimitOrderView();

        expect(mockLimitOrderPriceAdjustCard).toHaveBeenLastCalledWith(
          expect.objectContaining({ isLimitPriceLoading }),
        );
      },
    );

    it.each([
      { hardwareTier: 'HIGH', networkTier: 'WIFI', expected: true },
      { hardwareTier: 'LOW', networkTier: 'WIFI', expected: true },
      { hardwareTier: 'HIGH', networkTier: 'SLOW_CELLULAR', expected: true },
      { hardwareTier: 'LOW', networkTier: null, expected: true },
      { hardwareTier: null, networkTier: 'SLOW_CELLULAR', expected: true },
      { hardwareTier: 'LOW', networkTier: 'SLOW_CELLULAR', expected: false },
      { hardwareTier: 'LOW', networkTier: 'NONE', expected: false },
    ] as {
      hardwareTier: HardwareTier | null;
      networkTier: NetworkTier | null;
      expected: boolean;
    }[])(
      'animates the limit price skeleton: $expected on $hardwareTier hardware over $networkTier network',
      ({ hardwareTier, networkTier, expected }) => {
        mockHardwareTier = hardwareTier;
        mockNetworkTier = networkTier;

        renderLimitOrderView();

        expect(mockLimitOrderPriceAdjustCard).toHaveBeenLastCalledWith(
          expect.objectContaining({ isLimitPriceLoadingAnimated: expected }),
        );
      },
    );
  });

  describe('pull to refresh', () => {
    beforeEach(() => {
      mockRefreshOpenOrders.mockResolvedValue(undefined);
      mockRefreshHistory.mockResolvedValue(undefined);
      // Offline forces the native RefreshControl fallback, which is the
      // contract these tests exercise; the Fox gate itself is covered by the
      // PullToRefresh primitive tests.
      mockNetworkTier = 'NONE';
    });

    it('refreshes the open orders while their tab is selected', async () => {
      const { UNSAFE_getByType } = renderLimitOrderView();

      await act(async () => {
        fireEvent(UNSAFE_getByType(RefreshControl), 'refresh');
      });

      expect(mockRefreshOpenOrders).toHaveBeenCalledTimes(1);
      expect(mockRefreshHistory).not.toHaveBeenCalled();
    });

    it('refreshes the history while its tab is selected', async () => {
      const { UNSAFE_getByType } = renderLimitOrderView();
      act(() => mockOnOrdersTabChange?.(OrdersTabKey.History));

      await act(async () => {
        fireEvent(UNSAFE_getByType(RefreshControl), 'refresh');
      });

      expect(mockRefreshHistory).toHaveBeenCalledTimes(1);
      expect(mockRefreshOpenOrders).not.toHaveBeenCalled();
    });

    it('shows the refresh spinner until the orders have reloaded', async () => {
      let resolveRefresh: () => void = () => undefined;
      mockRefreshOpenOrders.mockReturnValue(
        new Promise<void>((resolve) => {
          resolveRefresh = resolve;
        }),
      );
      const { UNSAFE_getByType } = renderLimitOrderView();

      // eslint-disable-next-line no-console
      console.log(
        'DBG-BEFORE',
        JSON.stringify(UNSAFE_getByType(RefreshControl).props.enabled),
        typeof UNSAFE_getByType(RefreshControl).props.onRefresh,
      );
      await act(async () => {
        fireEvent(UNSAFE_getByType(RefreshControl), 'refresh');
      });
      // eslint-disable-next-line no-console
      console.log(
        'DBG-AFTER',
        JSON.stringify(UNSAFE_getByType(RefreshControl).props.enabled),
        JSON.stringify(UNSAFE_getByType(RefreshControl).props.refreshing),
        typeof UNSAFE_getByType(RefreshControl).props.onRefresh,
      );
      expect(UNSAFE_getByType(RefreshControl).props.refreshing).toBe(true);

      await act(async () => {
        resolveRefresh();
      });

      expect(UNSAFE_getByType(RefreshControl).props.refreshing).toBe(false);
    });
  });

  describe('advanced order events', () => {
    it.each([
      {
        executionType: LimitOrderExecutionType.SELL,
        priceComparisonDirection:
          LimitOrderPriceComparisonDirection.AT_OR_ABOVE,
        expectedType: OrderType.SELL_ABOVE,
      },
      {
        executionType: LimitOrderExecutionType.BUY,
        priceComparisonDirection:
          LimitOrderPriceComparisonDirection.AT_OR_BELOW,
        expectedType: OrderType.BUY_BELOW,
      },
    ])(
      'tracks ADVANCED_ORDER_SUBMITTED with type $expectedType',
      ({ executionType, priceComparisonDirection, expectedType }) => {
        mockIsAmountFocused = true;
        mockSourceAmount = '2';
        jest.mocked(useSwapsLimitOrderPriceAdjust).mockImplementation(() => ({
          ...buildPriceAdjustMock(),
          executionType,
          priceComparisonDirection,
        }));

        const { getByTestId } = renderLimitOrderView();

        fireEvent.press(
          getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON_KEYPAD),
        );

        expectAdvancedOrderProperties(
          MetaMetricsEvents.ADVANCED_ORDER_SUBMITTED,
          {
            location: 'Transaction Details',
            feature_id: FeatureId.LIMIT_ORDER,
            order_type: expectedType,
            chain_id_source: 'eip155:1',
            chain_id_destination: 'eip155:1',
            token_symbol_source: 'ETH',
            token_symbol_destination: 'USDC',
            token_address_source:
              'eip155:1/erc20:0x1234567890123456789012345678901234567890',
            token_address_destination:
              'eip155:1/erc20:0x1234567890123456789012345678901234567890',
            token_security_type_destination: null,
            swap_type: MetricsSwapType.SINGLE,
          },
        );
      },
    );
  });
});
