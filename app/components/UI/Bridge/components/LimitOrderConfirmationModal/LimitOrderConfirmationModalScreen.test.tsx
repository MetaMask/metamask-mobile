import React from 'react';
import { act, fireEvent, waitFor, within } from '@testing-library/react-native';
import { Hex } from '@metamask/byte-utils';
import type { Caip19AssetId } from '@metamask/assets-controller';
import { BigNumber } from 'ethers';
import renderWithProvider, {
  DeepPartial,
} from '../../../../../util/test/renderWithProvider';
import { strings } from '../../../../../../locales/i18n';
import type { RootState } from '../../../../../reducers';
import { useParams } from '../../../../../util/navigation/navUtils';
import { merge } from 'lodash';
import { createBridgeTestState } from '../../testUtils';
import { setLimitOrderMarketComparison } from '../../../../../core/redux/slices/bridge';
import { useAutoUpgradeEIP7702Account } from '../../hooks/useAutoUpgradeEIP7702Account';
import { useEIP7702UpgradeFee } from '../../hooks/useEIP7702UpgradeFee';
import { useFiatToUsdRate } from '../../hooks/useFiatToUsdRate';
import { useSentinelFeeTokenValidation } from '../../hooks/useSentinelFeeTokenValidation';
import { evmAccountAddress } from '../../_mocks_/initialState';
import {
  LimitOrderExecutionType,
  LimitOrderPriceComparisonDirection,
} from '../../constants/limitOrders';
import { useFetchLimitOrdersDelegations } from '../../api/limitOrders/getDelegations';
import { useCreateLimitOrder } from '../../api/limitOrders/create';
import { LimitOrderGeoRestrictedError } from '../../api/limitOrders/create/errors';
import Logger from '../../../../../util/Logger';
import { signLimitOrderDelegations } from '../../utils/limitOrders/signLimitOrderDelegations';
import { ToastSeverity } from '@metamask/design-system-react-native';
import { OrdersTabKey } from '../OrdersTabs/OrdersTabs.types';
import { LimitOrderConfirmationModalScreen } from './LimitOrderConfirmationModalScreen';
import { LimitOrderConfirmationModalSelectorsIDs } from './testIds';
import { InsufficientBalanceBannerSelectorsIDs } from './InsufficientBalanceBanner/testIds';
import { TokenAmountValueSelectorsIDs } from './TokenAmountValue/testIds';
import { TokenAvatarSelectorsIDs } from './TokenAvatar/testIds';
import type { LimitOrderConfirmationModalParams } from './types';
import {
  FeatureId,
  MetaMetricsSwapsEventSource,
  MetricsSwapType,
} from '@metamask/bridge-controller';
import { useAnalytics } from '../../../../hooks/useAnalytics/useAnalytics';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { OrderType } from '../../types/advancedOrders';
import { BridgeTabKey } from '../../Views/BridgeView/BridgeView.constants';
import { fireImpact, ImpactMoment } from '../../../../../util/haptics';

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
  expect(added).not.toHaveProperty('type');
  expect(added).not.toHaveProperty('orderType');
};

const mockGoBack = jest.fn();
const mockToast = jest.fn();
const mockSetLimitOrdersTab = jest.fn();
const mockSetSelectedTab = jest.fn();
const mockSetRenderedTab = jest.fn();
let mockLatestSourceBalance:
  | { displayBalance: string; atomicBalance: BigNumber }
  | undefined;

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    goBack: mockGoBack,
  }),
}));

jest.mock('../../../../../util/navigation/navUtils', () => ({
  useParams: jest.fn(),
}));

jest.mock('../../hooks/useEIP7702UpgradeFee', () => ({
  useEIP7702UpgradeFee: jest.fn(),
}));

jest.mock('../../hooks/useAutoUpgradeEIP7702Account', () => ({
  useAutoUpgradeEIP7702Account: jest.fn(),
}));

jest.mock('../../hooks/useFiatToUsdRate', () => ({
  useFiatToUsdRate: jest.fn(),
}));

jest.mock('../../hooks/useSentinelFeeTokenValidation', () => ({
  useSentinelFeeTokenValidation: jest.fn(),
}));

jest.mock('../../hooks/useBridgeSession', () => ({
  useBridgeSession: () => ({
    setLimitOrdersTab: mockSetLimitOrdersTab,
    setSelectedTab: mockSetSelectedTab,
    setRenderedTab: mockSetRenderedTab,
    latestSourceBalance: mockLatestSourceBalance,
  }),
}));

jest.mock('../../api/limitOrders/getDelegations', () => ({
  useFetchLimitOrdersDelegations: jest.fn(),
}));

jest.mock('../../api/limitOrders/create', () => ({
  useCreateLimitOrder: jest.fn(),
}));

jest.mock('../../utils/limitOrders/signLimitOrderDelegations', () => ({
  signLimitOrderDelegations: jest.fn(),
}));

jest.mock('../../../../../util/haptics');

jest.mock('@metamask/design-system-react-native', () => {
  const actual = jest.requireActual('@metamask/design-system-react-native');
  const ReactModule = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');

  return {
    ...actual,
    toast: (...args: unknown[]) => mockToast(...args),
    BottomSheet: ReactModule.forwardRef(
      (
        props: {
          children: unknown;
          testID?: string;
          onClose?: () => void;
        },
        ref: React.Ref<{ onCloseBottomSheet: () => void }>,
      ) => {
        ReactModule.useImperativeHandle(ref, () => ({
          onCloseBottomSheet: () => props.onClose?.(),
        }));

        return (
          <View testID={props.testID}>{props.children as React.ReactNode}</View>
        );
      },
    ),
  };
});

const mockUseParams = useParams as jest.MockedFunction<typeof useParams>;
const mockUseAutoUpgradeEIP7702Account = jest.mocked(
  useAutoUpgradeEIP7702Account,
);
const mockAutoUpgradeEIP7702Account = jest.fn();
const mockUseEIP7702UpgradeFee = jest.mocked(useEIP7702UpgradeFee);
const mockUseFiatToUsdRate = jest.mocked(useFiatToUsdRate);
const mockUseSentinelFeeTokenValidation = jest.mocked(
  useSentinelFeeTokenValidation,
);
const mockUseFetchLimitOrdersDelegations = jest.mocked(
  useFetchLimitOrdersDelegations,
);
const mockFetchLimitOrdersDelegations = jest.fn();
const mockUseCreateLimitOrder = jest.mocked(useCreateLimitOrder);
const mockCreateLimitOrder = jest.fn();
const mockSignLimitOrderDelegations = jest.mocked(signLimitOrderDelegations);

const mockSourceToken = {
  address: '0x0000000000000000000000000000000000000000',
  chainId: '0x1' as Hex,
  decimals: 18,
  image: '',
  name: 'Ether',
  symbol: 'ETH',
};

const mockDestToken = {
  address: '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359',
  chainId: '0xa' as Hex,
  decimals: 6,
  image: '',
  name: 'USD Coin',
  symbol: 'USDC',
};

const EXPECTED_TOKEN_PROPERTIES = {
  chain_id_source: 'eip155:1',
  chain_id_destination: 'eip155:10',
  token_symbol_source: 'ETH',
  token_symbol_destination: 'USDC',
  token_address_source: 'eip155:1/slip44:60',
  token_address_destination:
    'eip155:10/erc20:0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359',
  token_security_type_destination: null,
  swap_type: MetricsSwapType.CROSSCHAIN,
};

const mockOrder = {
  sourceAssetId: 'eip155:1/slip44:60' as Caip19AssetId,
  sourceAmount: '100000000000000000',
  destAssetId:
    'eip155:10/erc20:0x3c499c542cef5e3811e1192ce70d8cc03d5c3359' as Caip19AssetId,
  destAmount: '341220000',
  expiresInMinutes: 10080,
};

// A limit price entered in fiat on the limit order screen.
const mockTriggerInput = {
  executionType: LimitOrderExecutionType.BUY,
  isLimitFiatMode: true,
  limitPrice: '3412.2',
  priceComparisonDirection: LimitOrderPriceComparisonDirection.AT_OR_ABOVE,
};

// The trigger the input above is sent as while the display currency is USD.
const mockTrigger = {
  kind: 'dest_price' as const,
  threshold: 'above' as const,
  price: '3412.2',
};

const mockParams: LimitOrderConfirmationModalParams = {
  sourceToken: mockSourceToken,
  destToken: mockDestToken,
  payingAmount: '0.1 ETH',
  estReceivingAmount: '341.22 USDC',
  triggerPrice: '$3,412.20',
  triggerToken: mockDestToken,
  expiry: '7 days',
  order: mockOrder,
  triggerInput: mockTriggerInput,
  location: MetaMetricsSwapsEventSource.TokenView,
};

const MOCK_DELEGATION = {
  purpose: 'swap' as const,
  delegation: {
    delegate: '0x0000000000000000000000000000000000000a11',
    delegator: '0x4751FD55E5B9723f427Cf1a298f785Ec2adCf123',
    authority:
      '0xffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff',
    caveats: [],
    salt: '0x6572bcee6cc79e0b70128c9dd1f65f0075ebcac9b8aa38e8b6af0fa4757f2050',
    signature: '0x',
  },
  typedData: {
    domain: {
      name: 'DelegationManager',
      version: '1',
      chainId: 10,
      verifyingContract: '0xdb9B1e94B5b69Df7e401DDbedE43491141047dB3',
    },
    primaryType: 'Delegation',
    types: { Delegation: [{ name: 'delegate', type: 'address' }] },
    message: { delegate: '0x0000000000000000000000000000000000000a11' },
  },
};

const MOCK_DELEGATIONS_RESPONSE = {
  // CAIP-2, which the create request takes in decimal instead.
  chainId: 'eip155:10',
  delegationManager: '0xdb9B1e94B5b69Df7e401DDbedE43491141047dB3',
  swapRouter: '0x962287c9d5B8a682389E61edAE90ec882325d08b',
  approvalRequired: false,
  order: {
    clientOrderId: '26b0d825-79da-45a9-ab7d-1397a091b80e',
    account: 'eip155:10:0x4751FD55E5B9723f427Cf1a298f785Ec2adCf123',
    src: { assetId: mockOrder.sourceAssetId, amount: mockOrder.sourceAmount },
    dest: {
      assetId: mockOrder.destAssetId,
      amount: mockOrder.destAmount,
      minAmount: '334395600',
    },
    priceTolerance: 200,
    expiresAt: 1789054610,
  },
  delegations: [MOCK_DELEGATION],
};

// What the signing step hands back: the same delegation, with the delegator's
// signature replacing the empty one the API issued.
const MOCK_SIGNED_DELEGATIONS = [
  {
    ...MOCK_DELEGATION,
    delegation: { ...MOCK_DELEGATION.delegation, signature: '0xsignature' },
  },
];

function renderScreen(state?: DeepPartial<RootState>) {
  return renderWithProvider(<LimitOrderConfirmationModalScreen />, { state });
}

describe('LimitOrderConfirmationModalScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockLatestSourceBalance = {
      displayBalance: '1',
      atomicBalance: BigNumber.from('1000000000000000000'),
    };
    mockUseParams.mockReturnValue(mockParams);
    mockAutoUpgradeEIP7702Account.mockResolvedValue(undefined);
    mockUseAutoUpgradeEIP7702Account.mockReturnValue({
      autoUpgradeEIP7702Account: mockAutoUpgradeEIP7702Account,
      getUpgradeStatus: jest
        .fn()
        .mockResolvedValue({ isUpgradeRequired: false }),
    });
    // The display currency is USD unless a test says otherwise.
    mockUseFiatToUsdRate.mockReturnValue(1);
    mockUseSentinelFeeTokenValidation.mockReturnValue({
      isValid: true,
      retry: jest.fn(),
    });
    mockUseEIP7702UpgradeFee.mockReturnValue({
      status: 'ready',
      displayFee: '$1.69',
      preciseNativeFeeInHex: '0x1',
      retry: jest.fn(),
    });
    mockFetchLimitOrdersDelegations.mockResolvedValue(
      MOCK_DELEGATIONS_RESPONSE,
    );
    mockUseFetchLimitOrdersDelegations.mockReturnValue({
      fetchLimitOrdersDelegations: mockFetchLimitOrdersDelegations,
    });
    mockSignLimitOrderDelegations.mockResolvedValue(MOCK_SIGNED_DELEGATIONS);
    mockCreateLimitOrder.mockResolvedValue({
      order: { id: '2421deda-7395-4ec9-82b8-3384aa7320e4' },
    });
    mockUseCreateLimitOrder.mockReturnValue(mockCreateLimitOrder);
  });

  it('blocks confirmation for an unSentinel fee-token pair', () => {
    mockUseSentinelFeeTokenValidation.mockReturnValue({
      isValid: false,
      reason: 'unsupported-pair',
      supportedTokenSymbols: ['ETH', 'USDC'],
      retry: jest.fn(),
    });
    const { getByTestId, getByText } = renderScreen();

    fireEvent.press(
      getByTestId(LimitOrderConfirmationModalSelectorsIDs.PRIMARY_BUTTON),
    );

    expect(
      getByTestId(LimitOrderConfirmationModalSelectorsIDs.PRIMARY_BUTTON).props
        .accessibilityState?.disabled,
    ).toBe(true);
    expect(
      getByText(
        strings('bridge.limit.unsupported_fee_token_pair', {
          supportedTokens: 'ETH, USDC',
        }),
      ),
    ).toBeOnTheScreen();
    expect(mockFetchLimitOrdersDelegations).not.toHaveBeenCalled();
    expect(fireImpact).not.toHaveBeenCalled();
  });

  describe('insufficient balance warning', () => {
    const setLowBalance = () => {
      mockLatestSourceBalance = {
        displayBalance: '0.00013',
        atomicBalance: BigNumber.from('130000000000000'),
      };
    };

    it('displays the warning without blocking confirmation when the balance is below the paying amount', () => {
      setLowBalance();

      const { getByTestId } = renderScreen(createBridgeTestState({}));

      expect(
        getByTestId(InsufficientBalanceBannerSelectorsIDs.CONTAINER),
      ).toBeOnTheScreen();
      expect(
        getByTestId(LimitOrderConfirmationModalSelectorsIDs.PRIMARY_BUTTON)
          .props.accessibilityState?.disabled,
      ).toBeFalsy();
    });

    it('does not display the warning when the balance covers the paying amount', () => {
      mockLatestSourceBalance = {
        displayBalance: '0.1',
        atomicBalance: BigNumber.from(mockOrder.sourceAmount),
      };

      const { queryByTestId } = renderScreen(createBridgeTestState({}));

      expect(
        queryByTestId(InsufficientBalanceBannerSelectorsIDs.CONTAINER),
      ).toBeNull();
    });

    it('does not display the warning while the balance is loading', () => {
      mockLatestSourceBalance = undefined;

      const { queryByTestId } = renderScreen(createBridgeTestState({}));

      expect(
        queryByTestId(InsufficientBalanceBannerSelectorsIDs.CONTAINER),
      ).toBeNull();
    });

    it('opens a Market swap into the source token when the link is pressed', () => {
      setLowBalance();
      const { getByTestId, store } = renderScreen(
        createBridgeTestState({
          bridgeReducerOverrides: {
            sourceToken: mockSourceToken,
            destToken: mockDestToken,
            sourceAmount: '0.1',
            destAmount: '341.22',
          },
        }),
      );

      fireEvent.press(
        getByTestId(
          InsufficientBalanceBannerSelectorsIDs.SWAP_INTO_SOURCE_TOKEN_LINK,
        ),
      );

      const bridgeState = store.getState().bridge;
      expect(bridgeState.sourceToken).toEqual(mockDestToken);
      expect(bridgeState.destToken).toEqual(mockSourceToken);
      expect(bridgeState.sourceAmount).toBeUndefined();
      expect(bridgeState.destAmount).toBeUndefined();
      expect(mockSetSelectedTab).toHaveBeenCalledWith(BridgeTabKey.Market);
      expect(mockSetRenderedTab).toHaveBeenCalledWith(BridgeTabKey.Market);
      expect(mockGoBack).toHaveBeenCalledTimes(1);
      expect(mockFetchLimitOrdersDelegations).not.toHaveBeenCalled();
    });
  });

  describe('USD price notice', () => {
    const withCurrency = (selectedCurrency: string) =>
      merge({}, createBridgeTestState({}), {
        engine: {
          backgroundState: { AssetsController: { selectedCurrency } },
        },
      });

    it('displays the live USD exchange rate when the display currency is not USD', () => {
      mockUseFiatToUsdRate.mockReturnValue(1 / 85.05);

      const { getByTestId } = renderScreen(withCurrency('rub'));

      expect(
        getByTestId(LimitOrderConfirmationModalSelectorsIDs.USD_PRICE_NOTICE),
      ).toHaveTextContent(
        'Prices are shown in your selected currency, but your order is placed in USD based on the exchange rate at order creation. Current rate: 1 USD = 85.05 RUB.',
      );
    });

    // The order is not created until it is confirmed, so the rate it will be
    // placed at is whatever the rates read by then.
    it('updates the rate when the currency rates refresh while the sheet is open', () => {
      mockUseFiatToUsdRate.mockReturnValue(1 / 85.05);
      const { getByTestId, rerender } = renderScreen(withCurrency('rub'));

      mockUseFiatToUsdRate.mockReturnValue(1 / 90);
      rerender(<LimitOrderConfirmationModalScreen />);

      expect(
        getByTestId(LimitOrderConfirmationModalSelectorsIDs.USD_PRICE_NOTICE),
      ).toHaveTextContent(
        'Prices are shown in your selected currency, but your order is placed in USD based on the exchange rate at order creation. Current rate: 1 USD = 90.00 RUB.',
      );
    });

    // Without a rate the fiat price cannot be converted to a trigger, and the
    // notice would have no rate to show.
    it('does not display when no rate converts the display currency to USD', () => {
      mockUseFiatToUsdRate.mockReturnValue(undefined);

      const { queryByTestId } = renderScreen(withCurrency('rub'));

      expect(
        queryByTestId(LimitOrderConfirmationModalSelectorsIDs.USD_PRICE_NOTICE),
      ).toBeNull();
    });

    it('does not display when the display currency is USD', () => {
      const { queryByTestId } = renderScreen(withCurrency('usd'));

      expect(
        queryByTestId(LimitOrderConfirmationModalSelectorsIDs.USD_PRICE_NOTICE),
      ).toBeNull();
    });

    // A ratio trigger is priced in the counter token, so no exchange rate
    // takes part in placing the order.
    it('does not display for a limit price entered in token units', () => {
      mockUseFiatToUsdRate.mockReturnValue(1 / 85.05);
      mockUseParams.mockReturnValue({
        ...mockParams,
        triggerInput: {
          ...mockTriggerInput,
          isLimitFiatMode: false,
          limitPrice: '2684.275413',
        },
      });

      const { queryByTestId } = renderScreen(withCurrency('RUB'));

      expect(
        queryByTestId(LimitOrderConfirmationModalSelectorsIDs.USD_PRICE_NOTICE),
      ).toBeNull();
    });

    it('does not display without a usable limit price', () => {
      mockUseFiatToUsdRate.mockReturnValue(1 / 85.05);
      mockUseParams.mockReturnValue({
        ...mockParams,
        triggerInput: { ...mockTriggerInput, limitPrice: undefined },
      });

      const { queryByTestId } = renderScreen(withCurrency('EUR'));

      expect(
        queryByTestId(LimitOrderConfirmationModalSelectorsIDs.USD_PRICE_NOTICE),
      ).toBeNull();
    });
  });

  it.each([
    [
      LimitOrderPriceComparisonDirection.AT_OR_ABOVE,
      'bridge.limit.trigger_condition_at_or_above',
    ],
    [
      LimitOrderPriceComparisonDirection.AT_OR_BELOW,
      'bridge.limit.trigger_condition_at_or_below',
    ],
  ])(
    'signs the trigger price of an order placed %s the limit price',
    (priceComparisonDirection, expectedPrefixKey) => {
      mockUseParams.mockReturnValue({
        ...mockParams,
        triggerInput: { ...mockTriggerInput, priceComparisonDirection },
      });

      const { getByTestId } = renderScreen();

      expect(
        getByTestId(TokenAmountValueSelectorsIDs.PREFIX),
      ).toHaveTextContent(strings(expectedPrefixKey));
    },
  );

  it('displays the cost tolerance from bridge state', () => {
    const { getByText } = renderScreen(
      createBridgeTestState({
        bridgeReducerOverrides: { limitOrderCostTolerance: '0.5' },
      }),
    );

    expect(getByText('0.5%')).toBeOnTheScreen();
  });

  it('displays the default cost tolerance when none is set in bridge state', () => {
    const { getByText } = renderScreen(
      createBridgeTestState({
        bridgeReducerOverrides: { limitOrderCostTolerance: undefined },
      }),
    );

    expect(getByText('3%')).toBeOnTheScreen();
  });

  it('displays the remote default cost tolerance when none is set in bridge state', () => {
    const { getByText } = renderScreen(
      merge(
        {},
        createBridgeTestState({
          bridgeReducerOverrides: { limitOrderCostTolerance: undefined },
        }),
        {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  swapsLimitOrder: { defaultPriceTolerance: 1.5 },
                },
              },
            },
          },
        },
      ),
    );

    expect(getByText('1.5%')).toBeOnTheScreen();
  });

  // The limit order screen writes the live comparison to
  // `limitOrderMarketComparison` (see BridgeLimitOrderView) and keeps doing
  // so while this modal is open on top of it. This screen just reads that
  // same value rather than deriving its own, so the two surfaces can never
  // disagree.
  it('displays the market comparison from bridge state', () => {
    const { getByTestId } = renderScreen(
      createBridgeTestState({
        bridgeReducerOverrides: {
          limitOrderMarketComparison: {
            label: '(+6.63% from market)',
            isNegative: false,
          },
        },
      }),
    );

    expect(
      getByTestId(LimitOrderConfirmationModalSelectorsIDs.TRIGGER_COMPARISON),
    ).toHaveTextContent('(+6.63% from market)');
  });

  it('updates the market comparison label as the background screen keeps writing to bridge state', async () => {
    const { getByTestId, queryByTestId, store } = renderScreen(
      createBridgeTestState({
        bridgeReducerOverrides: {
          limitOrderMarketComparison: {
            label: '(+6.63% from market)',
            isNegative: false,
          },
        },
      }),
    );

    expect(
      getByTestId(LimitOrderConfirmationModalSelectorsIDs.TRIGGER_COMPARISON),
    ).toHaveTextContent('(+6.63% from market)');

    // Simulates the limit order screen behind this modal continuing to
    // dispatch a fresh comparison as its live rate ticks.
    act(() => {
      store.dispatch(
        setLimitOrderMarketComparison({
          label: '(+7.10% from market)',
          isNegative: false,
        }),
      );
    });

    await waitFor(() => {
      expect(
        getByTestId(LimitOrderConfirmationModalSelectorsIDs.TRIGGER_COMPARISON),
      ).toHaveTextContent('(+7.10% from market)');
    });

    // And converging on the limit price clears it, in both places at once.
    act(() => {
      store.dispatch(setLimitOrderMarketComparison(undefined));
    });

    await waitFor(() => {
      expect(
        queryByTestId(
          LimitOrderConfirmationModalSelectorsIDs.TRIGGER_COMPARISON,
        ),
      ).toBeNull();
    });
  });

  it('displays the estimated account upgrade fee as the network fee', () => {
    const { getByTestId } = renderScreen(createBridgeTestState({}));

    const networkFeeRow = getByTestId(
      LimitOrderConfirmationModalSelectorsIDs.NETWORK_FEE,
    );

    expect(within(networkFeeRow).getByText('$1.69')).toBeOnTheScreen();
  });

  it('omits the network fee row when the account is already delegated', () => {
    mockUseEIP7702UpgradeFee.mockReturnValue({
      status: 'not-required',
      retry: jest.fn(),
    });

    const { queryByTestId } = renderScreen(createBridgeTestState({}));

    expect(
      queryByTestId(LimitOrderConfirmationModalSelectorsIDs.NETWORK_FEE),
    ).toBeNull();
  });

  it('keeps the primary button loading while checking whether an upgrade is required', () => {
    mockUseEIP7702UpgradeFee.mockReturnValue({
      status: 'checking',
      retry: jest.fn(),
    });

    const { getByTestId } = renderScreen(createBridgeTestState({}));

    expect(
      getByTestId(LimitOrderConfirmationModalSelectorsIDs.PRIMARY_BUTTON).props
        .accessibilityState?.busy,
    ).toBe(true);
  });

  it('fetches the delegations to sign when the primary button is pressed while the fee estimate is ready', async () => {
    const { getByTestId, getByText } = renderScreen(createBridgeTestState({}));

    expect(getByText('Confirm order')).toBeOnTheScreen();

    fireEvent.press(
      getByTestId(LimitOrderConfirmationModalSelectorsIDs.PRIMARY_BUTTON),
    );

    await waitFor(() => {
      expect(mockFetchLimitOrdersDelegations).toHaveBeenCalledTimes(1);
    });
    expect(fireImpact).toHaveBeenCalledWith(ImpactMoment.PrimaryCTA);
  });

  it('configures account auto-upgrade for the source wallet and chain', () => {
    renderScreen(createBridgeTestState({}));

    expect(mockUseAutoUpgradeEIP7702Account).toHaveBeenCalledWith({
      address: evmAccountAddress,
      chainId: mockSourceToken.chainId,
    });
  });

  it('waits for account auto-upgrade before fetching delegations', async () => {
    let resolveUpgrade: () => void = () => undefined;
    mockAutoUpgradeEIP7702Account.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveUpgrade = resolve;
        }),
    );
    const { getByTestId } = renderScreen(createBridgeTestState({}));

    fireEvent.press(
      getByTestId(LimitOrderConfirmationModalSelectorsIDs.PRIMARY_BUTTON),
    );

    expect(mockAutoUpgradeEIP7702Account).toHaveBeenCalledTimes(1);
    expect(mockFetchLimitOrdersDelegations).not.toHaveBeenCalled();

    resolveUpgrade();

    await waitFor(() => {
      expect(mockFetchLimitOrdersDelegations).toHaveBeenCalledTimes(1);
    });
  });

  it('displays an error and stops order creation when account auto-upgrade fails', async () => {
    mockAutoUpgradeEIP7702Account.mockRejectedValue(
      new Error('Upgrade failed'),
    );
    const { getByTestId, getByText } = renderScreen(createBridgeTestState({}));

    fireEvent.press(
      getByTestId(LimitOrderConfirmationModalSelectorsIDs.PRIMARY_BUTTON),
    );

    await waitFor(() => {
      expect(
        getByText(
          "Could not create an order: the account couldn't be upgraded.",
        ),
      ).toBeOnTheScreen();
    });
    expect(mockFetchLimitOrdersDelegations).not.toHaveBeenCalled();
    expect(mockSignLimitOrderDelegations).not.toHaveBeenCalled();
    expect(mockCreateLimitOrder).not.toHaveBeenCalled();
    expect(mockGoBack).not.toHaveBeenCalled();
    expect(mockToast).not.toHaveBeenCalled();
  });

  it('retries account auto-upgrade before creating the order', async () => {
    mockAutoUpgradeEIP7702Account.mockRejectedValueOnce(
      new Error('Upgrade failed'),
    );
    const { getByTestId, getByText } = renderScreen(createBridgeTestState({}));
    const primaryButton = getByTestId(
      LimitOrderConfirmationModalSelectorsIDs.PRIMARY_BUTTON,
    );

    fireEvent.press(primaryButton);
    await waitFor(() => expect(getByText('Try again')).toBeOnTheScreen());

    fireEvent.press(primaryButton);

    await waitFor(() => {
      expect(mockCreateLimitOrder).toHaveBeenCalledTimes(1);
    });
    expect(mockAutoUpgradeEIP7702Account).toHaveBeenCalledTimes(2);
  });

  it('creates the order from the delegations response, the trigger and the live cost tolerance', async () => {
    const { getByTestId } = renderScreen(
      createBridgeTestState({
        bridgeReducerOverrides: { limitOrderCostTolerance: '0.5' },
      }),
    );

    fireEvent.press(
      getByTestId(LimitOrderConfirmationModalSelectorsIDs.PRIMARY_BUTTON),
    );

    await waitFor(() => {
      expect(mockCreateLimitOrder).toHaveBeenCalledWith({
        clientOrderId: MOCK_DELEGATIONS_RESPONSE.order.clientOrderId,
        // Converted from the CAIP-2 chain id of the delegations response.
        chainId: 10,
        trigger: mockTrigger,
        // The dest amount as requested, not the one the tolerance was applied to.
        requestedDestAmount: mockOrder.destAmount,
        // A percent, matching the one the delegations were requested with.
        priceTolerance: 0.5,
        // Signed, since the API rejects the delegations it issued unsigned.
        delegations: MOCK_SIGNED_DELEGATIONS,
      });
    });
  });

  // The order is only created on confirm, so a fiat price is converted with
  // the rate live at that moment rather than the one the sheet opened with.
  it('converts a fiat limit price to USD with the rate live when the order is confirmed', async () => {
    mockUseFiatToUsdRate.mockReturnValue(1.08);
    const { getByTestId, rerender } = renderScreen(
      merge({}, createBridgeTestState({}), {
        engine: {
          backgroundState: { AssetsController: { selectedCurrency: 'eur' } },
        },
      }),
    );
    mockUseFiatToUsdRate.mockReturnValue(0.5);
    rerender(<LimitOrderConfirmationModalScreen />);

    fireEvent.press(
      getByTestId(LimitOrderConfirmationModalSelectorsIDs.PRIMARY_BUTTON),
    );

    await waitFor(() => {
      expect(mockCreateLimitOrder).toHaveBeenCalledWith(
        expect.objectContaining({
          trigger: { ...mockTrigger, price: '1706.1' },
        }),
      );
    });
  });

  it('signs the delegations the API issued before creating the order', async () => {
    const { getByTestId } = renderScreen(createBridgeTestState({}));

    fireEvent.press(
      getByTestId(LimitOrderConfirmationModalSelectorsIDs.PRIMARY_BUTTON),
    );

    await waitFor(() => {
      expect(mockSignLimitOrderDelegations).toHaveBeenCalledWith(
        MOCK_DELEGATIONS_RESPONSE.delegations,
      );
    });
  });

  it('displays an error banner and creates no order when the delegations cannot be signed', async () => {
    mockSignLimitOrderDelegations.mockRejectedValue(
      new Error('keyring locked'),
    );
    const { getByTestId, getByText } = renderScreen(createBridgeTestState({}));

    fireEvent.press(
      getByTestId(LimitOrderConfirmationModalSelectorsIDs.PRIMARY_BUTTON),
    );

    await waitFor(() => {
      expect(
        getByText("Could not create an order: the order couldn't be signed."),
      ).toBeOnTheScreen();
    });
    expect(getByText('Try again')).toBeOnTheScreen();
    expect(mockCreateLimitOrder).not.toHaveBeenCalled();
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it('retries the signing when pressed after a signature failure', async () => {
    mockSignLimitOrderDelegations.mockRejectedValueOnce(
      new Error('keyring locked'),
    );
    const { getByTestId, getByText } = renderScreen(createBridgeTestState({}));
    const primaryButton = getByTestId(
      LimitOrderConfirmationModalSelectorsIDs.PRIMARY_BUTTON,
    );

    fireEvent.press(primaryButton);
    await waitFor(() => expect(getByText('Try again')).toBeOnTheScreen());

    fireEvent.press(primaryButton);

    await waitFor(() => {
      expect(mockCreateLimitOrder).toHaveBeenCalledTimes(1);
    });
    expect(mockSignLimitOrderDelegations).toHaveBeenCalledTimes(2);
  });

  it('dismisses the sheet once the order is created', async () => {
    const { getByTestId } = renderScreen(createBridgeTestState({}));

    fireEvent.press(
      getByTestId(LimitOrderConfirmationModalSelectorsIDs.PRIMARY_BUTTON),
    );

    await waitFor(() => {
      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });
  });

  it('switches the orders list to the Open orders tab once the order is created', async () => {
    const { getByTestId } = renderScreen(createBridgeTestState({}));

    fireEvent.press(
      getByTestId(LimitOrderConfirmationModalSelectorsIDs.PRIMARY_BUTTON),
    );

    await waitFor(() => {
      expect(mockSetLimitOrdersTab).toHaveBeenCalledWith(
        OrdersTabKey.OpenOrders,
      );
    });
  });

  it('clears the token amounts and preserves the remaining form state once the order is created', async () => {
    const { getByTestId, store } = renderScreen(
      createBridgeTestState({
        bridgeReducerOverrides: {
          sourceAmount: '0.1',
          destAmount: '341.22',
          limitOrderCostTolerance: '0.5',
        },
      }),
    );
    const initialSourceToken = store.getState().bridge.sourceToken;
    const initialDestToken = store.getState().bridge.destToken;

    fireEvent.press(
      getByTestId(LimitOrderConfirmationModalSelectorsIDs.PRIMARY_BUTTON),
    );

    await waitFor(() => {
      expect(store.getState().bridge.sourceAmount).toBeUndefined();
      expect(store.getState().bridge.destAmount).toBeUndefined();
    });
    expect(store.getState().bridge.sourceToken).toEqual(initialSourceToken);
    expect(store.getState().bridge.destToken).toEqual(initialDestToken);
    expect(store.getState().bridge.limitOrderCostTolerance).toBe('0.5');
  });

  it('shows the order created success toast once the order is created', async () => {
    const { getByTestId } = renderScreen(createBridgeTestState({}));

    fireEvent.press(
      getByTestId(LimitOrderConfirmationModalSelectorsIDs.PRIMARY_BUTTON),
    );

    await waitFor(() => {
      expect(mockToast).toHaveBeenCalledTimes(1);
    });
    expect(mockToast).toHaveBeenCalledWith({
      severity: ToastSeverity.Success,
      title: 'Order created',
      description: "We'll let you know when it's filled.",
      showCloseButton: false,
    });
  });

  it('displays an error banner when the order cannot be created', async () => {
    mockCreateLimitOrder.mockRejectedValue(new Error('boom'));
    const { getByTestId, getByText, store } = renderScreen(
      createBridgeTestState({
        bridgeReducerOverrides: {
          sourceAmount: '0.1',
          destAmount: '341.22',
        },
      }),
    );

    fireEvent.press(
      getByTestId(LimitOrderConfirmationModalSelectorsIDs.PRIMARY_BUTTON),
    );

    await waitFor(() => {
      expect(
        getByText("Could not create an order: the order couldn't be placed."),
      ).toBeOnTheScreen();
    });
    expect(getByText('Try again')).toBeOnTheScreen();
    expect(mockGoBack).not.toHaveBeenCalled();
    expect(mockToast).not.toHaveBeenCalled();
    expect(mockSetLimitOrdersTab).not.toHaveBeenCalled();
    expect(store.getState().bridge.sourceAmount).toBe('0.1');
    expect(store.getState().bridge.destAmount).toBe('341.22');
  });

  it('retries the order creation when pressed after a failure', async () => {
    mockCreateLimitOrder.mockRejectedValueOnce(new Error('boom'));
    const { getByTestId, getByText } = renderScreen(createBridgeTestState({}));
    const primaryButton = getByTestId(
      LimitOrderConfirmationModalSelectorsIDs.PRIMARY_BUTTON,
    );

    fireEvent.press(primaryButton);
    await waitFor(() => expect(getByText('Try again')).toBeOnTheScreen());

    fireEvent.press(primaryButton);

    await waitFor(() => {
      expect(mockCreateLimitOrder).toHaveBeenCalledTimes(2);
    });
    // The retry goes back for delegations, which keeps the same client order id
    // and so leaves the create request idempotent.
    expect(mockFetchLimitOrdersDelegations).toHaveBeenCalledTimes(2);
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  describe('when the order is not available in the user region', () => {
    beforeEach(() => {
      mockCreateLimitOrder.mockRejectedValue(
        new LimitOrderGeoRestrictedError(),
      );
    });

    it('displays the region banner instead of offering a retry', async () => {
      const { getByTestId, getByText, queryByText } = renderScreen(
        createBridgeTestState({}),
      );

      fireEvent.press(
        getByTestId(LimitOrderConfirmationModalSelectorsIDs.PRIMARY_BUTTON),
      );

      await waitFor(() => {
        expect(
          getByText(strings('bridge.quote_stream_complete_rwa_geo_restricted')),
        ).toBeOnTheScreen();
      });
      expect(queryByText('Try again')).not.toBeOnTheScreen();
      expect(mockGoBack).not.toHaveBeenCalled();
      expect(mockToast).not.toHaveBeenCalled();
    });

    it('disables the confirm button once the rejection is shown', async () => {
      const { getByTestId, getByText } = renderScreen(
        createBridgeTestState({}),
      );

      fireEvent.press(
        getByTestId(LimitOrderConfirmationModalSelectorsIDs.PRIMARY_BUTTON),
      );

      await waitFor(() => {
        expect(
          getByText(strings('bridge.quote_stream_complete_rwa_geo_restricted')),
        ).toBeOnTheScreen();
      });
      expect(
        getByTestId(LimitOrderConfirmationModalSelectorsIDs.PRIMARY_BUTTON)
          .props.accessibilityState?.disabled,
      ).toBe(true);
    });

    it('does not report the rejection as an error', async () => {
      const loggerErrorSpy = jest.spyOn(Logger, 'error');
      const { getByTestId } = renderScreen(createBridgeTestState({}));

      fireEvent.press(
        getByTestId(LimitOrderConfirmationModalSelectorsIDs.PRIMARY_BUTTON),
      );

      await waitFor(() => {
        expect(mockCreateLimitOrder).toHaveBeenCalledTimes(1);
      });
      expect(loggerErrorSpy).not.toHaveBeenCalled();
      loggerErrorSpy.mockRestore();
    });
  });

  it.each([
    [
      'the limit price is unusable',
      () =>
        mockUseParams.mockReturnValue({
          ...mockParams,
          triggerInput: { ...mockTriggerInput, limitPrice: undefined },
        }),
    ],
    [
      'no rate converts a fiat limit price to USD',
      () => mockUseFiatToUsdRate.mockReturnValue(undefined),
    ],
  ])(
    'displays an error banner instead of creating an order when %s',
    async (_, arrange) => {
      arrange();
      const { getByTestId, getByText } = renderScreen(
        createBridgeTestState({}),
      );

      fireEvent.press(
        getByTestId(LimitOrderConfirmationModalSelectorsIDs.PRIMARY_BUTTON),
      );

      await waitFor(() => {
        expect(
          getByText(
            'Could not create an order: the trigger price is unavailable.',
          ),
        ).toBeOnTheScreen();
      });
      expect(mockFetchLimitOrdersDelegations).not.toHaveBeenCalled();
      expect(mockCreateLimitOrder).not.toHaveBeenCalled();
    },
  );

  it('requests the delegations with the order params and the live cost tolerance', () => {
    renderScreen(
      createBridgeTestState({
        bridgeReducerOverrides: { limitOrderCostTolerance: '0.5' },
      }),
    );

    expect(mockUseFetchLimitOrdersDelegations).toHaveBeenCalledWith({
      ...mockOrder,
      costTolerance: '0.5',
    });
  });

  it('falls back to the default cost tolerance when none is set', () => {
    renderScreen(
      createBridgeTestState({
        bridgeReducerOverrides: { limitOrderCostTolerance: undefined },
      }),
    );

    expect(mockUseFetchLimitOrdersDelegations).toHaveBeenCalledWith({
      ...mockOrder,
      costTolerance: '3',
    });
  });

  it('displays an error banner when the delegations cannot be fetched', async () => {
    mockFetchLimitOrdersDelegations.mockRejectedValue(new Error('boom'));
    const { getByTestId, getByText } = renderScreen(createBridgeTestState({}));

    fireEvent.press(
      getByTestId(LimitOrderConfirmationModalSelectorsIDs.PRIMARY_BUTTON),
    );

    await waitFor(() => {
      expect(
        getByText(
          'Could not create an order: unable to fetch delegation details.',
        ),
      ).toBeOnTheScreen();
    });
    expect(getByText('Try again')).toBeOnTheScreen();
    expect(mockSignLimitOrderDelegations).not.toHaveBeenCalled();
    expect(mockCreateLimitOrder).not.toHaveBeenCalled();
  });

  it('retries the delegations fetch when pressed after a failure', async () => {
    mockFetchLimitOrdersDelegations.mockRejectedValueOnce(new Error('boom'));
    const { getByTestId, getByText } = renderScreen(createBridgeTestState({}));
    const primaryButton = getByTestId(
      LimitOrderConfirmationModalSelectorsIDs.PRIMARY_BUTTON,
    );

    fireEvent.press(primaryButton);
    await waitFor(() => expect(getByText('Try again')).toBeOnTheScreen());

    fireEvent.press(primaryButton);

    await waitFor(() => {
      expect(mockFetchLimitOrdersDelegations).toHaveBeenCalledTimes(2);
    });
    expect(getByText('Confirm order')).toBeOnTheScreen();
  });

  it('displays an error banner and a "Try again" primary button when the fee estimate fails', () => {
    mockUseEIP7702UpgradeFee.mockReturnValue({
      status: 'error',
      retry: jest.fn(),
    });

    const { getByText } = renderScreen(createBridgeTestState({}));

    expect(getByText("Couldn't calculate the network fee.")).toBeOnTheScreen();
    expect(getByText('Try again')).toBeOnTheScreen();
  });

  it('retries the fee estimate instead of confirming when pressed after a failure', () => {
    const retry = jest.fn();
    mockUseEIP7702UpgradeFee.mockReturnValue({ status: 'error', retry });

    const { getByTestId } = renderScreen(createBridgeTestState({}));

    fireEvent.press(
      getByTestId(LimitOrderConfirmationModalSelectorsIDs.PRIMARY_BUTTON),
    );

    expect(retry).toHaveBeenCalledTimes(1);
    expect(mockFetchLimitOrdersDelegations).not.toHaveBeenCalled();
    expect(fireImpact).not.toHaveBeenCalled();
  });

  it('derives the network fee token from the paying token chain', () => {
    const { getByTestId } = renderScreen(createBridgeTestState({}));

    const networkFeeRow = getByTestId(
      LimitOrderConfirmationModalSelectorsIDs.NETWORK_FEE,
    );

    // The native asset avatar for mainnet (mockSourceToken's chain) is
    // rendered alongside the fee amount, confirming `getNativeSourceToken`
    // was fed the paying token's chain id rather than left undefined.
    expect(
      within(networkFeeRow).getByTestId(TokenAvatarSelectorsIDs.TOKEN),
    ).toBeOnTheScreen();
  });

  it('omits the comparison row while none is stored in bridge state', () => {
    const { queryByTestId } = renderScreen(
      createBridgeTestState({
        bridgeReducerOverrides: { limitOrderMarketComparison: undefined },
      }),
    );

    expect(
      queryByTestId(LimitOrderConfirmationModalSelectorsIDs.TRIGGER_COMPARISON),
    ).toBeNull();
  });

  describe('advanced order events', () => {
    it('tracks ADVANCED_ORDER_COMPLETED with an order_type key after the order is created', async () => {
      const { getByTestId } = renderScreen(createBridgeTestState({}));

      fireEvent.press(
        getByTestId(LimitOrderConfirmationModalSelectorsIDs.PRIMARY_BUTTON),
      );

      await waitFor(() => {
        expect(mockGoBack).toHaveBeenCalledTimes(1);
      });
      expectAdvancedOrderProperties(
        MetaMetricsEvents.ADVANCED_ORDER_COMPLETED,
        {
          ...EXPECTED_TOKEN_PROPERTIES,
          location: 'Token View',
          feature_id: FeatureId.LIMIT_ORDER,
          order_type: OrderType.BUY_ABOVE,
        },
      );
    });

    it('tracks ADVANCED_ORDER_FAILED with an order_type key when account auto-upgrade fails', async () => {
      mockAutoUpgradeEIP7702Account.mockRejectedValue(
        new Error('Upgrade failed'),
      );
      const { getByTestId } = renderScreen(createBridgeTestState({}));

      fireEvent.press(
        getByTestId(LimitOrderConfirmationModalSelectorsIDs.PRIMARY_BUTTON),
      );

      await waitFor(() => {
        expect(mockFetchLimitOrdersDelegations).not.toHaveBeenCalled();
      });
      expectAdvancedOrderProperties(MetaMetricsEvents.ADVANCED_ORDER_FAILED, {
        ...EXPECTED_TOKEN_PROPERTIES,
        location: 'Token View',
        feature_id: FeatureId.LIMIT_ORDER,
        order_type: OrderType.BUY_ABOVE,
        error: 'delegation_failed',
      });
    });

    // CV cannot cover MixPanel properties: this screen's hook mocks live in
    // the existing unit file, and CV forbids mocking useAnalytics.
    it('tracks ADVANCED_ORDER_FAILED with an order_type key when the delegations cannot be fetched', async () => {
      mockFetchLimitOrdersDelegations.mockRejectedValue(new Error('boom'));
      const { getByTestId } = renderScreen(createBridgeTestState({}));

      fireEvent.press(
        getByTestId(LimitOrderConfirmationModalSelectorsIDs.PRIMARY_BUTTON),
      );

      await waitFor(() => {
        expect(mockSignLimitOrderDelegations).not.toHaveBeenCalled();
      });
      expectAdvancedOrderProperties(MetaMetricsEvents.ADVANCED_ORDER_FAILED, {
        ...EXPECTED_TOKEN_PROPERTIES,
        location: 'Token View',
        feature_id: FeatureId.LIMIT_ORDER,
        order_type: OrderType.BUY_ABOVE,
        error: 'delegation_failed',
      });
    });

    it('tracks ADVANCED_ORDER_FAILED with an order_type key when the delegations cannot be signed', async () => {
      mockSignLimitOrderDelegations.mockRejectedValue(
        new Error('keyring locked'),
      );
      const { getByTestId } = renderScreen(createBridgeTestState({}));

      fireEvent.press(
        getByTestId(LimitOrderConfirmationModalSelectorsIDs.PRIMARY_BUTTON),
      );

      await waitFor(() => {
        expect(mockCreateLimitOrder).not.toHaveBeenCalled();
      });
      expectAdvancedOrderProperties(MetaMetricsEvents.ADVANCED_ORDER_FAILED, {
        ...EXPECTED_TOKEN_PROPERTIES,
        location: 'Token View',
        feature_id: FeatureId.LIMIT_ORDER,
        order_type: OrderType.BUY_ABOVE,
        error: 'delegation_failed',
      });
    });

    it('tracks ADVANCED_ORDER_FAILED with an order_type key when the order cannot be created', async () => {
      mockCreateLimitOrder.mockRejectedValue(new Error('boom'));
      const { getByTestId } = renderScreen(createBridgeTestState({}));

      fireEvent.press(
        getByTestId(LimitOrderConfirmationModalSelectorsIDs.PRIMARY_BUTTON),
      );

      await waitFor(() => {
        expect(mockCreateLimitOrder).toHaveBeenCalledTimes(1);
      });
      expectAdvancedOrderProperties(MetaMetricsEvents.ADVANCED_ORDER_FAILED, {
        ...EXPECTED_TOKEN_PROPERTIES,
        location: 'Token View',
        feature_id: FeatureId.LIMIT_ORDER,
        order_type: OrderType.BUY_ABOVE,
        error: 'boom',
      });
    });

    it('tracks ADVANCED_ORDER_FAILED with a geo-restriction error when the order is not available in the user region', async () => {
      mockCreateLimitOrder.mockRejectedValue(
        new LimitOrderGeoRestrictedError(),
      );
      const { getByTestId } = renderScreen(createBridgeTestState({}));

      fireEvent.press(
        getByTestId(LimitOrderConfirmationModalSelectorsIDs.PRIMARY_BUTTON),
      );

      await waitFor(() => {
        expect(mockCreateLimitOrder).toHaveBeenCalledTimes(1);
      });
      expectAdvancedOrderProperties(MetaMetricsEvents.ADVANCED_ORDER_FAILED, {
        ...EXPECTED_TOKEN_PROPERTIES,
        location: 'Token View',
        feature_id: FeatureId.LIMIT_ORDER,
        order_type: OrderType.BUY_ABOVE,
        error: 'rwa_geo_restricted',
      });
    });
  });
});
