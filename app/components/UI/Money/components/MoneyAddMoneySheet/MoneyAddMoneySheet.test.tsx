import React from 'react';
import { Platform } from 'react-native';
import { fireEvent, within } from '@testing-library/react-native';
import { TransactionType, CHAIN_IDS } from '@metamask/transaction-controller';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import Routes from '../../../../../constants/navigation/Routes';
import { strings } from '../../../../../../locales/i18n';
import MoneyAddMoneySheet from './MoneyAddMoneySheet';
import { MoneyAddMoneySheetTestIds } from './MoneyAddMoneySheet.testIds';
import { useQuickDepositStablecoins } from '../../hooks/useQuickDepositStablecoins';
import type { QuickDepositStablecoinOption } from '../../utils/quickDepositStablecoins';
import {
  useMoneyDepositNavigation,
  type NavigateToMoneyDepositOptions,
} from '../../hooks/useMoneyDepositNavigation';
import { ConfirmationLaunchSource } from '../../../../Views/confirmations/components/confirm/confirm-component';
import { useMMPayFiatConfig } from '../../../../Views/confirmations/hooks/pay/useMMPayFiatConfig';
import { useRegionHasFiatProvider } from '../../../Ramp/hooks/useRegionHasFiatProvider';
import { selectHasMoneyDepositAssetsMeetingMinimumBalance } from '../../selectors/depositTokens';
import {
  DEV_VAULT_CONFIG,
  selectMoneyAccountVaultConfig,
  selectMoneyMovementNeobank,
  selectNeobankMarkets,
} from '../../../../../selectors/featureFlagController/moneyAccount';
import { selectRelayFixedSpread } from '../../../../../selectors/featureFlagController/confirmations';
import { selectUsableVbaAutoramp } from '../../../../../selectors/rampsController';
import { selectGeolocationLocation } from '../../../../../selectors/geolocationController';
import {
  MUSD_TOKEN_ADDRESS,
  MUSD_TOKEN_ASSET_ID_BY_CHAIN,
} from '../../../Earn/constants/musd';
import { useMoneyAnalytics } from '../../hooks/useMoneyAnalytics';
import { startVbaCufJourney } from '../../../Ramp/Views/VirtualBankAccount/vbaCufTrace';
import { VBA_CUF_ENTRY_SURFACE } from '../../../Ramp/Views/VirtualBankAccount/vbaCufTags';
import { selectMoneyAccountAccessBlockReason } from '../../selectors/visibility';
import { selectMfaAddressPendingRestore } from '../../../../../selectors/moneyAccountLifecycleController';
import { selectAssetsBySelectedAccountGroup } from '../../../../../selectors/assets/assets-list';
import { handleSendPageNavigation } from '../../../../Views/confirmations/utils/send';
import { InitSendLocation } from '../../../../Views/confirmations/constants/send';
import {
  BOTTOM_SHEET_NAMES,
  COMPONENT_NAMES,
  MONEY_BUTTON_INTENTS,
  SCREEN_NAMES,
} from '../../constants/moneyEvents';

const mockTrackBottomSheetViewed = jest.fn();
const mockTrackSurfaceClicked = jest.fn();
const mockTrackTokenSurfaceClicked = jest.fn();

jest.mock('../../hooks/useMoneyAddMoneySheetPerformance', () => ({
  useMoneyAddMoneySheetPerformance: jest.fn(),
}));

jest.mock('../../hooks/useMoneyAnalytics', () => ({
  useMoneyAnalytics: jest.fn(),
}));

jest.mock(
  '../../../Ramp/Views/VirtualBankAccount/hooks/useVbaOnboardingRouting',
  () => ({
    openVbaEntry: jest.fn(),
  }),
);
jest.mock('../../../Ramp/Views/VirtualBankAccount/vbaCufTrace', () => ({
  startVbaCufJourney: jest.fn(),
}));

const mockStartVbaCufJourney = jest.mocked(startVbaCufJourney);

const mockOnCloseBottomSheet = jest.fn((cb?: () => void) => cb?.());
const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
const mockNavigateToMoneyDeposit = jest.fn(
  (_options?: NavigateToMoneyDepositOptions) => Promise.resolve(),
);

let mockRouteParams: object | undefined;

jest.mock('@react-navigation/native', () => {
  const actualReactNavigation = jest.requireActual('@react-navigation/native');
  return {
    ...actualReactNavigation,
    useNavigation: () => ({
      navigate: mockNavigate,
      goBack: mockGoBack,
    }),
    useRoute: () => ({ params: mockRouteParams }),
  };
});

jest.mock('../../hooks/useQuickDepositStablecoins', () => ({
  useQuickDepositStablecoins: jest.fn(),
}));

jest.mock('../../hooks/useMoneyDepositNavigation', () => ({
  useMoneyDepositNavigation: jest.fn(),
}));

jest.mock(
  '../../../../Views/confirmations/hooks/pay/useMMPayFiatConfig',
  () => ({
    useMMPayFiatConfig: jest.fn(),
  }),
);

jest.mock('../../../Ramp/hooks/useRegionHasFiatProvider', () => ({
  useRegionHasFiatProvider: jest.fn(),
}));

jest.mock('../../selectors/depositTokens', () => ({
  ...jest.requireActual('../../selectors/depositTokens'),
  selectHasMoneyDepositAssetsMeetingMinimumBalance: jest.fn(),
}));

jest.mock('../../../../../selectors/transactionController', () => ({
  ...jest.requireActual('../../../../../selectors/transactionController'),
  selectHasUnapprovedTransactions: jest.fn(() => false),
}));

jest.mock(
  '../../../../../selectors/featureFlagController/moneyAccount',
  () => ({
    ...jest.requireActual(
      '../../../../../selectors/featureFlagController/moneyAccount',
    ),
    selectMoneyAccountVaultConfig: jest.fn(),
    selectMoneyMovementNeobank: jest.fn(),
    selectNeobankMarkets: jest.fn(),
  }),
);

jest.mock(
  '../../../../../selectors/featureFlagController/confirmations',
  () => ({
    ...jest.requireActual(
      '../../../../../selectors/featureFlagController/confirmations',
    ),
    selectRelayFixedSpread: jest.fn(),
  }),
);

jest.mock('../../../../../selectors/rampsController', () => ({
  ...jest.requireActual('../../../../../selectors/rampsController'),
  selectUsableVbaAutoramp: jest.fn(),
}));

jest.mock('../../../../../selectors/geolocationController', () => ({
  ...jest.requireActual('../../../../../selectors/geolocationController'),
  selectGeolocationLocation: jest.fn(),
}));

jest.mock('../../../../../selectors/preferencesController', () => ({
  ...jest.requireActual('../../../../../selectors/preferencesController'),
  selectPrivacyMode: jest.fn(() => false),
}));

jest.mock('../../selectors/visibility', () => ({
  ...jest.requireActual('../../selectors/visibility'),
  selectMoneyAccountAccessBlockReason: jest.fn(),
}));

jest.mock('../../../../../selectors/moneyAccountLifecycleController', () => ({
  selectMfaAddressPendingRestore: jest.fn(),
}));

jest.mock('../../../../../selectors/assets/assets-list', () => ({
  ...jest.requireActual('../../../../../selectors/assets/assets-list'),
  selectAssetsBySelectedAccountGroup: jest.fn(),
}));

jest.mock('../../../../Views/confirmations/utils/send', () => ({
  ...jest.requireActual('../../../../Views/confirmations/utils/send'),
  handleSendPageNavigation: jest.fn(),
}));

jest.mock('@metamask/design-system-react-native', () => {
  const actual = jest.requireActual('@metamask/design-system-react-native');
  const { forwardRef, useImperativeHandle } = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  const MockBottomSheet = forwardRef(
    (
      { children, testID }: { children: React.ReactNode; testID?: string },
      ref: React.Ref<{ onCloseBottomSheet: (cb?: () => void) => void }>,
    ) => {
      useImperativeHandle(ref, () => ({
        onCloseBottomSheet: mockOnCloseBottomSheet,
        onOpenBottomSheet: jest.fn(),
      }));
      return <View testID={testID}>{children}</View>;
    },
  );
  const MockBottomSheetHeader = ({
    children,
  }: {
    children: React.ReactNode;
  }) => <View>{children}</View>;
  return {
    ...actual,
    BottomSheet: MockBottomSheet,
    BottomSheetHeader: MockBottomSheetHeader,
  };
});

describe('MoneyAddMoneySheet', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRouteParams = undefined;

    (useMoneyAnalytics as jest.Mock).mockReturnValue({
      trackBottomSheetViewed: mockTrackBottomSheetViewed,
      trackSurfaceClicked: mockTrackSurfaceClicked,
      trackTokenSurfaceClicked: mockTrackTokenSurfaceClicked,
    });
    (useQuickDepositStablecoins as jest.Mock).mockReturnValue(undefined);
    (useMoneyDepositNavigation as jest.Mock).mockReturnValue({
      navigateToMoneyDeposit: mockNavigateToMoneyDeposit,
    });
    (useMMPayFiatConfig as jest.Mock).mockReturnValue({
      enabledTransactionTypes: [TransactionType.moneyAccountDeposit],
      maxDelayMinutesForPaymentMethods: 10,
    });
    (
      selectHasMoneyDepositAssetsMeetingMinimumBalance as unknown as jest.Mock
    ).mockReturnValue(true);
    (useRegionHasFiatProvider as jest.Mock).mockReturnValue(true);
    jest.mocked(selectMoneyAccountVaultConfig).mockReturnValue({
      ...DEV_VAULT_CONFIG,
      chainId: CHAIN_IDS.MONAD,
    });
    jest.mocked(selectRelayFixedSpread).mockReturnValue({ routes: [] });
    (selectMoneyMovementNeobank as unknown as jest.Mock).mockReturnValue({
      chooseCurrency: false,
      regionOverride: undefined,
    });
    (selectNeobankMarkets as unknown as jest.Mock).mockReturnValue([
      { currency: 'BRL', regions: ['BR'] },
    ]);
    (selectUsableVbaAutoramp as unknown as jest.Mock).mockReturnValue(
      undefined,
    );
    (selectGeolocationLocation as unknown as jest.Mock).mockReturnValue('BR');
    (
      selectMoneyAccountAccessBlockReason as unknown as jest.Mock
    ).mockReturnValue(undefined);
    (selectMfaAddressPendingRestore as unknown as jest.Mock).mockReturnValue(
      undefined,
    );
    (
      selectAssetsBySelectedAccountGroup as unknown as jest.Mock
    ).mockReturnValue({});
    delete process.env.MM_MONEY_VBA_GEO_BYPASS;
  });

  const trackDeposit = (
    decision = {
      redirect_target: SCREEN_NAMES.MONEY_SPLASH,
      button_intent: MONEY_BUTTON_INTENTS.GO_TO_MONEY_SPLASH,
    },
  ) => {
    const track = mockNavigateToMoneyDeposit.mock.calls[0][0]?.track;
    if (!track) {
      throw new Error('navigateToMoneyDeposit was called without a track');
    }
    track(decision);
  };

  describe('Money account availability', () => {
    it('redirects to the feature-unavailable modal when Money is disabled', () => {
      (
        selectMoneyAccountAccessBlockReason as unknown as jest.Mock
      ).mockReturnValue('feature_disabled');

      const { queryByTestId } = renderWithProvider(<MoneyAddMoneySheet />);

      expect(queryByTestId(MoneyAddMoneySheetTestIds.CONTAINER)).toBeNull();
      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.MONEY.MODALS.DEEPLINK_MODAL,
        {
          title: strings('money.deeplink_modal.money_account_disabled.title'),
          description: strings(
            'money.deeplink_modal.money_account_disabled.description',
          ),
        },
      );
    });

    it('redirects to the geo-block sheet when Money is geo-ineligible', () => {
      (
        selectMoneyAccountAccessBlockReason as unknown as jest.Mock
      ).mockReturnValue('geo_blocked');

      const { queryByTestId } = renderWithProvider(<MoneyAddMoneySheet />);

      expect(queryByTestId(MoneyAddMoneySheetTestIds.CONTAINER)).toBeNull();
      expect(mockNavigate).toHaveBeenCalledWith(Routes.MONEY.MODALS.ROOT, {
        screen: Routes.MONEY.MODALS.GEO_BLOCK_SHEET,
      });
    });
  });

  it('renders all options', () => {
    const { getByText, queryByText, queryByTestId } = renderWithProvider(
      <MoneyAddMoneySheet />,
    );

    expect(getByText('Convert crypto')).toBeOnTheScreen();
    expect(getByText('Debit card or Apple Pay')).toBeOnTheScreen();
    expect(getByText('Bank transfer')).toBeOnTheScreen();
    expect(
      queryByTestId(MoneyAddMoneySheetTestIds.MOVE_STABLECOIN_OPTION),
    ).toBeNull();
    expect(queryByText('External address')).toBeNull();
    expect(queryByText('Coming soon')).toBeNull();
    expect(
      queryByTestId(MoneyAddMoneySheetTestIds.RECEIVE_EXTERNAL_ROW),
    ).toBeNull();
  });

  it('renders the shared no-fee tag on the Bank transfer row', () => {
    const { getByTestId } = renderWithProvider(<MoneyAddMoneySheet />);

    const bankAccountRow = within(
      getByTestId(MoneyAddMoneySheetTestIds.BANK_ACCOUNT_ROW),
    );

    expect(bankAccountRow.getByTestId('no-fee-tag')).toBeOnTheScreen();
  });

  it('renders the deposit option as "Debit card" without Apple Pay on Android', () => {
    const originalOS = Platform.OS;
    Platform.OS = 'android';

    try {
      const { getByText, queryByText, getByTestId } = renderWithProvider(
        <MoneyAddMoneySheet />,
      );

      expect(getByText('Debit card')).toBeOnTheScreen();
      expect(queryByText('Debit card or Apple Pay')).toBeNull();
      expect(
        getByTestId(MoneyAddMoneySheetTestIds.DEPOSIT_FUNDS_OPTION),
      ).toBeOnTheScreen();
    } finally {
      Platform.OS = originalOS;
    }
  });

  it('renders the "Add funds" title', () => {
    const { getByText } = renderWithProvider(<MoneyAddMoneySheet />);

    expect(getByText('Add funds')).toBeOnTheScreen();
  });

  it('initiates a deposit with autoSelectFiatPayment when Deposit funds is pressed', () => {
    const { getByTestId } = renderWithProvider(<MoneyAddMoneySheet />);

    fireEvent.press(
      getByTestId(MoneyAddMoneySheetTestIds.DEPOSIT_FUNDS_OPTION),
    );

    expect(mockOnCloseBottomSheet).toHaveBeenCalledTimes(1);
    expect(mockNavigateToMoneyDeposit).toHaveBeenCalledWith({
      autoSelectFiatPayment: true,
      intent: 'card',
      track: expect.any(Function),
    });
  });

  it.each([
    [
      'Convert crypto',
      MoneyAddMoneySheetTestIds.CONVERT_CRYPTO_OPTION,
      { intent: 'convert' },
    ],
    [
      'Deposit funds',
      MoneyAddMoneySheetTestIds.DEPOSIT_FUNDS_OPTION,
      { autoSelectFiatPayment: true, intent: 'card' },
    ],
  ])(
    'forwards the launch source of the caller that opened the sheet when %s is pressed',
    (_label, testID, expectedOptions) => {
      mockRouteParams = { launchedFrom: ConfirmationLaunchSource.Rewards };

      const { getByTestId } = renderWithProvider(<MoneyAddMoneySheet />);

      fireEvent.press(getByTestId(testID));

      expect(mockNavigateToMoneyDeposit).toHaveBeenCalledWith({
        ...expectedOptions,
        launchedFrom: ConfirmationLaunchSource.Rewards,
        track: expect.any(Function),
      });
    },
  );

  it('initiates a deposit when Convert crypto is pressed', () => {
    const { getByTestId } = renderWithProvider(<MoneyAddMoneySheet />);

    fireEvent.press(
      getByTestId(MoneyAddMoneySheetTestIds.CONVERT_CRYPTO_OPTION),
    );

    expect(mockOnCloseBottomSheet).toHaveBeenCalledTimes(1);
    expect(mockNavigateToMoneyDeposit).toHaveBeenCalledWith({
      intent: 'convert',
      track: expect.any(Function),
    });
  });

  it('hides the Deposit funds option when moneyAccountDeposit is not in enabledTransactionTypes', () => {
    (useMMPayFiatConfig as jest.Mock).mockReturnValue({
      enabledTransactionTypes: [],
      maxDelayMinutesForPaymentMethods: 10,
    });

    const { queryByTestId } = renderWithProvider(<MoneyAddMoneySheet />);

    expect(
      queryByTestId(MoneyAddMoneySheetTestIds.DEPOSIT_FUNDS_OPTION),
    ).toBeNull();
  });

  it('hides the Deposit funds option when the region has no usable fiat provider', () => {
    (useRegionHasFiatProvider as jest.Mock).mockReturnValue(false);

    const { queryByTestId, getByTestId } = renderWithProvider(
      <MoneyAddMoneySheet />,
    );

    expect(
      queryByTestId(MoneyAddMoneySheetTestIds.DEPOSIT_FUNDS_OPTION),
    ).toBeNull();
    // Other options are unaffected.
    expect(
      getByTestId(MoneyAddMoneySheetTestIds.CONVERT_CRYPTO_OPTION),
    ).toBeOnTheScreen();
    expect(
      queryByTestId(MoneyAddMoneySheetTestIds.MOVE_STABLECOIN_OPTION),
    ).toBeNull();
    expect(
      getByTestId(MoneyAddMoneySheetTestIds.BANK_ACCOUNT_ROW),
    ).toBeOnTheScreen();
    expect(
      queryByTestId(MoneyAddMoneySheetTestIds.RECEIVE_EXTERNAL_ROW),
    ).toBeNull();
  });

  it('shows the Deposit funds option when the region has a usable fiat provider', () => {
    (useRegionHasFiatProvider as jest.Mock).mockReturnValue(true);

    const { getByTestId } = renderWithProvider(<MoneyAddMoneySheet />);

    expect(
      getByTestId(MoneyAddMoneySheetTestIds.DEPOSIT_FUNDS_OPTION),
    ).toBeOnTheScreen();
  });

  it('gates on the mUSD-on-Monad asset id', () => {
    renderWithProvider(<MoneyAddMoneySheet />);

    expect(useRegionHasFiatProvider).toHaveBeenCalledWith(
      MUSD_TOKEN_ASSET_ID_BY_CHAIN[CHAIN_IDS.MONAD],
    );
  });

  it('disables the Convert crypto option when there is no eligible deposit asset', () => {
    (
      selectHasMoneyDepositAssetsMeetingMinimumBalance as unknown as jest.Mock
    ).mockReturnValue(false);

    const { getByTestId } = renderWithProvider(<MoneyAddMoneySheet />);

    expect(
      getByTestId(MoneyAddMoneySheetTestIds.CONVERT_CRYPTO_OPTION),
    ).toBeOnTheScreen();

    fireEvent.press(
      getByTestId(MoneyAddMoneySheetTestIds.CONVERT_CRYPTO_OPTION),
    );

    expect(mockOnCloseBottomSheet).not.toHaveBeenCalled();
    expect(mockNavigateToMoneyDeposit).not.toHaveBeenCalled();
  });

  it('enables the Convert crypto option when there is an eligible deposit asset', () => {
    (
      selectHasMoneyDepositAssetsMeetingMinimumBalance as unknown as jest.Mock
    ).mockReturnValue(true);

    const { getByTestId } = renderWithProvider(<MoneyAddMoneySheet />);

    fireEvent.press(
      getByTestId(MoneyAddMoneySheetTestIds.CONVERT_CRYPTO_OPTION),
    );

    expect(mockOnCloseBottomSheet).toHaveBeenCalledTimes(1);
    expect(mockNavigateToMoneyDeposit).toHaveBeenCalledWith({
      intent: 'convert',
      track: expect.any(Function),
    });
  });

  it('shows the Deposit funds option when fiat deposit is enabled', () => {
    (useMMPayFiatConfig as jest.Mock).mockReturnValue({
      enabledTransactionTypes: [TransactionType.moneyAccountDeposit],
      maxDelayMinutesForPaymentMethods: 10,
    });

    const { getByTestId } = renderWithProvider(<MoneyAddMoneySheet />);

    expect(
      getByTestId(MoneyAddMoneySheetTestIds.DEPOSIT_FUNDS_OPTION),
    ).toBeOnTheScreen();
  });

  it('hides the Deposit funds option when fiat deposit is disabled', () => {
    (useMMPayFiatConfig as jest.Mock).mockReturnValue({
      enabledTransactionTypes: [],
      maxDelayMinutesForPaymentMethods: 10,
    });

    const { queryByTestId } = renderWithProvider(<MoneyAddMoneySheet />);

    expect(
      queryByTestId(MoneyAddMoneySheetTestIds.DEPOSIT_FUNDS_OPTION),
    ).toBeNull();
  });

  it('navigates to MM Pay with autoSelectFiatPayment when Debit card or Apple Pay is pressed', () => {
    const { getByTestId } = renderWithProvider(<MoneyAddMoneySheet />);

    fireEvent.press(
      getByTestId(MoneyAddMoneySheetTestIds.DEPOSIT_FUNDS_OPTION),
    );

    expect(mockNavigateToMoneyDeposit).toHaveBeenCalledWith({
      autoSelectFiatPayment: true,
      intent: 'card',
      track: expect.any(Function),
    });
  });

  it('keeps Debit card or Apple Pay active with no coming-soon rows', () => {
    const { getByTestId, queryByText } = renderWithProvider(
      <MoneyAddMoneySheet />,
    );

    expect(queryByText('Coming soon')).toBeNull();

    fireEvent.press(
      getByTestId(MoneyAddMoneySheetTestIds.DEPOSIT_FUNDS_OPTION),
    );

    expect(mockNavigateToMoneyDeposit).toHaveBeenCalledWith({
      autoSelectFiatPayment: true,
      intent: 'card',
      track: expect.any(Function),
    });
  });

  // Returns the option-row testIDs in rendered order. Each row carries its
  // testID on both the composite TouchableOpacity and its host view, so we
  // dedupe to first occurrence (which preserves render order).
  const getOptionOrder = (
    root: ReturnType<typeof renderWithProvider>['UNSAFE_root'],
    optionTestIds: string[] = [
      MoneyAddMoneySheetTestIds.BANK_ACCOUNT_ROW,
      MoneyAddMoneySheetTestIds.CONVERT_CRYPTO_OPTION,
      MoneyAddMoneySheetTestIds.DEPOSIT_FUNDS_OPTION,
    ],
  ): string[] => {
    const seen = new Set<string>();
    return root
      .findAll((node) => optionTestIds.includes(node.props.testID))
      .map((node) => node.props.testID as string)
      .filter((id) => {
        if (seen.has(id)) {
          return false;
        }
        seen.add(id);
        return true;
      });
  };

  it('renders Bank transfer last, after Convert crypto and Debit card, when all options are enabled', () => {
    const { UNSAFE_root } = renderWithProvider(<MoneyAddMoneySheet />);
    const order = getOptionOrder(UNSAFE_root);

    expect(order).toEqual([
      MoneyAddMoneySheetTestIds.CONVERT_CRYPTO_OPTION,
      MoneyAddMoneySheetTestIds.DEPOSIT_FUNDS_OPTION,
      MoneyAddMoneySheetTestIds.BANK_ACCOUNT_ROW,
    ]);
  });

  it('keeps Convert crypto first and Bank transfer last when Convert crypto is disabled', () => {
    (
      selectHasMoneyDepositAssetsMeetingMinimumBalance as unknown as jest.Mock
    ).mockReturnValue(false);

    const { UNSAFE_root, getByTestId } = renderWithProvider(
      <MoneyAddMoneySheet />,
    );
    const order = getOptionOrder(UNSAFE_root);

    expect(
      getByTestId(MoneyAddMoneySheetTestIds.CONVERT_CRYPTO_OPTION),
    ).toBeDisabled();
    expect(order).toEqual([
      MoneyAddMoneySheetTestIds.CONVERT_CRYPTO_OPTION,
      MoneyAddMoneySheetTestIds.DEPOSIT_FUNDS_OPTION,
      MoneyAddMoneySheetTestIds.BANK_ACCOUNT_ROW,
    ]);
  });

  describe('stablecoin quick deposit', () => {
    const tokenAddress = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913' as const;

    const option = (
      symbol: QuickDepositStablecoinOption['symbol'],
      intent: QuickDepositStablecoinOption['intent'],
    ): QuickDepositStablecoinOption => ({
      symbol,
      intent,
      aggregatedBalance: '65',
      preferredPaymentToken: {
        address: tokenAddress,
        chainId: CHAIN_IDS.BASE,
      },
    });

    const symbols = [
      ['USDC', 'addUsdc'],
      ['USDT', 'addUsdt'],
      ['mUSD', 'addMusd'],
    ] as const;

    it.each(symbols)('shows %s on the row', (symbol, intent) => {
      (useQuickDepositStablecoins as jest.Mock).mockReturnValue(
        option(symbol, intent),
      );

      const { getByTestId, getByText } = renderWithProvider(
        <MoneyAddMoneySheet />,
      );

      expect(
        getByTestId(MoneyAddMoneySheetTestIds.MOVE_STABLECOIN_OPTION),
      ).toBeOnTheScreen();
      expect(getByText('$65.00')).toBeOnTheScreen();
      expect(getByText(symbol)).toBeOnTheScreen();
    });

    it.each([
      [
        'subsidized route to the Money vault asset',
        CHAIN_IDS.BASE,
        tokenAddress,
        CHAIN_IDS.MONAD,
        true,
      ],
      [
        'no configured route',
        CHAIN_IDS.BASE,
        undefined,
        CHAIN_IDS.MONAD,
        false,
      ],
      [
        'same address on a different source chain',
        CHAIN_IDS.MAINNET,
        tokenAddress,
        CHAIN_IDS.MONAD,
        false,
      ],
      [
        'different source address on the same chain',
        CHAIN_IDS.BASE,
        MUSD_TOKEN_ADDRESS,
        CHAIN_IDS.MONAD,
        false,
      ],
      [
        'subsidized route to another chain',
        CHAIN_IDS.BASE,
        tokenAddress,
        CHAIN_IDS.LINEA_MAINNET,
        false,
      ],
    ] as const)(
      'shows the badge only for the selected Money deposit route: %s',
      (_scenario, sourceChain, sourceToken, targetChain, showBadge) => {
        jest
          .mocked(useQuickDepositStablecoins)
          .mockReturnValue(option('USDC', 'addUsdc'));
        jest.mocked(selectRelayFixedSpread).mockReturnValue({
          routes: sourceToken
            ? [
                {
                  sourceChain,
                  sourceToken,
                  targetChain,
                  targetToken: MUSD_TOKEN_ADDRESS,
                },
              ]
            : [],
        });

        const { getByTestId } = renderWithProvider(<MoneyAddMoneySheet />);
        const row = within(
          getByTestId(MoneyAddMoneySheetTestIds.MOVE_STABLECOIN_OPTION),
        );

        if (showBadge) {
          expect(row.getByTestId('no-fee-tag')).toBeOnTheScreen();
        } else {
          expect(row.queryByTestId('no-fee-tag')).toBeNull();
        }
      },
    );

    it.each([
      [CHAIN_IDS.MONAD, true],
      [CHAIN_IDS.LINEA_MAINNET, false],
    ] as const)(
      'shows the direct Monad mUSD badge only for the Monad vault (vault chain %s)',
      (vaultChain, showBadge) => {
        jest.mocked(selectMoneyAccountVaultConfig).mockReturnValue({
          ...DEV_VAULT_CONFIG,
          chainId: vaultChain,
        });
        jest.mocked(useQuickDepositStablecoins).mockReturnValue({
          ...option('mUSD', 'addMusd'),
          preferredPaymentToken: {
            address: MUSD_TOKEN_ADDRESS,
            chainId: CHAIN_IDS.MONAD,
          },
        });

        const { getByTestId } = renderWithProvider(<MoneyAddMoneySheet />);
        const row = within(
          getByTestId(MoneyAddMoneySheetTestIds.MOVE_STABLECOIN_OPTION),
        );

        expect(row.queryAllByTestId('no-fee-tag')).toHaveLength(
          showBadge ? 1 : 0,
        );
      },
    );

    it.each(symbols)(
      'deposits with %s when the row is pressed',
      (symbol, intent) => {
        (useQuickDepositStablecoins as jest.Mock).mockReturnValue(
          option(symbol, intent),
        );

        const { getByTestId } = renderWithProvider(<MoneyAddMoneySheet />);

        fireEvent.press(
          getByTestId(MoneyAddMoneySheetTestIds.MOVE_STABLECOIN_OPTION),
        );

        expect(mockNavigateToMoneyDeposit).toHaveBeenCalledWith({
          intent,
          preferredPaymentToken: {
            address: tokenAddress,
            chainId: CHAIN_IDS.BASE,
          },
          track: expect.any(Function),
        });
      },
    );

    it.each(symbols)(
      'forwards the deposit navigation target when %s is pressed',
      (symbol, intent) => {
        (useQuickDepositStablecoins as jest.Mock).mockReturnValue(
          option(symbol, intent),
        );

        const { getByTestId } = renderWithProvider(<MoneyAddMoneySheet />);

        fireEvent.press(
          getByTestId(MoneyAddMoneySheetTestIds.MOVE_STABLECOIN_OPTION),
        );

        trackDeposit();

        expect(mockTrackTokenSurfaceClicked).toHaveBeenCalledWith({
          component_name: COMPONENT_NAMES.MONEY_ADD_MONEY_SHEET_MOVE_STABLECOIN,
          redirect_target: SCREEN_NAMES.MONEY_SPLASH,
          token_symbol: symbol,
          token_position_in_list: 1,
          token_chain_id: CHAIN_IDS.BASE,
          tokens_in_list: 1,
          token_has_balance: true,
        });
      },
    );

    it('hides the stablecoin row, including Add mUSD, when the account holds none', () => {
      (useQuickDepositStablecoins as jest.Mock).mockReturnValue(undefined);
      const { queryByTestId, queryByText } = renderWithProvider(
        <MoneyAddMoneySheet />,
      );
      expect(
        queryByTestId(MoneyAddMoneySheetTestIds.MOVE_STABLECOIN_OPTION),
      ).toBeNull();
      expect(queryByText('Add mUSD')).toBeNull();
    });

    it('renders after Convert crypto and before Debit card and Bank transfer', () => {
      (useQuickDepositStablecoins as jest.Mock).mockReturnValue(
        option('USDC', 'addUsdc'),
      );

      const { UNSAFE_root } = renderWithProvider(<MoneyAddMoneySheet />);
      const order = getOptionOrder(UNSAFE_root, [
        MoneyAddMoneySheetTestIds.BANK_ACCOUNT_ROW,
        MoneyAddMoneySheetTestIds.CONVERT_CRYPTO_OPTION,
        MoneyAddMoneySheetTestIds.DEPOSIT_FUNDS_OPTION,
        MoneyAddMoneySheetTestIds.MOVE_STABLECOIN_OPTION,
      ]);

      expect(order).toEqual([
        MoneyAddMoneySheetTestIds.CONVERT_CRYPTO_OPTION,
        MoneyAddMoneySheetTestIds.MOVE_STABLECOIN_OPTION,
        MoneyAddMoneySheetTestIds.DEPOSIT_FUNDS_OPTION,
        MoneyAddMoneySheetTestIds.BANK_ACCOUNT_ROW,
      ]);
    });

    it('keeps Convert crypto, the stablecoin row and Bank transfer in order when Debit card is hidden', () => {
      (useQuickDepositStablecoins as jest.Mock).mockReturnValue(
        option('USDC', 'addUsdc'),
      );
      (useRegionHasFiatProvider as jest.Mock).mockReturnValue(false);

      const { UNSAFE_root } = renderWithProvider(<MoneyAddMoneySheet />);
      const order = getOptionOrder(UNSAFE_root, [
        MoneyAddMoneySheetTestIds.BANK_ACCOUNT_ROW,
        MoneyAddMoneySheetTestIds.CONVERT_CRYPTO_OPTION,
        MoneyAddMoneySheetTestIds.MOVE_STABLECOIN_OPTION,
      ]);

      expect(order).toEqual([
        MoneyAddMoneySheetTestIds.CONVERT_CRYPTO_OPTION,
        MoneyAddMoneySheetTestIds.MOVE_STABLECOIN_OPTION,
        MoneyAddMoneySheetTestIds.BANK_ACCOUNT_ROW,
      ]);
    });
  });

  describe('with an MFA address pending restore', () => {
    const MFA_ADDRESS = '0x0000000000000000000000000000000000000002';
    const MUSD_ADDRESS = '0xaca92e438df0b2401ff60da7e4337b687a2435da';
    const MUSD_ASSET = {
      assetId: MUSD_ADDRESS,
      chainId: CHAIN_IDS.BASE,
      symbol: 'mUSD',
    };
    const stablecoin = (symbol: 'USDC' | 'mUSD') => ({
      symbol,
      intent: symbol === 'mUSD' ? 'addMusd' : 'addUsdc',
      aggregatedBalance: '65',
      preferredPaymentToken: { address: MUSD_ADDRESS, chainId: CHAIN_IDS.BASE },
    });

    beforeEach(() => {
      (selectMfaAddressPendingRestore as unknown as jest.Mock).mockReturnValue(
        MFA_ADDRESS,
      );
      (
        selectAssetsBySelectedAccountGroup as unknown as jest.Mock
      ).mockReturnValue({ [CHAIN_IDS.BASE]: [MUSD_ASSET] });
      (useQuickDepositStablecoins as jest.Mock).mockReturnValue(
        stablecoin('mUSD'),
      );
    });

    it('renders only the mUSD row', () => {
      const { getByTestId, queryByTestId } = renderWithProvider(
        <MoneyAddMoneySheet />,
      );

      expect(
        getByTestId(MoneyAddMoneySheetTestIds.MOVE_STABLECOIN_OPTION),
      ).toBeOnTheScreen();
      expect(
        queryByTestId(MoneyAddMoneySheetTestIds.DEPOSIT_FUNDS_OPTION),
      ).toBeNull();
      expect(
        queryByTestId(MoneyAddMoneySheetTestIds.CONVERT_CRYPTO_OPTION),
      ).toBeNull();
      expect(
        queryByTestId(MoneyAddMoneySheetTestIds.BANK_ACCOUNT_ROW),
      ).toBeNull();
      expect(
        queryByTestId(MoneyAddMoneySheetTestIds.RECEIVE_EXTERNAL_ROW),
      ).toBeNull();
    });

    it('opens send with mUSD and the MFA address as recipient when the mUSD row is pressed', () => {
      const { getByTestId } = renderWithProvider(<MoneyAddMoneySheet />);

      fireEvent.press(
        getByTestId(MoneyAddMoneySheetTestIds.MOVE_STABLECOIN_OPTION),
      );

      expect(mockOnCloseBottomSheet).toHaveBeenCalledTimes(1);
      expect(handleSendPageNavigation).toHaveBeenCalledWith(mockNavigate, {
        location: InitSendLocation.MoneyAddSheet,
        asset: MUSD_ASSET,
        predefinedRecipient: expect.objectContaining({ address: MFA_ADDRESS }),
      });
    });

    it('hides the badge even when the token has a subsidized Money deposit route', () => {
      jest.mocked(selectRelayFixedSpread).mockReturnValue({
        routes: [
          {
            sourceChain: CHAIN_IDS.BASE,
            sourceToken: MUSD_ADDRESS,
            targetChain: CHAIN_IDS.MONAD,
            targetToken: MUSD_TOKEN_ADDRESS,
          },
        ],
      });

      const { getByTestId } = renderWithProvider(<MoneyAddMoneySheet />);

      expect(
        within(
          getByTestId(MoneyAddMoneySheetTestIds.MOVE_STABLECOIN_OPTION),
        ).queryByTestId('no-fee-tag'),
      ).toBeNull();
    });

    it('does not start a deposit when the mUSD row is pressed', () => {
      const { getByTestId } = renderWithProvider(<MoneyAddMoneySheet />);

      fireEvent.press(
        getByTestId(MoneyAddMoneySheetTestIds.MOVE_STABLECOIN_OPTION),
      );

      expect(mockNavigateToMoneyDeposit).not.toHaveBeenCalled();
    });

    it('asks for the mUSD row only', () => {
      renderWithProvider(<MoneyAddMoneySheet />);

      expect(useQuickDepositStablecoins).toHaveBeenCalledWith({
        musdOnly: true,
      });
    });
  });

  describe('analytics', () => {
    it('initialises useMoneyAnalytics with MONEY_ADD_MONEY_SHEET bottom_sheet_name', () => {
      renderWithProvider(<MoneyAddMoneySheet />);

      expect(useMoneyAnalytics).toHaveBeenCalledWith({
        bottom_sheet_name: BOTTOM_SHEET_NAMES.MONEY_ADD_MONEY_SHEET,
      });
    });

    it('calls trackBottomSheetViewed on mount', () => {
      renderWithProvider(<MoneyAddMoneySheet />);

      expect(mockTrackBottomSheetViewed).toHaveBeenCalledTimes(1);
    });

    it('calls trackSurfaceClicked with BANK_ACCOUNT component when "Bank transfer" row is pressed', () => {
      const { getByTestId } = renderWithProvider(<MoneyAddMoneySheet />);

      fireEvent.press(getByTestId(MoneyAddMoneySheetTestIds.BANK_ACCOUNT_ROW));

      expect(mockTrackSurfaceClicked).toHaveBeenCalledWith({
        component_name: COMPONENT_NAMES.MONEY_ADD_MONEY_SHEET_BANK_ACCOUNT,
        redirect_target: SCREEN_NAMES.VBA_ONBOARDING,
      });
      expect(mockStartVbaCufJourney).toHaveBeenCalledWith(
        VBA_CUF_ENTRY_SURFACE.ADD_MONEY_SHEET,
      );
    });

    it('forwards the splash decision target when "Convert crypto" row is pressed', () => {
      const { getByTestId } = renderWithProvider(<MoneyAddMoneySheet />);

      fireEvent.press(
        getByTestId(MoneyAddMoneySheetTestIds.CONVERT_CRYPTO_OPTION),
      );

      trackDeposit();

      expect(mockTrackSurfaceClicked).toHaveBeenCalledWith({
        component_name: COMPONENT_NAMES.MONEY_ADD_MONEY_SHEET_CONVERT_CRYPTO,
        redirect_target: SCREEN_NAMES.MONEY_SPLASH,
      });
    });

    it('forwards the direct decision target when "Deposit funds" row is pressed', () => {
      const { getByTestId } = renderWithProvider(<MoneyAddMoneySheet />);

      fireEvent.press(
        getByTestId(MoneyAddMoneySheetTestIds.DEPOSIT_FUNDS_OPTION),
      );

      trackDeposit({
        redirect_target: SCREEN_NAMES.MONEY_DEPOSIT,
        button_intent: MONEY_BUTTON_INTENTS.ADD_MONEY,
      });

      expect(mockTrackSurfaceClicked).toHaveBeenCalledWith({
        component_name: COMPONENT_NAMES.MONEY_ADD_MONEY_SHEET_DEPOSIT_FUNDS,
        redirect_target: SCREEN_NAMES.MONEY_DEPOSIT,
      });
    });
  });
});
