import React, { act } from 'react';
import { merge, noop } from 'lodash';
import { toast } from '@metamask/design-system-react-native';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import Engine from '../../../../../../core/Engine';
import {
  CustomAmountInfo,
  CustomAmountInfoProps,
  AdvancedCustomAmountInfoSkeleton,
  CustomAmountInfoSkeleton,
  PrefillCustomAmountInfoSkeleton,
} from './custom-amount-info';
import { simpleSendTransactionControllerMock } from '../../../__mocks__/controllers/transaction-controller-mock';
import { transactionApprovalControllerMock } from '../../../__mocks__/controllers/approval-controller-mock';
import { otherControllersMock } from '../../../__mocks__/controllers/other-controllers-mock';
import { useTransactionPayToken } from '../../../hooks/pay/useTransactionPayToken';
import { useTransactionCustomAmount } from '../../../hooks/transactions/useTransactionCustomAmount';
import { useConfirmationContext } from '../../../context/confirmation-context';
import { Alert, Severity } from '../../../types/alerts';
import { AlertKeys } from '../../../constants/alerts';
import {
  AlertsContextParams,
  useAlerts,
} from '../../../context/alert-system-context';
import { usePendingAmountAlerts } from '../../../hooks/alerts/usePendingAmountAlerts';
import { usePredictDepositPlanAlert } from '../../../hooks/alerts/usePredictDepositPlanAlert';
import { useTransactionCustomAmountAlerts } from '../../../hooks/transactions/useTransactionCustomAmountAlerts';
import { useAccountTokens } from '../../../hooks/send/useAccountTokens';
import { useTransactionPayAvailableTokens } from '../../../hooks/pay/useTransactionPayAvailableTokens';
import { AssetType } from '../../../types/token';
import {
  useTransactionPayFiatPayment,
  useTransactionPayRequiredTokens,
  useTransactionPayPrimaryRequiredToken,
  useIsTransactionPayQuoteLoading,
  useTransactionPayQuotesRaw,
  useTransactionPayQuotesLastUpdated,
} from '../../../hooks/pay/useTransactionPayData';
import { strings } from '../../../../../../../locales/i18n';
import { Hex } from '@metamask/utils';
import {
  TransactionPayRequiredToken,
  TransactionPayStrategy,
} from '@metamask/transaction-pay-controller';
import { useRoute } from '@react-navigation/native';
import { getMoneyAccountDepositIntent } from '../../../../../UI/Money/hooks/useMoneyAccount';
import { fireEvent, within } from '@testing-library/react-native';
import { KeypadTestIds } from '../../../../../Base/Keypad/Keypad.testIds';
import { Platform } from 'react-native';
import { TransactionType } from '@metamask/transaction-controller';
import { useConfirmActions } from '../../../hooks/useConfirmActions';
import { CustomAmountInfoTestIds } from './custom-amount-info.testIds';
import {
  ConfirmationFooterSelectorIDs,
  TransactionPayComponentIDs,
} from '../../../ConfirmationView.testIds';
import { useTransactionMetadataRequest } from '../../../hooks/transactions/useTransactionMetadataRequest';
import { useTokenFiatRates } from '../../../hooks/tokens/useTokenFiatRates';
import { useTransactionPayWithdraw } from '../../../hooks/pay/useTransactionPayWithdraw';
import { useTransactionAccountOverride } from '../../../hooks/transactions/useTransactionAccountOverride';
import { useMoneyNoFeeTokens } from '../../../hooks/pay/useMoneyNoFeeTokens';
import { usePayWithMoneyAccountSection } from '../../../hooks/pay/sections/usePayWithMoneyAccountSection';
import Logger from '../../../../../../util/Logger';
import useClearConfirmationOnBackSwipe from '../../../hooks/ui/useClearConfirmationOnBackSwipe';
import { useAccountNoFundsAlert } from '../../../hooks/alerts/useAccountNoFundsAlert';
import { useTransactionPayAccountLoading } from '../../../hooks/pay/useTransactionPayAccountLoading';
import { mockTheme } from '../../../../../../util/theme';
import { useAutomaticTransactionPayToken } from '../../../hooks/pay/useAutomaticTransactionPayToken';
import { ConfirmationFirstFrameProvider } from '../../../context/confirmation-first-frame-context';
import { DepositPrefillStatus } from '../../../hooks/transactions/useDepositPrefillAmount';
import { useTransactionPayMetrics } from '../../../hooks/pay/useTransactionPayMetrics';
import { useTransactionPayPostQuote } from '../../../hooks/pay/useTransactionPayPostQuote';
import { BalanceProjection } from '../../../../../UI/Money/components/BalanceProjection';
import useMMPayNavigation from '../../../hooks/ui/useMMPayNavigation';
import {
  MM_PAY_AMOUNT_INPUT_TYPE_MANUAL_SNAPPED_MAX,
  useSnapAmountToMax,
} from '../../../hooks/custom-amount/useSnapAmountToMax';
import { PredictNextDepositInfo } from '../predict-next-deposit-info';
import {
  confirmPredictDepositSubmit,
  preparePredictDepositTransfer,
  usePredictDepositConfirmation,
  type PredictDepositToken,
} from '../../../../../UI/PredictNext';
import useNavbar from '../../../hooks/ui/useNavbar';
import { useAddToken } from '../../../hooks/tokens/useAddToken';
import { PREDICT_CURRENCY } from '../../../constants/predict';
import { useSyncPerpsLighterTransactionType } from '../../../hooks/transactions/useSyncPerpsLighterTransactionType';

const MEMBERSHIP_SUBSCRIPTION_TRANSACTION_TYPE =
  TransactionType.membershipSubscription;

const DEPOSIT_TOKEN_MOCK: PredictDepositToken = {
  chainId: '0x2105',
  tokenAddress: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
  symbol: 'USDC',
  name: 'USD Coin',
  decimals: 6,
};

jest.mock('@metamask/design-system-react-native', () => {
  const ReactActual = jest.requireActual('react');
  const PropTypes = jest.requireActual('prop-types');
  const { View } = jest.requireActual('react-native');
  const actual = jest.requireActual('@metamask/design-system-react-native');

  const BottomSheet = ReactActual.forwardRef(
    (
      {
        children,
        onClose,
        onOpen,
        goBack,
        style,
        testID,
        accessibilityLabel,
      }: {
        children?: import('react').ReactNode;
        onClose?: (hasCallback?: boolean) => void;
        onOpen?: () => void;
        goBack?: () => void;
        style?: unknown;
        testID?: string;
        accessibilityLabel?: string;
      },
      ref: import('react').Ref<{
        onOpenBottomSheet: (callback?: () => void) => void;
        onCloseBottomSheet: (callback?: () => void) => void;
      }>,
    ) => {
      ReactActual.useImperativeHandle(ref, () => ({
        onOpenBottomSheet: (callback?: () => void) => {
          onOpen?.();
          callback?.();
        },
        onCloseBottomSheet: (callback?: () => void) => {
          const hasCallback = Boolean(callback);
          onClose?.(hasCallback);
          goBack?.();
          callback?.();
        },
      }));
      return ReactActual.createElement(
        View,
        {
          testID: testID || 'design-system-bottom-sheet-mock',
          style,
          accessibilityLabel,
        },
        children,
      );
    },
  );
  BottomSheet.displayName = 'BottomSheet';
  BottomSheet.propTypes = {
    children: PropTypes.node,
    onClose: PropTypes.func,
    onOpen: PropTypes.func,
    goBack: PropTypes.func,
    style: PropTypes.oneOfType([
      PropTypes.object,
      PropTypes.array,
      PropTypes.number,
    ]),
    testID: PropTypes.string,
    accessibilityLabel: PropTypes.string,
  };

  return {
    ...actual,
    BottomSheet,
    toast: Object.assign(jest.fn(), { dismiss: jest.fn() }),
  };
});

jest.mock('../../../hooks/ui/useClearConfirmationOnBackSwipe');
jest.mock('../../../hooks/ui/useNavbar');
jest.mock('../../../hooks/tokens/useAddToken');
jest.mock('../../../../../UI/PredictNext', () => ({
  confirmPredictDepositSubmit: jest.fn(),
  preparePredictDepositTransfer: jest.fn(),
  usePredictDepositConfirmation: jest.fn(),
  usePredictLegacyDeposit: () => ({
    isAvailable: false,
    isAvailableNow: () => false,
  }),
}));
jest.mock('../../../hooks/custom-amount/useSnapAmountToMax', () => ({
  ...jest.requireActual('../../../hooks/custom-amount/useSnapAmountToMax'),
  useSnapAmountToMax: jest.fn(),
}));
jest.mock('../../../hooks/ui/useMMPayNavigation');
jest.mock('../../../hooks/alerts/useAccountNoFundsAlert');
jest.mock('../../../hooks/pay/useTransactionPayAccountLoading');
jest.mock('../../../hooks/tokens/useTokenFiatRates');
jest.mock('../../../hooks/pay/useAutomaticTransactionPayToken');
jest.mock('../../../hooks/pay/useTransactionPayToken');
jest.mock('../../../hooks/transactions/useTransactionCustomAmount');
jest.mock('../../../context/confirmation-context');
jest.mock('../../../context/alert-system-context');
jest.mock('../../../hooks/transactions/useTransactionCustomAmountAlerts');
jest.mock('../../../hooks/alerts/usePendingAmountAlerts');
jest.mock('../../../hooks/pay/useTransactionPayMetrics');
jest.mock('../../../hooks/pay/useTransactionPayPostQuote');
jest.mock('../../../hooks/send/useAccountTokens');
jest.mock('../../../../../UI/Predict/hooks/usePredictAccountState', () => ({
  usePredictAccountState: () => ({
    data: undefined,
    isLoading: false,
  }),
}));
jest.mock('../../../hooks/pay/useTransactionPayAvailableTokens');
jest.mock('../../../hooks/pay/useTransactionPayData');
jest.mock('../../../hooks/gas/usePredictWithdrawGasFeeToken', () => ({
  usePredictWithdrawGasFeeToken: () => ({
    isPending: false,
    isUnavailable: false,
    recheck: () => Promise.resolve(true),
  }),
}));
jest.mock('../../../hooks/pay/useTransactionPaySelectedFiatPaymentMethod');
jest.mock('../../../hooks/useConfirmActions');
jest.mock('../../../hooks/transactions/useTransactionMetadataRequest');
jest.mock('../../../hooks/pay/useTransactionPayWithdraw', () => ({
  useTransactionPayWithdraw: jest.fn(() => ({
    isWithdraw: false,
    canSelectWithdrawToken: false,
  })),
}));
jest.mock('../../../hooks/transactions/useTransactionAccountOverride');
jest.mock('../../../hooks/transactions/useSyncPerpsLighterTransactionType');
jest.mock('../../../hooks/pay/useMoneyNoFeeTokens');
jest.mock('../../../hooks/pay/sections/usePayWithMoneyAccountSection');
// Reaches the Money Account balance query via `useIsMoneyAccountFlagDefault`,
// which the `usePayWithMoneyAccountSection` mock above does not intercept.
jest.mock('../../../hooks/pay/usePayMoneyAccountAvailable', () => ({
  // Not a jest.fn(): `jest.resetAllMocks()` below would wipe its return value.
  usePayMoneyAccountAvailable: () => ({ isAvailable: true, isPending: false }),
}));
jest.mock('../../../hooks/pay/useTransactionPayBalance', () => ({
  // Not a jest.fn(): `jest.resetAllMocks()` below would wipe its return value.
  useTransactionPayBalance: () => ({
    balanceRaw: '0',
    balanceUsd: 0,
  }),
}));
jest.mock('../../rows/perps-account-picker-row', () => ({
  PerpsAccountPickerRow: () => null,
}));
jest.mock('../../rows/money-deposit-to-row', () => {
  const { View } = jest.requireActual('react-native');
  return {
    MoneyDepositToRow: () => <View testID="money-deposit-to-row-mock" />,
  };
});
const mockPerpsReceiveToRow = jest.fn();
const mockPerpsWithdrawFromRow = jest.fn();
jest.mock('../../rows/perps-receive-to-row', () => ({
  DEFAULT_PERPS_RECEIVE_DESTINATION: 'hyperliquid',
  PerpsReceiveToRow: (props: unknown): null => {
    mockPerpsReceiveToRow(props);
    return null;
  },
}));
jest.mock('../../rows/perps-withdraw-from-row', () => ({
  DEFAULT_PERPS_WITHDRAW_SOURCE: 'hyperliquid',
  PerpsWithdrawFromRow: (props: unknown): null => {
    mockPerpsWithdrawFromRow(props);
    return null;
  },
}));
jest.mock('../../rows/predict-account-picker-row', () => ({
  PredictAccountPickerRow: () => null,
}));
jest.mock('../../../../../../util/transaction-controller', () => ({}));
jest.mock('../../../../../UI/Money/hooks/useMoneyAccount', () => ({
  ...jest.requireActual('../../../../../UI/Money/hooks/useMoneyAccount'),
  getMoneyAccountDepositIntent: jest.fn(),
}));

const mockTransactionPayControllerState = {
  transactionData: {} as Record<
    string,
    { isLoading?: boolean; quotesLastUpdated?: number }
  >,
};

jest.mock('../../../../../../core/Engine', () => ({
  context: {
    TransactionPayController: {
      get state() {
        return mockTransactionPayControllerState;
      },
      updateFiatPayment: jest.fn(),
    },
    TransactionController: {
      state: { transactions: [] },
    },
  },
}));
jest.mock('../../PayAccountSelector', () => {
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: () => <View testID="pay-account-selector" />,
  };
});
jest.mock('../../../../../UI/Money/components/BalanceProjection', () => ({
  BalanceProjection: jest.fn(() => null),
}));
jest.mock('../../../hooks/metrics/useConfirmationAlertMetrics', () => ({
  useConfirmationAlertMetrics: () => ({
    trackInlineAlertClicked: jest.fn(),
    trackAlertActionClicked: jest.fn(),
    trackAlertRendered: jest.fn(),
  }),
}));
jest.mock('../../../hooks/metrics/useConfirmationMetricEvents', () => ({
  useConfirmationMetricEvents: () => ({
    setConfirmationMetric: jest.fn(),
  }),
}));
jest.mock('../../../../../hooks/useAnalytics/useAnalytics', () => ({
  useAnalytics: () => ({
    trackEvent: jest.fn(),
    createEventBuilder: jest.fn(() => ({
      addProperties: jest.fn(() => ({ build: () => 'built-event' })),
    })),
  }),
}));

// TRAM-3623 funnel events flow through the ramps-owned typed analytics callback.
const mockRampsTrackEvent = jest.fn();
jest.mock('../../../../../UI/Ramp/hooks/useAnalytics', () => ({
  __esModule: true,
  default: () => mockRampsTrackEvent,
}));

const mockUseRampsUserRegion = jest.fn(() => ({
  userRegion: { regionCode: 'us-ca' },
  setUserRegion: jest.fn(),
}));
jest.mock('../../../../../UI/Ramp/hooks/useRampsUserRegion', () => ({
  useRampsUserRegion: () => mockUseRampsUserRegion(),
}));

/** Returns the payload for the first ramps funnel emit of `event`. */
function emittedPayloadFor(event: string): Record<string, unknown> | undefined {
  return mockRampsTrackEvent.mock.calls.find(([type]) => type === event)?.[1];
}

/** How many times the ramps funnel emitted `event`. */
function emitCount(event: string): number {
  return mockRampsTrackEvent.mock.calls.filter(([type]) => type === event)
    .length;
}

const mockGoToBuy = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: jest.fn(),
  useRoute: jest.fn(() => ({ params: {} })),
}));

jest.mock('../../../../../UI/Ramp/hooks/useRampNavigation', () => ({
  ...jest.requireActual('../../../../../UI/Ramp/hooks/useRampNavigation'),
  useRampNavigation: () => ({
    goToBuy: mockGoToBuy,
  }),
}));

jest.mock('../../../../../UI/Ramp/hooks/useHasFiatProvider', () => ({
  useHasFiatProvider: () => true,
}));

jest.mock('../../../../../UI/Ramp/hooks/useRampsPaymentMethods', () => ({
  useRampsPaymentMethods: () => ({
    paymentMethods: [],
    selectedPaymentMethod: null,
    setSelectedPaymentMethod: jest.fn(),
    isFetching: false,
    isLoading: false,
    status: 'idle',
    isSuccess: false,
    error: null,
  }),
}));

const TOKEN_ADDRESS_MOCK = '0x123' as Hex;
const CHAIN_ID_MOCK = '0x1' as Hex;
const TRANSACTION_ID_MOCK = 'tx-mock-id';

function setControllerTransactions(transactions: { id: string }[]) {
  (
    Engine.context.TransactionController as unknown as {
      state: { transactions: { id: string }[] };
    }
  ).state = { transactions };
}

const mockToast = toast as unknown as jest.Mock;

// Resolves `true`, as an amount commit that wrote its amount.
interface DeferredPromise {
  promise: Promise<boolean>;
  reject: (reason?: unknown) => void;
  resolve: () => void;
}

function createDeferredPromise(): DeferredPromise {
  let reject: DeferredPromise['reject'] = noop;
  let resolve: DeferredPromise['resolve'] = noop;
  const promise = new Promise<boolean>((resolvePromise, rejectPromise) => {
    reject = rejectPromise;
    resolve = () => resolvePromise(true);
  });

  return { promise, reject, resolve };
}

// CustomAmountInfo is memoized. Tests update hook mocks then rerender with the
// same props; a changing non-visual child busts memo without remounting state.
let customAmountInfoRenderEpoch = false;

function createCustomAmountInfo(
  props: CustomAmountInfoProps & { transactionType?: TransactionType } = {},
) {
  customAmountInfoRenderEpoch = !customAmountInfoRenderEpoch;
  return (
    <CustomAmountInfo {...props}>
      {customAmountInfoRenderEpoch}
    </CustomAmountInfo>
  );
}

function render(
  props: CustomAmountInfoProps & { transactionType?: TransactionType } = {},
) {
  return renderWithProvider(createCustomAmountInfo(props), {
    state: merge(
      {},
      simpleSendTransactionControllerMock,
      transactionApprovalControllerMock,
      otherControllersMock,
      {
        engine: {
          backgroundState: {
            TransactionController: {
              transactions: [
                {
                  type:
                    props.transactionType ||
                    TransactionType.contractInteraction,
                },
              ],
            },
          },
        },
      },
    ),
  });
}

describe('CustomAmountInfo', () => {
  const useTransactionPayTokenMock = jest.mocked(useTransactionPayToken);
  const useConfirmationContextMock = jest.mocked(useConfirmationContext);
  const useAlertsMock = jest.mocked(useAlerts);
  const useAccountTokensMock = jest.mocked(useAccountTokens);
  const useConfirmActionsMock = jest.mocked(useConfirmActions);

  const useTransactionPayFiatPaymentMock = jest.mocked(
    useTransactionPayFiatPayment,
  );

  const useTransactionPayRequiredTokensMock = jest.mocked(
    useTransactionPayRequiredTokens,
  );

  const useTransactionPayAvailableTokensMock = jest.mocked(
    useTransactionPayAvailableTokens,
  );

  const useIsTransactionPayLoadingMock = jest.mocked(
    useIsTransactionPayQuoteLoading,
  );

  const useTransactionPayQuotesMock = jest.mocked(useTransactionPayQuotesRaw);
  const useTransactionPayQuotesLastUpdatedMock = jest.mocked(
    useTransactionPayQuotesLastUpdated,
  );

  const useTransactionPayPrimaryRequiredTokenMock = jest.mocked(
    useTransactionPayPrimaryRequiredToken,
  );

  const useTransactionCustomAmountAlertsMock = jest.mocked(
    useTransactionCustomAmountAlerts,
  );

  const useTransactionCustomAmountMock = jest.mocked(
    useTransactionCustomAmount,
  );
  const useTransactionPayPostQuoteMock = jest.mocked(
    useTransactionPayPostQuote,
  );
  type CustomAmountMock = ReturnType<typeof useTransactionCustomAmount> & {
    isClampCommitPending?: boolean;
    isClampCommitFailed?: boolean;
  };
  const createCustomAmountMock = (
    overrides: Partial<CustomAmountMock> = {},
  ): CustomAmountMock => ({
    amountFiat: '123.45',
    amountHuman: '0',
    amountHumanDebounced: '0',
    amountFiatDebounced: '0',
    depositPrefillStatus: DepositPrefillStatus.Disabled,
    hasInput: true,
    hasPrefetchedQuote: false,
    hasUserEditedAmountRef: { current: false },
    isInputChanged: false,
    isPrefillPending: false,
    updatePendingAmount: noop,
    updatePendingAmountPercentage: () => false,
    updateTokenAmount: jest.fn().mockResolvedValue(true),
    isClampCommitPending: false,
    isClampCommitFailed: false,
    ...overrides,
  });

  const useTransactionMetadataRequestMock = jest.mocked(
    useTransactionMetadataRequest,
  );

  const useTokenFiatRatesMock = jest.mocked(useTokenFiatRates);
  const useTransactionPayWithdrawMock = jest.mocked(useTransactionPayWithdraw);
  const useTransactionAccountOverrideMock = jest.mocked(
    useTransactionAccountOverride,
  );
  const useClearConfirmationOnBackSwipeMock = jest.mocked(
    useClearConfirmationOnBackSwipe,
  );
  const useMoneyNoFeeTokensMock = jest.mocked(useMoneyNoFeeTokens);
  const usePayWithMoneyAccountSectionMock = jest.mocked(
    usePayWithMoneyAccountSection,
  );
  const setIsConfirmationSubmittingMock = jest.fn();
  const useAccountNoFundsAlertMock = jest.mocked(useAccountNoFundsAlert);
  const useTransactionPayAccountLoadingMock = jest.mocked(
    useTransactionPayAccountLoading,
  );

  const useRouteMock = jest.mocked(useRoute);
  const useSnapAmountToMaxMock = jest.mocked(useSnapAmountToMax);
  const useSyncPerpsLighterTransactionTypeMock = jest.mocked(
    useSyncPerpsLighterTransactionType,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    useSyncPerpsLighterTransactionTypeMock.mockReturnValue(false);

    useSnapAmountToMaxMock.mockReturnValue({
      isSnapToMax: () => false,
      resolveAmountFiat: (amount: string) => amount,
    });
    mockToast.mockReset();
    mockTransactionPayControllerState.transactionData = {};

    mockUseRampsUserRegion.mockReturnValue({
      userRegion: { regionCode: 'us-ca' },
      setUserRegion: jest.fn(),
    });

    useRouteMock.mockReturnValue({
      key: 'mock-route',
      name: 'MockScreen',
      params: {},
    } as never);

    useTransactionAccountOverrideMock.mockReturnValue(undefined);
    useTransactionPayFiatPaymentMock.mockReturnValue(undefined);

    useTransactionPayWithdrawMock.mockReturnValue({
      isWithdraw: false,
      canSelectWithdrawToken: false,
    });

    useTransactionPayTokenMock.mockReturnValue({
      payToken: {
        assetId: 'eip155:1/erc20:0x123',
        balanceHuman: '0',
        balanceFiat: '0',
        balanceRaw: '0',
        balanceUsd: '0',
        decimals: 18,
        symbol: 'TST',
      },
      setPayToken: noop as never,
    });

    useTransactionCustomAmountMock.mockReturnValue(createCustomAmountMock());

    useConfirmationContextMock.mockReturnValue({
      mmPayRequestInProgressNavHandler: { current: false },
      headlessBuyError: undefined,
      isFooterVisible: true,
      isConfirmationSubmitting: false,
      isConfirmationSubmittingRef: { current: false },
      setIsConfirmationSubmitting: setIsConfirmationSubmittingMock,
      isHeadlessBuyInProgress: false,
      isTransactionDataUpdating: false,
      isTransactionValueUpdating: false,
      setHeadlessBuyError: noop,
      setIsFooterVisible: noop,
      setPendingFiatAmount: noop,
      pendingFiatAmount: undefined,
      setIsHeadlessBuyInProgress: noop,
      setIsTransactionDataUpdating: noop,
      setIsTransactionValueUpdating: noop,
      isGasFeeModalVisible: false,
      setIsGasFeeModalVisible: noop,
    } as ReturnType<typeof useConfirmationContext>);

    useAlertsMock.mockReturnValue({
      alerts: [] as Alert[],
      generalAlerts: [] as Alert[],
      fieldAlerts: [] as Alert[],
    } as AlertsContextParams);

    useTransactionCustomAmountAlertsMock.mockReturnValue({});

    useAccountTokensMock.mockReturnValue([]);
    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [{}] as AssetType[],
      hasTokens: true,
    });
    useTransactionPayRequiredTokensMock.mockReturnValue([]);
    useConfirmActionsMock.mockReturnValue({
      onConfirm: jest.fn(),
      onReject: jest.fn(),
    });
    useIsTransactionPayLoadingMock.mockReturnValue(false);
    useTransactionPayQuotesMock.mockReturnValue([]);
    useTransactionPayQuotesLastUpdatedMock.mockReturnValue(undefined);
    useTransactionPayPrimaryRequiredTokenMock.mockReturnValue({
      amountRaw: '1000',
    } as ReturnType<typeof useTransactionPayPrimaryRequiredToken>);
    useTokenFiatRatesMock.mockReturnValue([1, 1]);
    useTransactionMetadataRequestMock.mockReturnValue({
      type: TransactionType.contractInteraction,
      txParams: { from: '0x123' },
    } as never);

    useMoneyNoFeeTokensMock.mockReturnValue({ isMoneyNoFeeToken: false });
    usePayWithMoneyAccountSectionMock.mockReturnValue(null);
    useAccountNoFundsAlertMock.mockReturnValue([]);
    useTransactionPayAccountLoadingMock.mockReturnValue(false);

    setControllerTransactions([]);
  });

  describe('first-frame deferral', () => {
    let frames: FrameRequestCallback[];

    beforeEach(() => {
      frames = [];
      jest
        .spyOn(global, 'requestAnimationFrame')
        .mockImplementation((callback) => {
          frames.push(callback);
          return frames.length;
        });
      jest.spyOn(global, 'cancelAnimationFrame').mockImplementation(jest.fn());
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    function createDeferredCustomAmountInfo(
      props: CustomAmountInfoProps = {},
      transactionId = 'transaction-1',
    ) {
      return (
        <ConfirmationFirstFrameProvider enabled transactionId={transactionId}>
          {createCustomAmountInfo(props)}
        </ConfirmationFirstFrameProvider>
      );
    }

    function renderDeferred(props: CustomAmountInfoProps = {}) {
      return renderWithProvider(createDeferredCustomAmountInfo(props), {
        state: merge(
          {},
          simpleSendTransactionControllerMock,
          transactionApprovalControllerMock,
          otherControllersMock,
        ),
      });
    }

    function completeFirstFrame() {
      act(() => frames[0](16));
      act(() => frames[1](32));
    }

    it('initializes immediately without a first-frame provider', () => {
      render();

      expect(useAutomaticTransactionPayToken).toHaveBeenCalled();
      expect(useTransactionPayMetrics).toHaveBeenCalled();
      expect(useTransactionPayPostQuote).toHaveBeenCalled();
      expect(requestAnimationFrame).not.toHaveBeenCalled();
    });

    it('renders the live amount, keyboard and account selector on the first frame', () => {
      const { getByRole, getByTestId } = renderDeferred({
        supportAccountSelection: true,
      });

      expect(getByRole('button', { name: '$123.45' })).toBeOnTheScreen();
      expect(getByTestId('deposit-keyboard')).toBeOnTheScreen();
      expect(getByTestId('pay-account-selector')).toBeOnTheScreen();
      expect(useTransactionPayPostQuote).not.toHaveBeenCalled();
      expect(useTransactionCustomAmountMock).toHaveBeenCalled();
      expect(useClearConfirmationOnBackSwipeMock).toHaveBeenCalled();
    });

    it('defers automatic pay token selection and metrics until after the first frame', () => {
      renderDeferred({ disablePay: true });

      expect(useTransactionPayPostQuote).not.toHaveBeenCalled();

      act(() => frames[0](16));

      expect(useAutomaticTransactionPayToken).not.toHaveBeenCalled();
      expect(useTransactionPayMetrics).not.toHaveBeenCalled();
      expect(useTransactionPayPostQuote).not.toHaveBeenCalled();

      act(() => frames[1](32));

      expect(useAutomaticTransactionPayToken).toHaveBeenCalledWith(
        expect.objectContaining({ disable: true }),
      );
      expect(useTransactionPayMetrics).toHaveBeenCalled();
      expect(useTransactionPayPostQuote).toHaveBeenCalled();
    });

    it('does not start deferred initialization after dismissal during the frame yield', () => {
      const { unmount } = renderDeferred();
      act(() => frames[0](16));

      unmount();
      act(() => frames[1](32));

      expect(cancelAnimationFrame).toHaveBeenCalledWith(2);
      expect(useAutomaticTransactionPayToken).not.toHaveBeenCalled();
    });

    it('defers initialization again when a different transaction replaces a ready one', () => {
      const { rerender } = renderDeferred();
      completeFirstFrame();
      jest.mocked(useAutomaticTransactionPayToken).mockClear();

      rerender(createDeferredCustomAmountInfo({}, 'next-transaction'));

      expect(useAutomaticTransactionPayToken).not.toHaveBeenCalled();
    });

    it('holds deferred initialization while a Lighter transaction switch is pending', () => {
      useSyncPerpsLighterTransactionTypeMock.mockReturnValue(true);

      const { rerender } = renderDeferred();
      completeFirstFrame();

      expect(useAutomaticTransactionPayToken).not.toHaveBeenCalled();
      expect(useTransactionPayMetrics).not.toHaveBeenCalled();
      expect(useTransactionPayPostQuote).not.toHaveBeenCalled();

      useSyncPerpsLighterTransactionTypeMock.mockReturnValue(false);
      rerender(createDeferredCustomAmountInfo());

      expect(useAutomaticTransactionPayToken).toHaveBeenCalled();
      expect(useTransactionPayMetrics).toHaveBeenCalled();
      expect(useTransactionPayPostQuote).toHaveBeenCalled();
    });
  });

  it('renders amount', () => {
    const { getByTestId } = render();

    expect(
      getByTestId(TransactionPayComponentIDs.AMOUNT_VALUE),
    ).toHaveTextContent('123.45');
  });

  it('shows membership payment coverage instead of the Money balance projection', () => {
    useTransactionMetadataRequestMock.mockReturnValue({
      type: MEMBERSHIP_SUBSCRIPTION_TRANSACTION_TYPE,
      txParams: { from: '0x123' },
    } as ReturnType<typeof useTransactionMetadataRequest>);

    const { getByTestId } = render({
      transactionType: MEMBERSHIP_SUBSCRIPTION_TRANSACTION_TYPE,
    });

    expect(
      within(getByTestId(CustomAmountInfoTestIds.BOTTOM_BLOCK)).getByText(
        'We’ll add $123.45 to your Money account to cover this payment.',
      ),
    ).toBeOnTheScreen();
    expect(BalanceProjection).not.toHaveBeenCalled();
  });

  it('keeps the balance projection for regular Money deposits', () => {
    useTransactionMetadataRequestMock.mockReturnValue({
      type: TransactionType.moneyAccountDeposit,
      txParams: { from: '0x123' },
    } as ReturnType<typeof useTransactionMetadataRequest>);

    const { queryByTestId } = render({
      transactionType: TransactionType.moneyAccountDeposit,
    });

    expect(queryByTestId('membership-info-banner')).toBeNull();
    expect(BalanceProjection).toHaveBeenCalledWith(
      expect.objectContaining({ amountFiat: '123.45', projectedYears: 1 }),
      undefined,
    );
  });

  it('can prepare a fixed membership amount without displaying the keypad', async () => {
    useTransactionMetadataRequestMock.mockReturnValue({
      type: MEMBERSHIP_SUBSCRIPTION_TRANSACTION_TYPE,
      txParams: { from: '0x123' },
    } as ReturnType<typeof useTransactionMetadataRequest>);
    const updateTokenAmount = jest.fn().mockResolvedValue(true);
    useTransactionCustomAmountMock.mockReturnValue(
      createCustomAmountMock({
        amountFiat: '1',
        depositPrefillStatus: DepositPrefillStatus.Skipped,
        updateTokenAmount,
      }),
    );
    const { getByTestId, queryByTestId } = render({
      transactionType: MEMBERSHIP_SUBSCRIPTION_TRANSACTION_TYPE,
    });

    await act(async () => {
      fireEvent.press(getByTestId('membership-top-up-prepare-button'));
    });

    expect(updateTokenAmount).toHaveBeenCalledTimes(1);
    expect(queryByTestId(KeypadTestIds.DELETE_BUTTON)).toBeNull();
    expect(getByTestId('custom-amount-input').props.onPress).toBeUndefined();
  });

  it.each([
    DepositPrefillStatus.Disabled,
    DepositPrefillStatus.Skipped,
    DepositPrefillStatus.Prefilled,
  ])(
    'does not expose membership amount entry when prefill is %s',
    (depositPrefillStatus) => {
      useTransactionMetadataRequestMock.mockReturnValue({
        type: MEMBERSHIP_SUBSCRIPTION_TRANSACTION_TYPE,
        txParams: { from: '0x123' },
      } as ReturnType<typeof useTransactionMetadataRequest>);
      useRouteMock.mockReturnValue({
        key: 'membership',
        name: 'ConfirmationRequestModal',
        params: {
          amount: '1',
        },
      });
      useTransactionCustomAmountMock.mockReturnValue(
        createCustomAmountMock({
          amountFiat: '1',
          depositPrefillStatus,
        }),
      );

      const { getByTestId, queryByTestId } = render({
        transactionType: MEMBERSHIP_SUBSCRIPTION_TRANSACTION_TYPE,
      });
      fireEvent.press(getByTestId('custom-amount-input'));

      expect(getByTestId('custom-amount-input').props.onPress).toBeUndefined();
      expect(queryByTestId('custom-amount-cursor')).toBeNull();
      expect(queryByTestId(KeypadTestIds.DELETE_BUTTON)).toBeNull();
      expect(useMMPayNavigation).toHaveBeenCalledWith(
        expect.any(String),
        expect.any(Function),
        true,
      );
    },
  );

  it('renders payment token', () => {
    const { getByText } = render();
    expect(getByText('0 TST')).toBeDefined();
  });

  it('edits the keypad from the truncated amount rather than the full-precision one', () => {
    // Regression: Max stores the exact balance, so feeding the raw value to
    // the keypad left hidden decimals that had to be backspaced away one at a
    // time before the displayed amount changed.
    const updatePendingAmount = jest.fn();
    useTransactionCustomAmountMock.mockReturnValue(
      createCustomAmountMock({
        amountFiat: '50.389',
        updatePendingAmount,
      }),
    );

    const { getByTestId } = render();

    expect(
      getByTestId(TransactionPayComponentIDs.AMOUNT_VALUE),
    ).toHaveTextContent('50.38');

    fireEvent.press(getByTestId(KeypadTestIds.DELETE_BUTTON));

    expect(updatePendingAmount).toHaveBeenCalledWith('50.3');
  });

  it('sets up back swipe rejection', () => {
    render();

    expect(useClearConfirmationOnBackSwipeMock).toHaveBeenCalledTimes(1);
  });

  it('does not render payment token if disablePay', () => {
    const { queryByText } = render({ disablePay: true });
    expect(queryByText('TST')).toBeNull();
  });

  it('settles a disablePay withdraw to an enabled review with no quote and no resolved amount', async () => {
    // Regression (device deadlock): a direct withdraw (disablePay) has no pay
    // token, never fetches a quote, and its required-token amount can fail to
    // resolve, so the stage settled on neither quote nor amount and stuck in
    // Loading with Confirm disabled ("confirm-button still not enabled").
    const deferred = createDeferredPromise();
    const updateTokenAmount = jest.fn(() => deferred.promise);
    useTransactionMetadataRequestMock.mockReturnValue({
      id: 'withdraw-tx-id',
      type: TransactionType.predictWithdraw,
      txParams: { from: '0x123' },
    } as never);
    setControllerTransactions([{ id: 'withdraw-tx-id' }]);
    useTransactionCustomAmountMock.mockReturnValue(
      createCustomAmountMock({ updateTokenAmount }),
    );
    // No quotes for a direct transfer, and the required-token amount never
    // resolves (missing fiat rate on device), so hasAmount stays false. The
    // Loading override must still settle purely because disablePay is set.
    useTransactionPayQuotesMock.mockReturnValue([]);
    useTransactionPayQuotesLastUpdatedMock.mockReturnValue(undefined);
    useTransactionPayPrimaryRequiredTokenMock.mockReturnValue(
      undefined as unknown as ReturnType<
        typeof useTransactionPayPrimaryRequiredToken
      >,
    );

    const view = render({
      disablePay: true,
      transactionType: TransactionType.predictWithdraw,
    });

    // Commit the amount. No quote and no resolved required-token amount ever
    // arrive afterwards — the stage must still settle out of Loading.
    await act(async () => {
      fireEvent.press(view.getByTestId('deposit-keyboard-done-button'));
      deferred.resolve();
      await deferred.promise;
    });

    expect(view.getByTestId('total-row')).toBeOnTheScreen();
    expect(view.queryByTestId('total-row-skeleton')).not.toBeOnTheScreen();
    expect(
      view.getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
    ).not.toBeDisabled();
  });

  it('renders the alert under the amount when a blocking error is present', () => {
    useTransactionCustomAmountAlertsMock.mockReturnValue({
      alertMessage: 'Test Help Text',
    });

    const { getByTestId, getByText } = render();

    expect(getByTestId('alert-message-banner')).toBeOnTheScreen();
    expect(getByText('Test Help Text')).toBeDefined();
  });

  async function openEnabledReview(
    view: ReturnType<typeof render>,
  ): Promise<void> {
    await act(async () => {
      fireEvent.press(view.getByTestId('deposit-keyboard-done-button'));
    });

    useTransactionPayQuotesMock.mockReturnValue([{}] as never);
    useTransactionPayQuotesLastUpdatedMock.mockReturnValue(1);
    view.rerender(createCustomAmountInfo());
  }

  it('blocks Continue when clamp commit is pending', async () => {
    useTransactionCustomAmountMock.mockReturnValue(
      createCustomAmountMock({ amountFiat: '900' }),
    );

    const view = render();
    await openEnabledReview(view);

    expect(
      view.getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
    ).not.toBeDisabled();

    useTransactionCustomAmountMock.mockReturnValue(
      createCustomAmountMock({
        amountFiat: '900',
        isClampCommitPending: true,
      }),
    );
    useTransactionCustomAmountAlertsMock.mockReturnValue({
      alertMessage: 'Updating transaction amount',
    });
    useAlertsMock.mockReturnValue({
      alerts: [],
      fieldAlerts: [],
      generalAlerts: [],
      hasBlockingAlerts: true,
    } as unknown as AlertsContextParams);
    view.rerender(createCustomAmountInfo());

    expect(
      view.getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
    ).toBeDisabled();
  });

  it('blocks Continue when clamp commit has failed', async () => {
    useTransactionCustomAmountMock.mockReturnValue(
      createCustomAmountMock({ amountFiat: '900' }),
    );

    const view = render();
    await openEnabledReview(view);

    useTransactionCustomAmountMock.mockReturnValue(
      createCustomAmountMock({
        amountFiat: '900',
        isClampCommitFailed: true,
      }),
    );
    useTransactionCustomAmountAlertsMock.mockReturnValue({
      alertMessage: 'Failed to update transaction amount',
    });
    useAlertsMock.mockReturnValue({
      alerts: [],
      fieldAlerts: [],
      generalAlerts: [],
      hasBlockingAlerts: true,
    } as unknown as AlertsContextParams);
    view.rerender(createCustomAmountInfo());

    expect(
      view.getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
    ).toBeDisabled();
  });

  it('renders keyboard instead of the loading review while an empty perps deposit is loading', () => {
    useTransactionCustomAmountMock.mockReturnValue(
      createCustomAmountMock({
        amountFiat: '0',
        hasInput: false,
      }),
    );
    useIsTransactionPayLoadingMock.mockReturnValue(true);

    const { getByTestId, queryByTestId } = render({
      transactionType: TransactionType.perpsDeposit,
    });

    expect(getByTestId('deposit-keyboard')).toBeOnTheScreen();
    expect(queryByTestId('bridge-fee-row-skeleton')).not.toBeOnTheScreen();
    expect(queryByTestId('bridge-time-row-skeleton')).not.toBeOnTheScreen();
    expect(queryByTestId('total-row-skeleton')).not.toBeOnTheScreen();
  });

  describe('bottomBlock', () => {
    const originalPlatformOS = Platform.OS;

    afterEach(() => {
      Object.defineProperty(Platform, 'OS', {
        value: originalPlatformOS,
        writable: true,
      });
    });

    it.each(['android', 'ios'])(
      'applies 16dp paddingBottom to the bottom block on %s',
      (platformOS) => {
        Object.defineProperty(Platform, 'OS', {
          value: platformOS,
          writable: true,
        });

        const { getByTestId } = render();

        expect(getByTestId(CustomAmountInfoTestIds.BOTTOM_BLOCK)).toHaveStyle({
          paddingBottom: 16,
        });
      },
    );
  });

  it('renders footerText when passed in', () => {
    const hint = 'Test footer text';
    const { getByText } = render({ footerText: hint });

    expect(getByText(hint)).toBeOnTheScreen();
  });

  it('does not render footerText when not passed in', () => {
    const hint = 'Test footer text';
    const { queryByText } = render();

    expect(queryByText(hint)).toBeNull();
  });

  it('renders buy button if no available tokens', () => {
    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [],
      hasTokens: false,
    });

    const { getByText } = render();

    expect(
      getByText(strings('confirm.custom_amount.buy_button')),
    ).toBeDefined();
  });

  it('does not render buy button when money account is available', () => {
    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [],
      hasTokens: false,
    });

    usePayWithMoneyAccountSectionMock.mockReturnValue({
      id: 'money-account',
      title: '',
      testID: 'pay-with-section-money-account',
      rows: [],
    });

    const { queryByText } = render();

    expect(queryByText(strings('confirm.custom_amount.buy_button'))).toBeNull();
  });

  it.each([TransactionType.predictWithdraw, TransactionType.perpsWithdraw])(
    'renders the withdraw confirm label for %s transactions',
    async (transactionType) => {
      useTransactionMetadataRequestMock.mockReturnValue({
        type: transactionType,
        txParams: { from: '0x123' },
      } as never);

      const { getByText, findByText } = render({ transactionType });

      await act(async () => {
        fireEvent.press(getByText(strings('confirm.edit_amount_done')));
      });

      expect(
        await findByText(
          strings('confirm.deposit_edit_amount_predict_withdraw'),
        ),
      ).toBeOnTheScreen();
    },
  );

  it.each([TransactionType.perpsDeposit, TransactionType.predictDeposit])(
    'renders "Move" confirm label for %s from Money Account',
    async (transactionType) => {
      useRouteMock.mockReturnValue({
        key: 'mock-route',
        name: 'MockScreen',
        params: { payWithOption: 'money_account' },
      } as never);

      useTransactionMetadataRequestMock.mockReturnValue({
        type: transactionType,
        txParams: { from: '0x123' },
      } as never);

      const { getByText, findByText } = render({ transactionType });

      await act(async () => {
        fireEvent.press(getByText(strings('confirm.edit_amount_done')));
      });

      expect(
        await findByText(
          strings('confirm.deposit_edit_amount_money_account_move'),
        ),
      ).toBeOnTheScreen();
    },
  );

  it('hides PayTokenAmount when hidePayTokenAmount is true', () => {
    const { queryByText } = render({ hidePayTokenAmount: true });

    expect(queryByText('0 TST')).toBeNull();
    expect(
      queryByText(new RegExp(strings('confirm.label.pay_with'))),
    ).toBeOnTheScreen();
  });

  describe('Money Account quote preparation', () => {
    const transactionId = 'money-account-deposit-transaction';

    function setControllerTransactionData({
      isLoading,
      quotesLastUpdated,
    }: {
      isLoading: boolean;
      quotesLastUpdated?: number;
    }) {
      mockTransactionPayControllerState.transactionData[transactionId] = {
        isLoading,
        quotesLastUpdated,
      };
    }

    function arrangePendingPreparation() {
      const deferred = createDeferredPromise();
      const updateTokenAmount = jest.fn(() => deferred.promise);
      useTransactionMetadataRequestMock.mockReturnValue({
        id: transactionId,
        type: TransactionType.moneyAccountDeposit,
        txParams: { from: '0x123' },
      } as never);
      setControllerTransactions([{ id: transactionId }]);
      useTransactionCustomAmountMock.mockReturnValue(
        createCustomAmountMock({ updateTokenAmount }),
      );

      return { deferred, updateTokenAmount };
    }

    it('replaces the keypad with preparation feedback before the amount update resolves', () => {
      arrangePendingPreparation();
      const { getByTestId, getByText, queryByTestId, queryByText } = render({
        supportAccountSelection: true,
        transactionType: TransactionType.moneyAccountDeposit,
      });

      fireEvent.press(getByTestId('deposit-keyboard-done-button'));

      expect(queryByTestId('deposit-keyboard')).not.toBeOnTheScreen();
      expect(getByTestId('pay-account-selector')).toBeOnTheScreen();
      expect(getByTestId('pay-with')).toBeOnTheScreen();
      expect(
        getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
      ).toBeDisabled();
      expect(
        getByText(
          strings('confirm.deposit_edit_amount_convert_token', {
            symbol: 'TST',
          }),
        ),
      ).toBeOnTheScreen();
      expect(
        queryByText(strings('confirm.preparing_order')),
      ).not.toBeOnTheScreen();
      expect(getByTestId('bridge-fee-row-skeleton')).toBeOnTheScreen();
      expect(getByTestId('bridge-time-row-skeleton')).toBeOnTheScreen();
      expect(getByTestId('total-row-skeleton')).toBeOnTheScreen();
    });

    it('blocks review rows and duplicate submission during preparation', () => {
      const { updateTokenAmount } = arrangePendingPreparation();
      const { getByTestId } = render({
        supportAccountSelection: true,
        transactionType: TransactionType.moneyAccountDeposit,
      });
      const doneButton = getByTestId('deposit-keyboard-done-button');

      act(() => {
        fireEvent.press(doneButton);
        fireEvent.press(doneButton);
      });

      // Both presses occur before React rerenders, so the synchronous guard
      // must prevent the second amount update.
      expect(updateTokenAmount).toHaveBeenCalledTimes(1);
      expect(
        getByTestId(CustomAmountInfoTestIds.REVIEW_ROWS).props.pointerEvents,
      ).toBe('none');
      // The amount stays pressable so preparation can never strand the user.
      expect(getByTestId('custom-amount-input')).toHaveProp(
        'accessibilityRole',
        'button',
      );
    });

    it('keeps the amount visually enabled during preparation', () => {
      arrangePendingPreparation();
      const { getByTestId } = render({
        transactionType: TransactionType.moneyAccountDeposit,
      });

      fireEvent.press(getByTestId('deposit-keyboard-done-button'));

      expect(
        within(getByTestId(TransactionPayComponentIDs.AMOUNT_VALUE)).getByText(
          '1',
        ),
      ).toHaveStyle({
        color: mockTheme.colors.text.default,
      });
      expect(getByTestId('custom-amount-symbol')).toHaveStyle({
        color: mockTheme.colors.text.default,
      });
    });

    it('unblocks account and payment rows while waiting for quotes', async () => {
      const { deferred } = arrangePendingPreparation();
      const view = render({
        transactionType: TransactionType.moneyAccountDeposit,
      });
      fireEvent.press(view.getByTestId('deposit-keyboard-done-button'));

      setControllerTransactionData({ isLoading: true });
      useIsTransactionPayLoadingMock.mockReturnValue(true);
      await act(async () => {
        deferred.resolve();
        await deferred.promise;
      });
      view.rerender(
        createCustomAmountInfo({
          transactionType: TransactionType.moneyAccountDeposit,
        }),
      );

      expect(view.getByTestId('bridge-fee-row-skeleton')).toBeOnTheScreen();
      expect(view.queryByTestId('bridge-fee-row')).not.toBeOnTheScreen();
      expect(
        view.getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
      ).toBeDisabled();
      expect(
        view.getByText(
          strings('confirm.deposit_edit_amount_convert_token', {
            symbol: 'TST',
          }),
        ),
      ).toBeOnTheScreen();
      expect(
        view.queryByText(strings('confirm.preparing_order')),
      ).not.toBeOnTheScreen();
      expect(
        view.getByTestId(CustomAmountInfoTestIds.REVIEW_ROWS).props
          .pointerEvents,
      ).toBe('auto');
      expect(view.getByTestId('custom-amount-input')).toHaveProp(
        'accessibilityRole',
        'button',
      );
    });

    it('keeps the loading review until Redux observes controller loading', async () => {
      const { deferred } = arrangePendingPreparation();
      const view = render({
        transactionType: TransactionType.moneyAccountDeposit,
      });
      fireEvent.press(view.getByTestId('deposit-keyboard-done-button'));
      setControllerTransactionData({ isLoading: true });

      await act(async () => {
        deferred.resolve();
        await deferred.promise;
      });

      expect(view.getByTestId('bridge-fee-row-skeleton')).toBeOnTheScreen();
      expect(
        view.getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
      ).toBeDisabled();

      useIsTransactionPayLoadingMock.mockReturnValue(true);
      view.rerender(
        createCustomAmountInfo({
          transactionType: TransactionType.moneyAccountDeposit,
        }),
      );

      expect(view.getByTestId('bridge-fee-row-skeleton')).toBeOnTheScreen();

      // A fresh, non-empty quote settles the override into the populated review.
      useIsTransactionPayLoadingMock.mockReturnValue(false);
      useTransactionPayQuotesMock.mockReturnValue([{}] as never);
      useTransactionPayQuotesLastUpdatedMock.mockReturnValue(1);
      view.rerender(
        createCustomAmountInfo({
          transactionType: TransactionType.moneyAccountDeposit,
        }),
      );

      expect(view.getByTestId('bridge-fee-row')).toBeOnTheScreen();
      expect(
        view.getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
      ).not.toBeDisabled();
    });

    it('ignores a stale Redux quote timestamp during controller loading handoff', async () => {
      useTransactionPayQuotesLastUpdatedMock.mockReturnValue(100);
      const { deferred } = arrangePendingPreparation();
      const view = render({
        transactionType: TransactionType.moneyAccountDeposit,
      });
      fireEvent.press(view.getByTestId('deposit-keyboard-done-button'));
      setControllerTransactionData({ isLoading: true });

      await act(async () => {
        deferred.resolve();
        await deferred.promise;
      });

      expect(view.getByTestId('bridge-fee-row-skeleton')).toBeOnTheScreen();
      expect(
        view.getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
      ).toBeDisabled();

      // A fresh, non-empty quote newer than the baseline settles the loading
      // override. The timestamp bump alone is not enough — an empty pre-fetch
      // bump must not settle, so quotes must be present.
      useTransactionPayQuotesMock.mockReturnValue([{}] as never);
      useTransactionPayQuotesLastUpdatedMock.mockReturnValue(101);
      view.rerender(
        createCustomAmountInfo({
          transactionType: TransactionType.moneyAccountDeposit,
        }),
      );

      expect(view.getByTestId('bridge-fee-row')).toBeOnTheScreen();
      expect(
        view.getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
      ).not.toBeDisabled();
    });

    it('keeps the loading review until Redux observes a fast completed quote', async () => {
      const { deferred } = arrangePendingPreparation();
      const view = render({
        transactionType: TransactionType.moneyAccountDeposit,
      });
      fireEvent.press(view.getByTestId('deposit-keyboard-done-button'));
      setControllerTransactionData({
        isLoading: false,
        quotesLastUpdated: 123,
      });

      await act(async () => {
        deferred.resolve();
        await deferred.promise;
      });

      expect(view.getByTestId('bridge-fee-row-skeleton')).toBeOnTheScreen();

      useTransactionPayQuotesMock.mockReturnValue([{}] as never);
      useTransactionPayQuotesLastUpdatedMock.mockReturnValue(123);
      view.rerender(
        createCustomAmountInfo({
          transactionType: TransactionType.moneyAccountDeposit,
        }),
      );

      expect(view.getByTestId('bridge-fee-row')).toBeOnTheScreen();
      expect(
        view.getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
      ).not.toBeDisabled();
    });

    it('ignores stale quote updates while the amount is still committing', async () => {
      useTransactionPayQuotesLastUpdatedMock.mockReturnValue(1);
      const { deferred } = arrangePendingPreparation();
      const view = render({
        transactionType: TransactionType.moneyAccountDeposit,
      });
      fireEvent.press(view.getByTestId('deposit-keyboard-done-button'));

      useTransactionPayQuotesLastUpdatedMock.mockReturnValue(2);
      view.rerender(
        createCustomAmountInfo({
          transactionType: TransactionType.moneyAccountDeposit,
        }),
      );

      expect(view.getByTestId('bridge-fee-row-skeleton')).toBeOnTheScreen();

      setControllerTransactionData({
        isLoading: true,
        quotesLastUpdated: 2,
      });
      await act(async () => {
        deferred.resolve();
        await deferred.promise;
      });

      expect(view.getByTestId('bridge-fee-row-skeleton')).toBeOnTheScreen();

      useTransactionPayQuotesMock.mockReturnValue([{}] as never);
      useTransactionPayQuotesLastUpdatedMock.mockReturnValue(3);
      view.rerender(
        createCustomAmountInfo({
          transactionType: TransactionType.moneyAccountDeposit,
        }),
      );

      expect(view.getByTestId('bridge-fee-row')).toBeOnTheScreen();
    });

    it('unblocks review rows when quote loading starts before the amount update settles', async () => {
      const { deferred } = arrangePendingPreparation();
      const view = render({
        transactionType: TransactionType.moneyAccountDeposit,
      });
      fireEvent.press(view.getByTestId('deposit-keyboard-done-button'));

      useIsTransactionPayLoadingMock.mockReturnValue(true);
      view.rerender(
        createCustomAmountInfo({
          transactionType: TransactionType.moneyAccountDeposit,
        }),
      );

      expect(view.getByTestId('bridge-fee-row-skeleton')).toBeOnTheScreen();
      expect(
        view.getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
      ).toBeDisabled();
      expect(
        view.getByTestId(CustomAmountInfoTestIds.REVIEW_ROWS).props
          .pointerEvents,
      ).toBe('auto');

      await act(async () => {
        deferred.resolve();
        await deferred.promise;
      });
    });

    it('shows the populated post-keypad state after quote loading settles', async () => {
      const { deferred } = arrangePendingPreparation();
      const view = render({
        transactionType: TransactionType.moneyAccountDeposit,
      });
      fireEvent.press(view.getByTestId('deposit-keyboard-done-button'));
      setControllerTransactionData({ isLoading: true });
      await act(async () => {
        deferred.resolve();
        await deferred.promise;
      });
      useIsTransactionPayLoadingMock.mockReturnValue(true);
      view.rerender(
        createCustomAmountInfo({
          transactionType: TransactionType.moneyAccountDeposit,
        }),
      );

      // A fresh, non-empty quote settles the override into the populated review.
      useIsTransactionPayLoadingMock.mockReturnValue(false);
      useTransactionPayQuotesMock.mockReturnValue([{}] as never);
      useTransactionPayQuotesLastUpdatedMock.mockReturnValue(1);
      view.rerender(
        createCustomAmountInfo({
          transactionType: TransactionType.moneyAccountDeposit,
        }),
      );

      expect(view.getByTestId('bridge-fee-row')).toBeOnTheScreen();
      expect(
        view.getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
      ).not.toBeDisabled();
      expect(view.queryByTestId('deposit-keyboard')).not.toBeOnTheScreen();
    });

    it('restores amount entry and the existing toast after preparation fails', async () => {
      const { deferred } = arrangePendingPreparation();
      const view = render({
        transactionType: TransactionType.moneyAccountDeposit,
      });
      fireEvent.press(view.getByTestId('deposit-keyboard-done-button'));

      await act(async () => {
        deferred.reject(new Error('update failed'));
        await Promise.resolve();
      });

      expect(view.getByTestId('deposit-keyboard')).toBeOnTheScreen();
      expect(view.getByTestId('custom-amount-input')).toHaveProp(
        'accessibilityRole',
        'button',
      );
      expect(mockToast).toHaveBeenCalledTimes(1);
    });

    it('unblocks non-Money review rows once quote loading starts', async () => {
      const deferred = createDeferredPromise();
      const nonMoneyTransactionId = 'non-money-transaction';
      useTransactionMetadataRequestMock.mockReturnValue({
        id: nonMoneyTransactionId,
        type: TransactionType.contractInteraction,
        txParams: { from: '0x123' },
      } as never);
      useTransactionCustomAmountMock.mockReturnValue(
        createCustomAmountMock({
          updateTokenAmount: jest.fn(() => deferred.promise),
        }),
      );
      const view = render();

      fireEvent.press(view.getByTestId('deposit-keyboard-done-button'));

      expect(view.queryByTestId('deposit-keyboard')).not.toBeOnTheScreen();
      expect(view.getByTestId('custom-amount-input')).toHaveProp(
        'accessibilityRole',
        'button',
      );
      expect(view.getByTestId('bridge-fee-row-skeleton')).toBeOnTheScreen();

      mockTransactionPayControllerState.transactionData[nonMoneyTransactionId] =
        { isLoading: true };
      await act(async () => {
        deferred.resolve();
        await deferred.promise;
      });

      expect(view.getByTestId('bridge-fee-row-skeleton')).toBeOnTheScreen();
      expect(
        view.getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
      ).toBeDisabled();

      useIsTransactionPayLoadingMock.mockReturnValue(true);
      view.rerender(createCustomAmountInfo());
      expect(
        view.getByTestId(CustomAmountInfoTestIds.REVIEW_ROWS).props
          .pointerEvents,
      ).toBe('auto');

      // A fresh, non-empty quote settles the override into the populated review.
      useIsTransactionPayLoadingMock.mockReturnValue(false);
      useTransactionPayQuotesMock.mockReturnValue([{}] as never);
      useTransactionPayQuotesLastUpdatedMock.mockReturnValue(1);
      view.rerender(createCustomAmountInfo());

      expect(view.getByTestId('bridge-fee-row')).toBeOnTheScreen();
    });
  });

  it('calls onAmountSubmit when Done button is pressed', async () => {
    const mockOnAmountSubmit = jest.fn();

    const { getByText } = render({ onAmountSubmit: mockOnAmountSubmit });

    await act(async () => {
      fireEvent.press(getByText(strings('confirm.edit_amount_done')));
    });

    expect(mockOnAmountSubmit).toHaveBeenCalledTimes(1);
  });

  it('calls updateTokenAmount when Done is pressed', async () => {
    const updateTokenAmountMock = jest.fn();
    useTransactionCustomAmountMock.mockReturnValue(
      createCustomAmountMock({ updateTokenAmount: updateTokenAmountMock }),
    );

    const { getByText } = render();

    await act(async () => {
      fireEvent.press(getByText(strings('confirm.edit_amount_done')));
    });

    expect(updateTokenAmountMock).toHaveBeenCalledTimes(1);
  });

  it('marks the confirmation as submitting when the confirm button is pressed', async () => {
    const onConfirmMock = jest.fn();
    useConfirmActionsMock.mockReturnValue({
      onConfirm: onConfirmMock,
      onReject: jest.fn(),
    });

    const view = render();

    await act(async () => {
      fireEvent.press(view.getByText(strings('confirm.edit_amount_done')));
    });

    useIsTransactionPayLoadingMock.mockReturnValue(true);
    view.rerender(createCustomAmountInfo());
    // A fresh, non-empty quote settles the override into the populated review.
    useIsTransactionPayLoadingMock.mockReturnValue(false);
    useTransactionPayQuotesMock.mockReturnValue([{}] as never);
    useTransactionPayQuotesLastUpdatedMock.mockReturnValue(1);
    view.rerender(createCustomAmountInfo());

    await act(async () => {
      fireEvent.press(
        view.getByText(strings('confirm.deposit_edit_amount_done')),
      );
    });

    expect(setIsConfirmationSubmittingMock).toHaveBeenCalledWith(true);
    expect(onConfirmMock).toHaveBeenCalledTimes(1);
    expect(confirmPredictDepositSubmit).not.toHaveBeenCalled();
  });

  it('keeps Add funds enabled during a same-amount Predict Legacy recommit', async () => {
    const pendingCommit = createDeferredPromise();
    const updateTokenAmount = jest
      .fn()
      .mockResolvedValueOnce(true)
      .mockReturnValueOnce(pendingCommit.promise);
    useTransactionMetadataRequestMock.mockReturnValue({
      type: TransactionType.predictDeposit,
      txParams: { from: '0x123' },
    } as never);
    useTransactionCustomAmountMock.mockReturnValue(
      createCustomAmountMock({ amountFiat: '10', updateTokenAmount }),
    );
    const view = render();
    const confirmButton = () =>
      view.getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON);

    await act(async () => {
      fireEvent.press(view.getByTestId('deposit-keyboard-done-button'));
    });
    useTransactionPayQuotesMock.mockReturnValue([{}] as never);
    useTransactionPayQuotesLastUpdatedMock.mockReturnValue(1);
    view.rerender(createCustomAmountInfo());
    expect(confirmButton()).toBeEnabled();

    fireEvent.press(view.getByTestId('custom-amount-input'));
    fireEvent.press(view.getByTestId('deposit-keyboard-done-button'));

    expect(updateTokenAmount).toHaveBeenCalledTimes(2);
    expect(confirmButton()).toBeEnabled();

    await act(async () => {
      pendingCommit.resolve();
    });
  });

  it.each([
    [TransactionType.moneyAccountDeposit, '10.'],
    [TransactionType.predictDeposit, '10'],
  ])(
    'returns %s to its totals on a recommit of 10. after 10, with no new quote',
    async (type, recommittedAmountHuman) => {
      useTransactionMetadataRequestMock.mockReturnValue({
        id: TRANSACTION_ID_MOCK,
        type,
        txParams: { from: '0x123' },
      } as never);
      setControllerTransactions([{ id: TRANSACTION_ID_MOCK }]);
      const updateTokenAmount = jest.fn().mockResolvedValue(true);
      useTransactionCustomAmountMock.mockReturnValue(
        createCustomAmountMock({
          amountFiat: '10',
          amountHuman: '10',
          updateTokenAmount,
        }),
      );
      const view = render({ transactionType: type });
      const confirmButton = () =>
        view.getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON);

      await act(async () => {
        fireEvent.press(view.getByTestId('deposit-keyboard-done-button'));
      });
      useTransactionPayQuotesMock.mockReturnValue([{}] as never);
      useTransactionPayQuotesLastUpdatedMock.mockReturnValue(1);
      view.rerender(createCustomAmountInfo());
      expect(confirmButton()).toBeEnabled();

      fireEvent.press(view.getByTestId('custom-amount-input'));
      useTransactionCustomAmountMock.mockReturnValue(
        createCustomAmountMock({
          amountFiat: '10.',
          amountHuman: recommittedAmountHuman,
          updateTokenAmount,
        }),
      );
      view.rerender(createCustomAmountInfo());
      await act(async () => {
        fireEvent.press(view.getByTestId('deposit-keyboard-done-button'));
      });

      expect(updateTokenAmount).toHaveBeenCalledTimes(2);
      expect(useTransactionPayQuotesLastUpdatedMock()).toBe(1);
      expect(view.queryByTestId('deposit-keyboard')).toBeNull();
      expect(confirmButton()).toBeEnabled();

      await act(async () => {
        fireEvent.press(confirmButton());
      });

      expect(confirmPredictDepositSubmit).not.toHaveBeenCalled();
    },
  );

  it('shows toast, keeps keyboard open, and skips onAmountSubmit when updateTokenAmount rejects on Done', async () => {
    const error = new Error('update failed');
    const updateTokenAmountMock = jest.fn().mockRejectedValue(error);
    const mockOnAmountSubmit = jest.fn();
    useTransactionMetadataRequestMock.mockReturnValue({
      id: TRANSACTION_ID_MOCK,
      type: TransactionType.contractInteraction,
      txParams: { from: '0x123' },
    } as never);
    setControllerTransactions([{ id: TRANSACTION_ID_MOCK }]);
    useTransactionCustomAmountMock.mockReturnValue(
      createCustomAmountMock({ updateTokenAmount: updateTokenAmountMock }),
    );

    const { getByText, queryByText, getByTestId } = render({
      onAmountSubmit: mockOnAmountSubmit,
    });

    await act(async () => {
      fireEvent.press(getByText(strings('confirm.edit_amount_done')));
    });

    expect(updateTokenAmountMock).toHaveBeenCalledTimes(1);
    // onAmountSubmit must NOT be called — keep keyboard visible for retry
    expect(mockOnAmountSubmit).not.toHaveBeenCalled();
    // Toast must be shown with the transaction-update title
    expect(mockToast).toHaveBeenCalledTimes(1);
    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: expect.any(String),
        description: 'MetaMask Pay: Amount Update: update failed',
      }),
    );
    // Keyboard stays open: Done button and amount editing remain available.
    expect(queryByText(strings('confirm.edit_amount_done'))).toBeOnTheScreen();
    expect(getByTestId('custom-amount-input')).toHaveProp(
      'accessibilityRole',
      'button',
    );
  });

  it('does not show toast when the transaction was removed before updateTokenAmount rejects', async () => {
    const error = new Error(
      `Cannot update transaction as ID not found - ${TRANSACTION_ID_MOCK}`,
    );
    const updateTokenAmountMock = jest.fn().mockRejectedValue(error);
    const mockOnAmountSubmit = jest.fn();
    useTransactionMetadataRequestMock.mockReturnValue({
      id: TRANSACTION_ID_MOCK,
      type: TransactionType.contractInteraction,
      txParams: { from: '0x123' },
    } as never);
    // Confirmation dismissed by back navigation: the transaction is gone.
    setControllerTransactions([]);
    useTransactionCustomAmountMock.mockReturnValue(
      createCustomAmountMock({ updateTokenAmount: updateTokenAmountMock }),
    );

    const { getByText } = render({
      onAmountSubmit: mockOnAmountSubmit,
    });

    await act(async () => {
      fireEvent.press(getByText(strings('confirm.edit_amount_done')));
    });

    expect(updateTokenAmountMock).toHaveBeenCalledTimes(1);
    expect(mockToast).not.toHaveBeenCalled();
    expect(mockOnAmountSubmit).not.toHaveBeenCalled();
  });

  it('does not show toast when only unrelated transactions remain after the tracked one is removed', async () => {
    const error = new Error('update failed');
    const updateTokenAmountMock = jest.fn().mockRejectedValue(error);
    const mockOnAmountSubmit = jest.fn();
    useTransactionMetadataRequestMock.mockReturnValue({
      id: TRANSACTION_ID_MOCK,
      type: TransactionType.contractInteraction,
      txParams: { from: '0x123' },
    } as never);
    // Tracked transaction is gone; an unrelated one still lingers in state.
    setControllerTransactions([{ id: 'unrelated-tx-id' }]);
    useTransactionCustomAmountMock.mockReturnValue(
      createCustomAmountMock({ updateTokenAmount: updateTokenAmountMock }),
    );

    const { getByText } = render({
      onAmountSubmit: mockOnAmountSubmit,
    });

    await act(async () => {
      fireEvent.press(getByText(strings('confirm.edit_amount_done')));
    });

    expect(updateTokenAmountMock).toHaveBeenCalledTimes(1);
    expect(mockToast).not.toHaveBeenCalled();
    expect(mockOnAmountSubmit).not.toHaveBeenCalled();
  });

  it('renders PayAccountSelector when supportAccountSelection is true', () => {
    const { getByTestId } = render({ supportAccountSelection: true });

    expect(getByTestId('pay-account-selector')).toBeOnTheScreen();
  });

  it('does not render PayAccountSelector when supportAccountSelection is false', () => {
    const { queryByTestId } = render({ supportAccountSelection: false });

    expect(queryByTestId('pay-account-selector')).toBeNull();
  });

  it('renders no funds alert message for moneyAccountDeposit when alert is present', () => {
    useTransactionMetadataRequestMock.mockReturnValue({
      type: TransactionType.moneyAccountDeposit,
      txParams: { from: '0x123' },
    } as never);

    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [],
      hasTokens: false,
    });

    useTransactionCustomAmountAlertsMock.mockReturnValue({
      alertMessage: strings('alert_system.account_no_funds.message'),
    });

    const { getAllByText } = render({
      transactionType: TransactionType.moneyAccountDeposit,
    });

    // The help text renders under the amount for the blocking error.
    expect(
      getAllByText(strings('alert_system.account_no_funds.message'))[0],
    ).toBeOnTheScreen();
  });

  it('does not render no funds alert for moneyAccountDeposit when tokens available', () => {
    useTransactionMetadataRequestMock.mockReturnValue({
      type: TransactionType.moneyAccountDeposit,
      txParams: { from: '0x123' },
    } as never);

    const { queryByText } = render({
      transactionType: TransactionType.moneyAccountDeposit,
    });

    expect(
      queryByText(strings('alert_system.account_no_funds.message')),
    ).toBeNull();
  });

  it('does not render PayAccountSelector when supportAccountSelection is true but selectedFiatPaymentMethodId exists', () => {
    useTransactionPayFiatPaymentMock.mockReturnValue({
      selectedPaymentMethodId: 'fiat-method-1',
    } as never);

    const { queryByTestId } = render({ supportAccountSelection: true });

    expect(queryByTestId('pay-account-selector')).toBeNull();
  });

  it('renders PayAccountSelector for moneyAccountDeposit when supportAccountSelection is true', async () => {
    useTransactionMetadataRequestMock.mockReturnValue({
      type: TransactionType.moneyAccountDeposit,
      txParams: { from: '0x123' },
    } as never);

    const { getByTestId, getByText } = render({
      supportAccountSelection: true,
      transactionType: TransactionType.moneyAccountDeposit,
    });

    await act(async () => {
      fireEvent.press(getByText(strings('confirm.edit_amount_done')));
    });

    expect(getByTestId('pay-account-selector')).toBeOnTheScreen();
  });

  describe('hasMax percentage button', () => {
    beforeEach(() => {
      // Percentage buttons only render when hasInput is false.
      useTransactionCustomAmountMock.mockReturnValue(
        createCustomAmountMock({ amountFiat: '0', hasInput: false }),
      );
    });

    it('renders Max when hasMax=true and pay token is non-native', () => {
      const { getByText, queryByText } = render({ hasMax: true });

      expect(getByText('Max')).toBeOnTheScreen();
      expect(queryByText('90%')).not.toBeOnTheScreen();
    });

    it('falls back to 90% when pay token is native and the flow is not a withdraw (safeguard against sending entire native balance with no gas reserve)', () => {
      useTransactionPayTokenMock.mockReturnValue({
        payToken: {
          assetId: 'eip155:1/erc20:0x123',
          balanceHuman: '0',
          balanceFiat: '0',
          balanceRaw: '0',
          balanceUsd: '0',
          decimals: 18,
          symbol: 'TST',
        },
        setPayToken: noop as never,
        isNative: true,
      });

      const { getByText, queryByText } = render({ hasMax: true });

      expect(getByText('90%')).toBeOnTheScreen();
      expect(queryByText('Max')).not.toBeOnTheScreen();
    });

    it.each([
      TransactionType.perpsWithdraw,
      TransactionType.predictWithdraw,
      TransactionType.moneyAccountWithdraw,
    ])(
      'renders Max for %s even with a native destination token (pay token is destination in post-quote mode, native-gas-reserve safeguard does not apply)',
      (transactionType) => {
        useTransactionMetadataRequestMock.mockReturnValue({
          type: transactionType,
          txParams: { from: '0x123' },
        } as never);
        useTransactionPayTokenMock.mockReturnValue({
          payToken: {
            assetId: 'eip155:1/erc20:0x123',
            balanceHuman: '0',
            balanceFiat: '0',
            balanceRaw: '0',
            balanceUsd: '0',
            decimals: 18,
            symbol: 'TST',
          },
          setPayToken: noop as never,
          isNative: true,
        });

        const { getByText, queryByText } = render({
          hasMax: true,
          transactionType,
        });

        expect(getByText('Max')).toBeOnTheScreen();
        expect(queryByText('90%')).not.toBeOnTheScreen();
      },
    );

    it('renders 90% when hasMax is not provided', () => {
      const { getByText, queryByText } = render();

      expect(getByText('90%')).toBeOnTheScreen();
      expect(queryByText('Max')).not.toBeOnTheScreen();
    });

    it('renders Max for money deposit when useMoneyNoFeeTokens returns true', () => {
      useMoneyNoFeeTokensMock.mockReturnValue({ isMoneyNoFeeToken: true });

      const { getByText, queryByText } = render();

      expect(getByText('Max')).toBeOnTheScreen();
      expect(queryByText('90%')).not.toBeOnTheScreen();
    });

    it('renders 90% for money deposit when useMoneyNoFeeTokens returns false', () => {
      useMoneyNoFeeTokensMock.mockReturnValue({ isMoneyNoFeeToken: false });

      const { getByText, queryByText } = render();

      expect(getByText('90%')).toBeOnTheScreen();
      expect(queryByText('Max')).not.toBeOnTheScreen();
    });

    it('falls back to 90% when useMoneyNoFeeTokens is true but pay token is native', () => {
      useMoneyNoFeeTokensMock.mockReturnValue({ isMoneyNoFeeToken: true });
      useTransactionPayTokenMock.mockReturnValue({
        payToken: {
          assetId: 'eip155:1/erc20:0x123',
          balanceHuman: '0',
          balanceFiat: '0',
          balanceRaw: '0',
          balanceUsd: '0',
          decimals: 18,
          symbol: 'ETH',
        },
        setPayToken: noop as never,
        isNative: true,
      });

      const { getByText, queryByText } = render();

      expect(getByText('90%')).toBeOnTheScreen();
      expect(queryByText('Max')).not.toBeOnTheScreen();
    });
  });

  describe('Max auto-submit', () => {
    const updateTokenAmountMock = jest.fn();
    const updatePendingAmountPercentageMock = jest.fn().mockReturnValue(true);

    beforeEach(() => {
      updatePendingAmountPercentageMock.mockReturnValue(true);
      useTransactionCustomAmountMock.mockReturnValue(
        createCustomAmountMock({
          amountFiat: '0',
          hasInput: false,
          updatePendingAmountPercentage: updatePendingAmountPercentageMock,
          updateTokenAmount: updateTokenAmountMock,
        }),
      );
    });

    it('hides keyboard immediately when Max is pressed', async () => {
      const { getByText, queryByTestId } = render({ hasMax: true });

      expect(queryByTestId('deposit-keyboard')).toBeOnTheScreen();

      await act(async () => {
        fireEvent.press(getByText('Max'));
      });

      expect(queryByTestId('deposit-keyboard')).toBeNull();
    });

    it('calls updatePendingAmountPercentage with 100 when Max is pressed', async () => {
      const { getByText } = render({ hasMax: true });

      await act(async () => {
        fireEvent.press(getByText('Max'));
      });

      expect(updatePendingAmountPercentageMock).toHaveBeenCalledWith(
        100,
        undefined,
      );
    });

    it('calls handleDone when amountFiat updates after Max press', async () => {
      const { getByText, rerender } = render({ hasMax: true });

      await act(async () => {
        fireEvent.press(getByText('Max'));
      });

      useTransactionCustomAmountMock.mockReturnValue(
        createCustomAmountMock({
          amountFiat: '50',
          amountHuman: '0.05',
          hasInput: false,
          updatePendingAmountPercentage: updatePendingAmountPercentageMock,
          updateTokenAmount: updateTokenAmountMock,
        }),
      );

      await act(async () => {
        rerender(createCustomAmountInfo({ hasMax: true }));
      });

      expect(updateTokenAmountMock).toHaveBeenCalledTimes(1);
    });

    it('calls onAmountSubmit after Max auto-submit completes', async () => {
      const onAmountSubmitMock = jest.fn();
      const { getByText, rerender } = render({
        hasMax: true,
        onAmountSubmit: onAmountSubmitMock,
      });

      await act(async () => {
        fireEvent.press(getByText('Max'));
      });

      useTransactionCustomAmountMock.mockReturnValue(
        createCustomAmountMock({
          amountFiat: '50',
          amountHuman: '0.05',
          hasInput: false,
          updatePendingAmountPercentage: updatePendingAmountPercentageMock,
          updateTokenAmount: updateTokenAmountMock,
        }),
      );

      await act(async () => {
        rerender(
          createCustomAmountInfo({
            hasMax: true,
            onAmountSubmit: onAmountSubmitMock,
          }),
        );
      });

      expect(onAmountSubmitMock).toHaveBeenCalledTimes(1);
    });

    it('does not auto-submit for non-max percentages', async () => {
      const { getByText, queryByTestId } = render();

      await act(async () => {
        fireEvent.press(getByText('10%'));
      });

      expect(queryByTestId('deposit-keyboard')).toBeOnTheScreen();
      expect(updateTokenAmountMock).not.toHaveBeenCalled();
    });

    it('does not auto-submit when amountFiat stays at zero', async () => {
      const { getByText } = render({ hasMax: true });

      await act(async () => {
        fireEvent.press(getByText('Max'));
      });

      expect(updateTokenAmountMock).not.toHaveBeenCalled();
    });

    it('does not submit when there is no balance (Max returns false)', async () => {
      updatePendingAmountPercentageMock.mockReturnValue(false);

      const { getByText, queryByTestId } = render({ hasMax: true });

      await act(async () => {
        fireEvent.press(getByText('Max'));
      });

      // Keyboard stays open and the page never enters the loading/commit path.
      expect(queryByTestId('deposit-keyboard')).toBeOnTheScreen();
      expect(updateTokenAmountMock).not.toHaveBeenCalled();
    });

    it('auto-submits when Max leaves amountFiat unchanged (already at max)', async () => {
      // amountFiat is already the max (e.g. defaultAmount / prefill) while
      // percentage buttons are still shown. Max must commit via the Loading
      // stage transition, not wait for amountFiat to change.
      useTransactionCustomAmountMock.mockReturnValue(
        createCustomAmountMock({
          amountFiat: '50',
          amountHuman: '0.05',
          hasInput: false,
          updatePendingAmountPercentage: updatePendingAmountPercentageMock,
          updateTokenAmount: updateTokenAmountMock,
        }),
      );

      const { getByText } = render({ hasMax: true });

      await act(async () => {
        fireEvent.press(getByText('Max'));
      });

      expect(updateTokenAmountMock).toHaveBeenCalledTimes(1);
    });
  });

  describe('snap to Max on Done', () => {
    const updateTokenAmountMock = jest.fn();
    const updatePendingAmountPercentageMock = jest.fn();
    const isSnapToMaxMock = jest.fn();
    const resolveAmountFiatMock = jest.fn();

    beforeEach(() => {
      updatePendingAmountPercentageMock.mockReturnValue(true);
      isSnapToMaxMock.mockReturnValue(false);
      resolveAmountFiatMock.mockImplementation((amount: string) => amount);
      useSnapAmountToMaxMock.mockReturnValue({
        isSnapToMax: isSnapToMaxMock,
        resolveAmountFiat: resolveAmountFiatMock,
      });
      useTransactionCustomAmountMock.mockReturnValue(
        createCustomAmountMock({
          amountFiat: '2.28',
          amountFiatDebounced: '2.28',
          updatePendingAmountPercentage: updatePendingAmountPercentageMock,
          updateTokenAmount: updateTokenAmountMock,
        }),
      );
    });

    async function pressDone(view: ReturnType<typeof render>) {
      await act(async () => {
        fireEvent.press(view.getByTestId('deposit-keyboard-done-button'));
      });
    }

    it('commits the amount through the Max path when it matches the displayed balance', async () => {
      isSnapToMaxMock.mockReturnValue(true);

      const view = render({ hasMax: true });
      await pressDone(view);

      expect(isSnapToMaxMock).toHaveBeenCalledWith('2.28');
      expect(updatePendingAmountPercentageMock).toHaveBeenCalledWith(
        100,
        MM_PAY_AMOUNT_INPUT_TYPE_MANUAL_SNAPPED_MAX,
      );
      expect(updateTokenAmountMock).toHaveBeenCalledTimes(1);
    });

    it('commits the typed amount when it does not match the displayed balance', async () => {
      const view = render({ hasMax: true });
      await pressDone(view);

      expect(updatePendingAmountPercentageMock).not.toHaveBeenCalled();
      expect(updateTokenAmountMock).toHaveBeenCalledTimes(1);
    });

    it('enables snapping when Max is offered', () => {
      render({ hasMax: true });

      expect(useSnapAmountToMaxMock).toHaveBeenLastCalledWith({
        isMaxAvailable: true,
      });
    });

    it('disables snapping when Max is not offered', () => {
      render();

      expect(useSnapAmountToMaxMock).toHaveBeenLastCalledWith({
        isMaxAvailable: false,
      });
    });

    it('disables snapping for a native pay token on deposits', () => {
      useTransactionPayTokenMock.mockReturnValue({
        isNative: true,
        payToken: {
          assetId: 'eip155:1/slip44:60',
          balanceHuman: '0',
          balanceFiat: '0',
          balanceRaw: '0',
          balanceUsd: '0',
          decimals: 18,
          symbol: 'ETH',
        },
        setPayToken: noop as never,
      });

      render({ hasMax: true });

      expect(useSnapAmountToMaxMock).toHaveBeenLastCalledWith({
        isMaxAvailable: false,
      });
    });

    it('disables snapping when a fiat payment method is selected', () => {
      useTransactionPayFiatPaymentMock.mockReturnValue({
        selectedPaymentMethodId: 'debit-card',
      } as ReturnType<typeof useTransactionPayFiatPayment>);

      render({ hasMax: true });

      expect(useSnapAmountToMaxMock).toHaveBeenLastCalledWith({
        isMaxAvailable: false,
      });
    });

    it('evaluates pending amount alerts against the resolved amount', () => {
      resolveAmountFiatMock.mockReturnValue('2.2895');

      render({ hasMax: true });

      expect(resolveAmountFiatMock).toHaveBeenCalledWith('2.28');
      expect(useTransactionCustomAmountAlertsMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ pendingFiatAmount: '2.2895' }),
      );
    });
  });

  describe('showPaymentDetails', () => {
    async function pressDone(view: ReturnType<typeof render>) {
      await act(async () => {
        fireEvent.press(view.getByText(strings('confirm.edit_amount_done')));
      });

      useIsTransactionPayLoadingMock.mockReturnValue(true);
      view.rerender(createCustomAmountInfo());
      useIsTransactionPayLoadingMock.mockReturnValue(false);
      view.rerender(createCustomAmountInfo());
    }

    it('holds the loading review after commit until a quote signal settles it', async () => {
      const view = render();

      // Committing arms the loading override. Leaving loading is owned solely by
      // the stage hook's exit effect, which waits for a genuine quote signal —
      // it must NOT settle synchronously on commit, otherwise the skeleton would
      // flash to the review and back once the real fetch begins.
      await act(async () => {
        fireEvent.press(view.getByText(strings('confirm.edit_amount_done')));
      });

      expect(view.getByTestId('bridge-fee-row-skeleton')).toBeOnTheScreen();
      expect(
        view.getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
      ).toBeDisabled();

      // A fresh, non-empty quote settles the override into the populated review.
      useTransactionPayQuotesMock.mockReturnValue([{}] as never);
      useTransactionPayQuotesLastUpdatedMock.mockReturnValue(1);
      view.rerender(createCustomAmountInfo());

      expect(view.getByTestId('bridge-fee-row')).toBeOnTheScreen();
      expect(
        view.getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
      ).not.toBeDisabled();
    });

    it('hides fee rows when the fetch settled with no quotes', async () => {
      useTransactionPayQuotesMock.mockReturnValue([]);

      const view = render();
      await pressDone(view);

      expect(view.queryByTestId('bridge-fee-row')).toBeNull();
    });

    it('shows fee rows when quotes exist regardless of source amount', async () => {
      useTransactionPayQuotesMock.mockReturnValue([{} as never]);
      useTransactionPayQuotesLastUpdatedMock.mockReturnValue(1);

      const view = render();
      await pressDone(view);

      expect(view.getByTestId('bridge-fee-row')).toBeOnTheScreen();
    });
  });

  // TRAM-3623 headless ramps funnel, driven by the real adapter + ramps hook.
  // The shared money-deposit screen mounts the funnel exactly ONCE. The adapter
  // owns screen-viewed/reactive/order-proposed/continue events; selector-opened
  // is called from fiat options via the ramps selector hook, so it must NOT fire
  // here. Payloads + dedupe are proven in useFiatFunnelMetrics.test.ts.
  describe('TRAM-3623 funnel', () => {
    function setMoneyFlow({
      withQuote = false,
      withQuoteError = false,
    }: { withQuote?: boolean; withQuoteError?: boolean } = {}) {
      useTransactionMetadataRequestMock.mockReturnValue({
        id: 'tx-1',
        type: TransactionType.moneyAccountDeposit,
        txParams: { from: '0x123' },
      } as never);
      setControllerTransactions([{ id: 'tx-1' }]);
      useTransactionPayFiatPaymentMock.mockReturnValue({
        selectedPaymentMethodId: '/payments/debit-credit-card',
        amountFiat: '100',
        caipAssetId: 'eip155:1/slip44:60',
        ...(withQuote && {
          rampsQuote: {
            provider: '/providers/transak',
            quote: { amountIn: 100, amountOut: 0.05, totalFees: 5 },
          },
        }),
      } as never);
      if (withQuoteError) {
        useAlertsMock.mockReturnValue({
          ...useAlertsMock(),
          alerts: [
            { key: AlertKeys.NoPayTokenQuotes, message: 'No quotes' },
          ] as Alert[],
        } as AlertsContextParams);
      }
    }

    it('emits RAMPS_SCREEN_VIEWED with HEADLESS / money_account / region on mount', () => {
      setMoneyFlow();

      render({ transactionType: TransactionType.moneyAccountDeposit });

      expect(emittedPayloadFor('RAMPS_SCREEN_VIEWED')).toEqual({
        location: 'Amount Input',
        ramp_type: 'HEADLESS',
        ramp_surface: 'money_account',
        region: 'us-ca',
      });
    });

    it('falls back to an empty region when the user region is unavailable', () => {
      setMoneyFlow();
      mockUseRampsUserRegion.mockReturnValue({
        userRegion: null as never,
        setUserRegion: jest.fn(),
      });

      render({ transactionType: TransactionType.moneyAccountDeposit });

      expect(emittedPayloadFor('RAMPS_SCREEN_VIEWED')).toEqual(
        expect.objectContaining({ region: '' }),
      );
    });

    it('does not fire RAMPS_ORDER_PROPOSED and shows toast when applying the amount throws on Done', async () => {
      setMoneyFlow();
      const error = new Error('update failed');
      useTransactionCustomAmountMock.mockReturnValue(
        createCustomAmountMock({
          updateTokenAmount: jest.fn().mockRejectedValue(error),
        }),
      );

      const { getByText } = render({
        transactionType: TransactionType.moneyAccountDeposit,
      });

      await act(async () => {
        fireEvent.press(getByText(strings('confirm.edit_amount_done')));
      });

      // The Done handler's catch shows a toast and returns early without committing.
      expect(emittedPayloadFor('RAMPS_ORDER_PROPOSED')).toBeUndefined();
      expect(mockToast).toHaveBeenCalledTimes(1);
    });

    // Regression guard for FIX 2 (no double emission). Renders the REAL money
    // flow (no mock hiding the adapter/hook) and asserts EXACT call counts: the
    // single funnel mount fires each of its events exactly once.
    it('fires every money funnel event exactly once (no double emission)', async () => {
      setMoneyFlow({ withQuote: true, withQuoteError: true });
      useConfirmActionsMock.mockReturnValue({
        onConfirm: jest.fn(),
        onReject: jest.fn(),
      });

      const view = render({
        transactionType: TransactionType.moneyAccountDeposit,
      });

      await act(async () => {
        fireEvent.press(view.getByText(strings('confirm.edit_amount_done')));
      });
      useIsTransactionPayLoadingMock.mockReturnValue(true);
      view.rerender(
        createCustomAmountInfo({
          transactionType: TransactionType.moneyAccountDeposit,
        }),
      );
      useIsTransactionPayLoadingMock.mockReturnValue(false);
      useTransactionPayQuotesMock.mockReturnValue([{}] as never);
      useTransactionPayQuotesLastUpdatedMock.mockReturnValue(1);
      view.rerender(
        createCustomAmountInfo({
          transactionType: TransactionType.moneyAccountDeposit,
        }),
      );
      await act(async () => {
        fireEvent.press(
          view.getByText(
            strings('confirm.deposit_edit_amount_convert_token', {
              symbol: 'TST',
            }),
          ),
        );
      });

      // Mount-time screen-viewed + three reactive + two imperative CTA events,
      // each exactly once from the single funnel mount.
      expect(emitCount('RAMPS_SCREEN_VIEWED')).toBe(1);
      expect(emitCount('RAMPS_PAYMENT_METHOD_SELECTED')).toBe(1);
      expect(emitCount('RAMPS_ORDER_SELECTED')).toBe(1);
      expect(emitCount('RAMPS_QUOTE_ERROR')).toBe(1);
      expect(emitCount('RAMPS_ORDER_PROPOSED')).toBe(1);
      expect(emitCount('RAMPS_CONTINUE_BUTTON_CLICKED')).toBe(1);
      // selector-opened is called from fiat options, so not emitted here.
      expect(emitCount('RAMPS_PAYMENT_METHOD_SELECTOR_CLICKED')).toBe(0);
      // The adapter threaded the money surface through (payload proven elsewhere).
      expect(emittedPayloadFor('RAMPS_ORDER_PROPOSED')).toEqual(
        expect.objectContaining({ ramp_surface: 'money_account' }),
      );
    });

    // Money-account deposit is the only wired surface; perps / prediction /
    // withdraw render this shared screen but resolve to an undefined
    // surface, so the funnel stays inert (reverts FIX 1).
    it.each([
      TransactionType.perpsDeposit,
      TransactionType.predictDeposit,
      TransactionType.moneyAccountWithdraw,
    ])('fires no RAMPS funnel events for %s on Done', async (type) => {
      useTransactionMetadataRequestMock.mockReturnValue({
        id: 'tx-1',
        type,
        txParams: { from: '0x123' },
      } as never);

      const { getByText } = render({ transactionType: type });

      await act(async () => {
        fireEvent.press(getByText(strings('confirm.edit_amount_done')));
      });

      expect(mockRampsTrackEvent).not.toHaveBeenCalled();
    });
  });

  describe('PayWithRow visibility for moneyAccountDeposit', () => {
    it('renders PayWithRow and MoneyDepositToRow while keyboard is visible for non-addMusd moneyAccountDeposit', () => {
      useTransactionMetadataRequestMock.mockReturnValue({
        type: TransactionType.moneyAccountDeposit,
        txParams: { from: '0x123' },
      } as never);

      const { getByTestId } = render({
        transactionType: TransactionType.moneyAccountDeposit,
      });

      expect(getByTestId('pay-with')).toBeOnTheScreen();
      expect(getByTestId('money-deposit-to-row-mock')).toBeOnTheScreen();
    });
  });

  describe('Perps venue seed', () => {
    it('opens Receive to on the venue the home row passed', () => {
      useRouteMock.mockReturnValue({
        key: 'mock-route',
        name: 'MockScreen',
        params: { perpsProvider: 'lighter' },
      });
      useTransactionMetadataRequestMock.mockReturnValue({
        type: TransactionType.perpsDeposit,
        txParams: { from: '0x123' },
      } as never);

      render({ transactionType: TransactionType.perpsDeposit });

      expect(mockPerpsReceiveToRow).toHaveBeenLastCalledWith(
        expect.objectContaining({ destination: 'lighter' }),
      );
    });

    it('opens From on the venue the home row passed', () => {
      useRouteMock.mockReturnValue({
        key: 'mock-route',
        name: 'MockScreen',
        params: { perpsProvider: 'lighter' },
      });
      useTransactionMetadataRequestMock.mockReturnValue({
        type: TransactionType.perpsWithdraw,
        txParams: { from: '0x123' },
      } as never);

      render({ transactionType: TransactionType.perpsWithdraw });

      expect(mockPerpsWithdrawFromRow).toHaveBeenLastCalledWith(
        expect.objectContaining({ source: 'lighter' }),
      );
    });

    it('falls back to the transaction type when no venue was passed', () => {
      useTransactionMetadataRequestMock.mockReturnValue({
        type: TransactionType.perpsLighterDeposit,
        txParams: { from: '0x123' },
      } as never);

      render({ transactionType: TransactionType.perpsLighterDeposit });

      expect(mockPerpsReceiveToRow).toHaveBeenLastCalledWith(
        expect.objectContaining({ destination: 'lighter' }),
      );
    });
  });

  describe('DepositToRow placement for perpsDeposit and predictDeposit', () => {
    it.each([
      [TransactionType.perpsDeposit, 'Perps balance'],
      [TransactionType.predictDeposit, 'Predict balance'],
    ])(
      'renders DepositToRow directly below the Convert row for %s',
      (type, expectedDestination) => {
        useTransactionMetadataRequestMock.mockReturnValue({
          type,
          txParams: { from: '0x123' },
        } as never);

        const { getByTestId, toJSON } = render({ transactionType: type });

        expect(getByTestId('pay-with')).toBeOnTheScreen();
        expect(getByTestId('deposit-to')).toBeOnTheScreen();
        expect(getByTestId('deposit-to-value')).toHaveTextContent(
          expectedDestination,
        );

        const json = JSON.stringify(toJSON());
        expect(json.indexOf('"pay-with"')).toBeLessThan(
          json.indexOf('"deposit-to"'),
        );
      },
    );

    it('hides DepositToRow when payWithOption is money_account', () => {
      useRouteMock.mockReturnValue({
        key: 'mock-route',
        name: 'MockScreen',
        params: { payWithOption: 'money_account' },
      });
      useTransactionMetadataRequestMock.mockReturnValue({
        type: TransactionType.perpsDeposit,
        txParams: { from: '0x123' },
      } as never);

      const { queryByTestId } = render({
        transactionType: TransactionType.perpsDeposit,
      });

      expect(queryByTestId('deposit-to')).toBeNull();
    });
  });

  describe('no-funds account with accountOverride', () => {
    function setupNoFundsWithOverride() {
      useTransactionMetadataRequestMock.mockReturnValue({
        type: TransactionType.moneyAccountDeposit,
        txParams: { from: '0x123' },
      } as never);

      useTransactionPayAvailableTokensMock.mockReturnValue({
        availableTokens: [],
        hasTokens: false,
      });

      useAccountNoFundsAlertMock.mockReturnValue([
        {
          key: AlertKeys.AccountNoFunds,
          title: 'No funds',
          message: 'No funds available',
          severity: Severity.Danger,
          isBlocking: true,
        },
      ]);

      useTransactionAccountOverrideMock.mockReturnValue('0xoverride' as never);
    }

    it('hides transaction detail rows when account has no funds and override is present', async () => {
      setupNoFundsWithOverride();

      const { getByText, queryByTestId } = render({
        transactionType: TransactionType.moneyAccountDeposit,
      });

      await act(async () => {
        fireEvent.press(getByText(strings('confirm.edit_amount_done')));
      });

      expect(queryByTestId('bridge-fee-row')).toBeNull();
    });

    it('hides buy section when account has no funds and override is present', async () => {
      setupNoFundsWithOverride();

      const { getByText, queryByText } = render({
        transactionType: TransactionType.moneyAccountDeposit,
      });

      await act(async () => {
        fireEvent.press(getByText(strings('confirm.edit_amount_done')));
      });

      expect(
        queryByText(strings('confirm.custom_amount.buy_button')),
      ).toBeNull();
    });

    it('hides buy section during loading when override is present (prevents flash)', () => {
      // add-mUSD intent starts the stage in Loading (no keyboard) with deposit
      // prefill disabled, so the buy-section hide is exercised via the
      // `stage === Loading` term rather than the prefill-enabled gate.
      (getMoneyAccountDepositIntent as jest.Mock).mockReturnValue('addMusd');
      useTransactionMetadataRequestMock.mockReturnValue({
        type: TransactionType.moneyAccountDeposit,
        batchId: '0xbatch',
        txParams: { from: '0x123' },
      } as never);

      useTransactionPayAvailableTokensMock.mockReturnValue({
        availableTokens: [],
        hasTokens: false,
      });

      useIsTransactionPayLoadingMock.mockReturnValue(true);
      useTransactionAccountOverrideMock.mockReturnValue('0xoverride' as never);
      useAccountNoFundsAlertMock.mockReturnValue([]);

      const { queryByText } = render({
        transactionType: TransactionType.moneyAccountDeposit,
      });

      // With an account override in the Loading stage, the buy section must
      // stay hidden to avoid a flash before the review renders.
      expect(
        queryByText(strings('confirm.custom_amount.buy_button')),
      ).toBeNull();
    });
  });

  describe('while the selected pay account is loading', () => {
    beforeEach(() => {
      useTransactionMetadataRequestMock.mockReturnValue({
        type: TransactionType.moneyAccountDeposit,
        txParams: { from: '0x123' },
      } as never);

      useTransactionPayAvailableTokensMock.mockReturnValue({
        availableTokens: [],
        hasTokens: false,
      });

      useTransactionAccountOverrideMock.mockReturnValue('0xoverride' as never);
      useTransactionPayAccountLoadingMock.mockReturnValue(true);
    });

    it('renders the pay with skeleton and keyboard', () => {
      const { getByTestId, getByText } = render({
        transactionType: TransactionType.moneyAccountDeposit,
      });

      expect(getByTestId('pay-with-row-skeleton')).toBeOnTheScreen();
      expect(getByText(strings('confirm.edit_amount_done'))).toBeOnTheScreen();
    });

    it('hides the buy section', () => {
      const { queryByText } = render({
        transactionType: TransactionType.moneyAccountDeposit,
      });

      expect(
        queryByText(strings('confirm.custom_amount.buy_button')),
      ).toBeNull();
    });
  });

  describe('buy section without accountOverride', () => {
    it('shows buy section when account has no funds but no override', async () => {
      useTransactionMetadataRequestMock.mockReturnValue({
        type: TransactionType.moneyAccountDeposit,
        txParams: { from: '0x123' },
      } as never);

      useTransactionPayAvailableTokensMock.mockReturnValue({
        availableTokens: [],
        hasTokens: false,
      });

      useAccountNoFundsAlertMock.mockReturnValue([
        {
          key: AlertKeys.AccountNoFunds,
          title: 'No funds',
          message: 'No funds available',
          severity: Severity.Danger,
          isBlocking: true,
        },
      ]);

      useTransactionAccountOverrideMock.mockReturnValue(undefined);

      const { getByText } = render({
        transactionType: TransactionType.moneyAccountDeposit,
      });

      await act(async () => {
        fireEvent.press(getByText(strings('confirm.edit_amount_done')));
      });

      expect(
        getByText(strings('confirm.custom_amount.buy_button')),
      ).toBeOnTheScreen();
    });
  });

  it('invokes updateFiatPayment callback when fiat payment is active', async () => {
    const updateFiatPaymentMock = Engine.context.TransactionPayController
      .updateFiatPayment as jest.Mock;
    updateFiatPaymentMock.mockImplementation(
      ({ callback }: { callback: (fp: { amountFiat: string }) => void }) => {
        callback({ amountFiat: '' });
      },
    );

    useTransactionPayFiatPaymentMock.mockReturnValue({
      selectedPaymentMethodId: 'fiat-method-1',
    } as never);

    useTransactionMetadataRequestMock.mockReturnValue({
      id: 'tx-1',
      type: TransactionType.contractInteraction,
      txParams: { from: '0x123' },
    } as never);

    const { getByText } = render();

    await act(async () => {
      fireEvent.press(getByText(strings('confirm.edit_amount_done')));
    });

    expect(updateFiatPaymentMock).toHaveBeenCalledTimes(1);
  });

  it('closes toast via close button when amount update fails', async () => {
    useTransactionMetadataRequestMock.mockReturnValue({
      id: TRANSACTION_ID_MOCK,
      type: TransactionType.contractInteraction,
      txParams: { from: '0x123' },
    } as never);
    setControllerTransactions([{ id: TRANSACTION_ID_MOCK }]);

    useTransactionCustomAmountMock.mockReturnValue(
      createCustomAmountMock({
        updateTokenAmount: jest.fn().mockRejectedValue(new Error('fail')),
      }),
    );

    const { getByText } = render();

    await act(async () => {
      fireEvent.press(getByText(strings('confirm.edit_amount_done')));
    });

    const toastArg = mockToast.mock.calls[0][0] as { onClose: () => void };
    toastArg.onClose();

    expect(
      (toast as typeof toast & { dismiss: jest.Mock }).dismiss,
    ).toHaveBeenCalledTimes(1);
  });

  it('opens keyboard when custom amount input is pressed', async () => {
    // Reach a settled review stage first: commit the amount (Loading override),
    // then a fresh quote settles it to ShowTotals. In review the keyboard is
    // hidden but the amount input is pressable, so tapping it re-opens the
    // keyboard.
    useTransactionMetadataRequestMock.mockReturnValue({
      id: 'test-tx-id',
      type: TransactionType.moneyAccountDeposit,
      txParams: { from: '0x123' },
    } as never);
    setControllerTransactions([{ id: 'test-tx-id' }]);

    const view = render({
      transactionType: TransactionType.moneyAccountDeposit,
    });

    await act(async () => {
      fireEvent.press(view.getByText(strings('confirm.edit_amount_done')));
    });

    // Settle the Loading override into the review.
    useTransactionPayQuotesMock.mockReturnValue([{}] as never);
    useTransactionPayQuotesLastUpdatedMock.mockReturnValue(1);
    view.rerender(
      createCustomAmountInfo({
        transactionType: TransactionType.moneyAccountDeposit,
      }),
    );

    expect(view.queryByTestId('deposit-keyboard')).toBeNull();

    await act(async () => {
      fireEvent.press(view.getByTestId('custom-amount-input'));
    });

    expect(view.getByTestId('deposit-keyboard')).toBeOnTheScreen();
  });

  it('shows keyboard immediately when autoSelectFiatPayment is set even with prefill enabled', () => {
    useTransactionCustomAmountMock.mockReturnValue(
      createCustomAmountMock({
        depositPrefillStatus: DepositPrefillStatus.Skipped,
      }),
    );

    const { getByTestId } = render({ autoSelectFiatPayment: true });

    expect(getByTestId('deposit-keyboard')).toBeOnTheScreen();
  });

  it('renders predict buy message when no tokens available for predictDeposit', () => {
    useTransactionMetadataRequestMock.mockReturnValue({
      type: TransactionType.predictDeposit,
      txParams: { from: '0x123' },
    } as never);

    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [],
      hasTokens: false,
    });

    const { getByText } = render({
      transactionType: TransactionType.predictDeposit,
    });

    expect(
      getByText(strings('confirm.custom_amount.buy_predict')),
    ).toBeOnTheScreen();
  });

  describe('when the deposit prefill is skipped and nothing can fund it', () => {
    const renderWithSkippedPrefill = (transactionType: TransactionType) => {
      useTransactionMetadataRequestMock.mockReturnValue({
        type: transactionType,
        txParams: { from: '0x123' },
      } as never);
      useTransactionPayAvailableTokensMock.mockReturnValue({
        availableTokens: [],
        hasTokens: false,
      });
      useTransactionCustomAmountMock.mockReturnValue(
        createCustomAmountMock({
          amountFiat: '0',
          depositPrefillStatus: DepositPrefillStatus.Skipped,
        }),
      );

      return render({ transactionType });
    };

    it.each([
      [TransactionType.perpsDeposit, 'confirm.custom_amount.buy_perps'],
      [TransactionType.predictDeposit, 'confirm.custom_amount.buy_predict'],
    ] as const)('offers Buy crypto for %s', (transactionType, messageKey) => {
      const { getByText } = renderWithSkippedPrefill(transactionType);

      expect(
        getByText(strings('confirm.custom_amount.buy_button')),
      ).toBeOnTheScreen();
      expect(getByText(strings(messageKey))).toBeOnTheScreen();
    });

    it('keeps Buy crypto hidden for a Money account deposit', () => {
      const { queryByText } = renderWithSkippedPrefill(
        TransactionType.moneyAccountDeposit,
      );

      expect(
        queryByText(strings('confirm.custom_amount.buy_button')),
      ).toBeNull();
    });
  });

  it.each([TransactionType.perpsDeposit, TransactionType.predictDeposit])(
    'keeps the keypad and hides Buy crypto for a %s with a skipped prefill and a payment option',
    (transactionType) => {
      useTransactionMetadataRequestMock.mockReturnValue({
        type: transactionType,
        txParams: { from: '0x123' },
      } as never);
      useTransactionCustomAmountMock.mockReturnValue(
        createCustomAmountMock({
          amountFiat: '0',
          depositPrefillStatus: DepositPrefillStatus.Skipped,
        }),
      );

      const { getByTestId, queryByText } = render({ transactionType });

      expect(getByTestId('deposit-keyboard')).toBeOnTheScreen();
      expect(
        queryByText(strings('confirm.custom_amount.buy_button')),
      ).toBeNull();
    },
  );

  it.each([TransactionType.perpsDeposit, TransactionType.predictDeposit])(
    'keeps Buy crypto hidden for a %s while its prefill loads',
    (transactionType) => {
      useTransactionMetadataRequestMock.mockReturnValue({
        type: transactionType,
        txParams: { from: '0x123' },
      } as never);
      useTransactionPayAvailableTokensMock.mockReturnValue({
        availableTokens: [],
        hasTokens: false,
      });
      useTransactionCustomAmountMock.mockReturnValue(
        createCustomAmountMock({
          depositPrefillStatus: DepositPrefillStatus.Loading,
        }),
      );

      const { queryByText } = render({ transactionType });

      expect(
        queryByText(strings('confirm.custom_amount.buy_button')),
      ).toBeNull();
    },
  );

  it('renders headless buy error when no alert message is present', () => {
    const headlessBuyError = 'Unable to complete purchase';

    useConfirmationContextMock.mockReturnValue({
      mmPayRequestInProgressNavHandler: { current: false },
      headlessBuyError,
      isFooterVisible: true,
      isConfirmationSubmitting: false,
      isConfirmationSubmittingRef: { current: false },
      setIsConfirmationSubmitting: setIsConfirmationSubmittingMock,
      isHeadlessBuyInProgress: false,
      isTransactionDataUpdating: false,
      isTransactionValueUpdating: false,
      setHeadlessBuyError: noop,
      setIsFooterVisible: noop,
      setPendingFiatAmount: noop,
      pendingFiatAmount: undefined,
      setIsHeadlessBuyInProgress: noop,
      setIsTransactionDataUpdating: noop,
      setIsTransactionValueUpdating: noop,
      isGasFeeModalVisible: false,
      setIsGasFeeModalVisible: noop,
    } as ReturnType<typeof useConfirmationContext>);

    const { getByText } = render();

    expect(getByText(headlessBuyError)).toBeOnTheScreen();
  });

  it('keeps Done enabled and final confirm disabled when only a headless buy error is present', async () => {
    const headlessBuyError = 'Unable to complete purchase';

    useConfirmationContextMock.mockReturnValue({
      mmPayRequestInProgressNavHandler: { current: false },
      headlessBuyError,
      isFooterVisible: true,
      isConfirmationSubmitting: false,
      isConfirmationSubmittingRef: { current: false },
      setIsConfirmationSubmitting: setIsConfirmationSubmittingMock,
      isHeadlessBuyInProgress: false,
      isTransactionDataUpdating: false,
      isTransactionValueUpdating: false,
      setHeadlessBuyError: noop,
      setIsFooterVisible: noop,
      setPendingFiatAmount: noop,
      pendingFiatAmount: undefined,
      setIsHeadlessBuyInProgress: noop,
      setIsTransactionDataUpdating: noop,
      setIsTransactionValueUpdating: noop,
      isGasFeeModalVisible: false,
      setIsGasFeeModalVisible: noop,
    } as ReturnType<typeof useConfirmationContext>);

    const { getByTestId } = render();

    // Continue is allowed: the headless buy error does not disable Done.
    const doneButton = getByTestId('deposit-keyboard-done-button');
    expect(doneButton).not.toBeDisabled();

    // Advance to the review stage and assert the final confirm is blocked.
    await act(async () => {
      fireEvent.press(doneButton);
    });

    expect(
      getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
    ).toBeDisabled();
  });

  it('resets submitting state when onConfirm rejects', async () => {
    useConfirmActionsMock.mockReturnValue({
      onConfirm: jest.fn().mockRejectedValue(new Error('confirm failed')),
      onReject: jest.fn(),
    });

    const { getByText, getByTestId } = render();

    await act(async () => {
      fireEvent.press(getByText(strings('confirm.edit_amount_done')));
    });

    // handleConfirm re-throws after resetting the submitting flag.
    // Directly invoke and await the handler to prevent the unhandled rejection.
    const confirmButton = getByTestId('confirm-button');
    let pressable: typeof confirmButton | null = confirmButton;
    while (pressable && !pressable.props.onPress) {
      pressable = pressable.parent;
    }

    if (!pressable) {
      throw new Error('Could not find pressable ancestor with onPress');
    }

    try {
      await act(async () => {
        await pressable.props.onPress();
      });
    } catch {
      // Expected: handleConfirm re-throws after resetting submitting state
    }

    expect(setIsConfirmationSubmittingMock).toHaveBeenCalledWith(true);
    expect(setIsConfirmationSubmittingMock).toHaveBeenCalledWith(false);
  });

  describe('prefill auto-submit', () => {
    it('prepares a nonzero initial amount once when its payment token becomes ready', async () => {
      const updateTokenAmount = jest.fn().mockResolvedValue(true);
      const onAmountSubmit = jest.fn();
      useTransactionCustomAmountMock.mockReturnValue(
        createCustomAmountMock({
          amountFiat: '5',
          depositPrefillStatus: DepositPrefillStatus.Loading,
          updateTokenAmount,
        }),
      );
      const props = {
        transactionType: TransactionType.moneyAccountDeposit,
        onAmountSubmit,
      };
      const { rerender } = render(props);
      expect(updateTokenAmount).not.toHaveBeenCalled();

      useTransactionCustomAmountMock.mockReturnValue(
        createCustomAmountMock({
          amountFiat: '5',
          depositPrefillStatus: DepositPrefillStatus.Prefilled,
          updateTokenAmount,
        }),
      );
      await act(async () => {
        rerender(createCustomAmountInfo(props));
      });
      await act(async () => {
        rerender(createCustomAmountInfo(props));
      });

      expect(updateTokenAmount).toHaveBeenCalledTimes(1);
      expect(onAmountSubmit).toHaveBeenCalledTimes(1);
    });

    it('calls handleDone when isPrefillPending transitions to false', async () => {
      const updateTokenAmountMock = jest.fn();
      useTransactionCustomAmountMock.mockReturnValue(
        createCustomAmountMock({
          amountFiat: '50',
          isPrefillPending: true,
          updateTokenAmount: updateTokenAmountMock,
        }),
      );

      const { rerender } = render();

      expect(updateTokenAmountMock).not.toHaveBeenCalled();

      useTransactionCustomAmountMock.mockReturnValue(
        createCustomAmountMock({
          amountFiat: '50',
          isPrefillPending: false,
          updateTokenAmount: updateTokenAmountMock,
        }),
      );

      await act(async () => {
        rerender(createCustomAmountInfo());
      });

      expect(updateTokenAmountMock).toHaveBeenCalledTimes(1);
    });

    it('auto-submits when prefill is ready and keyboard is hidden', async () => {
      const updateTokenAmountMock = jest.fn();
      const onAmountSubmitMock = jest.fn();
      useTransactionCustomAmountMock.mockReturnValue(
        createCustomAmountMock({
          amountFiat: '100',
          depositPrefillStatus: DepositPrefillStatus.Prefilled,
          updateTokenAmount: updateTokenAmountMock,
        }),
      );

      render({ onAmountSubmit: onAmountSubmitMock });
      await act(async () => {
        await Promise.resolve();
      });

      expect(updateTokenAmountMock).toHaveBeenCalledTimes(1);
      expect(onAmountSubmitMock).toHaveBeenCalledTimes(1);
    });

    it('does not auto-submit while the keyboard is visible', () => {
      const updateTokenAmountMock = jest.fn();
      useTransactionCustomAmountMock.mockReturnValue(
        createCustomAmountMock({
          amountFiat: '100',
          updateTokenAmount: updateTokenAmountMock,
        }),
      );

      render();

      expect(updateTokenAmountMock).not.toHaveBeenCalled();
    });

    // Regression: a prefill is skipped for the frames where the pay token and
    // its balance are still resolving, which opens the keypad. The resolved
    // prefill then stayed stranded on the keypad instead of advancing to the
    // quote, because an open keypad was read as the user editing.
    async function renderReleasedPrefillSkip({
      hasUserEditedAmountRef,
      updateTokenAmount,
    }: {
      hasUserEditedAmountRef: { current: boolean };
      updateTokenAmount: jest.Mock;
    }) {
      useTransactionCustomAmountMock.mockReturnValue(
        createCustomAmountMock({
          amountFiat: '0',
          hasInput: false,
          depositPrefillStatus: DepositPrefillStatus.Skipped,
          hasUserEditedAmountRef,
          updateTokenAmount,
        }),
      );

      const { rerender } = render({
        transactionType: TransactionType.moneyAccountDeposit,
      });

      useTransactionCustomAmountMock.mockReturnValue(
        createCustomAmountMock({
          amountFiat: '50',
          depositPrefillStatus: DepositPrefillStatus.Prefilled,
          hasUserEditedAmountRef,
          updateTokenAmount,
        }),
      );

      await act(async () => {
        rerender(
          createCustomAmountInfo({
            transactionType: TransactionType.moneyAccountDeposit,
          }),
        );
      });
    }

    it('auto-submits when a transiently skipped prefill later resolves', async () => {
      const updateTokenAmountMock = jest.fn();

      await renderReleasedPrefillSkip({
        hasUserEditedAmountRef: { current: false },
        updateTokenAmount: updateTokenAmountMock,
      });

      expect(updateTokenAmountMock).toHaveBeenCalledTimes(1);
    });

    it('does not auto-submit a released prefill skip once the user has typed', async () => {
      const updateTokenAmountMock = jest.fn();

      await renderReleasedPrefillSkip({
        hasUserEditedAmountRef: { current: true },
        updateTokenAmount: updateTokenAmountMock,
      });

      expect(updateTokenAmountMock).not.toHaveBeenCalled();
    });

    // Regression: a prefilled amount is shown long before its quote arrives.
    // Tapping it opened the keypad, but a prefill that landed or re-ran a frame
    // later auto-submitted it closed again, so the amount looked unresponsive
    // until quotes settled.
    it('keeps the keypad open when a prefill re-runs after the user taps the amount', async () => {
      const updateTokenAmountMock = jest.fn();

      const rerenderWithStatus = async (
        view: ReturnType<typeof render>,
        status: DepositPrefillStatus,
      ) => {
        useTransactionCustomAmountMock.mockReturnValue(
          createCustomAmountMock({
            amountFiat: '50',
            depositPrefillStatus: status,
            updateTokenAmount: updateTokenAmountMock,
          }),
        );

        await act(async () => {
          view.rerender(
            createCustomAmountInfo({
              transactionType: TransactionType.moneyAccountDeposit,
            }),
          );
        });
      };

      useTransactionCustomAmountMock.mockReturnValue(
        createCustomAmountMock({
          amountFiat: '0',
          hasInput: false,
          depositPrefillStatus: DepositPrefillStatus.Skipped,
          updateTokenAmount: updateTokenAmountMock,
        }),
      );

      const view = render({
        transactionType: TransactionType.moneyAccountDeposit,
      });

      // The prefill resolves and auto-submits the amount the user never touched.
      await rerenderWithStatus(view, DepositPrefillStatus.Prefilled);

      expect(updateTokenAmountMock).toHaveBeenCalledTimes(1);
      expect(view.queryByTestId('deposit-keyboard')).toBeNull();

      // User taps the amount to edit it while the quote is still loading.
      await act(async () => {
        fireEvent.press(view.getByTestId('custom-amount-input'));
      });

      expect(view.getByTestId('deposit-keyboard')).toBeOnTheScreen();

      // Pay token churn re-runs the prefill underneath the open keypad.
      await rerenderWithStatus(view, DepositPrefillStatus.Skipped);
      await rerenderWithStatus(view, DepositPrefillStatus.Prefilled);

      expect(view.getByTestId('deposit-keyboard')).toBeOnTheScreen();
      expect(updateTokenAmountMock).toHaveBeenCalledTimes(1);
    });

    it('does not auto-submit a pending prefill once the user has tapped the amount', async () => {
      const updateTokenAmountMock = jest.fn();
      (getMoneyAccountDepositIntent as jest.Mock).mockReturnValue('addMusd');
      useTransactionMetadataRequestMock.mockReturnValue({
        type: TransactionType.moneyAccountDeposit,
        batchId: '0xbatch',
        txParams: { from: '0x123' },
      } as never);
      useTransactionCustomAmountMock.mockReturnValue(
        createCustomAmountMock({
          amountFiat: '50',
          isPrefillPending: true,
          updateTokenAmount: updateTokenAmountMock,
        }),
      );

      const view = render({
        transactionType: TransactionType.moneyAccountDeposit,
      });

      await act(async () => {
        fireEvent.press(view.getByTestId('custom-amount-skeleton'));
      });

      useTransactionCustomAmountMock.mockReturnValue(
        createCustomAmountMock({
          amountFiat: '50',
          isPrefillPending: false,
          updateTokenAmount: updateTokenAmountMock,
        }),
      );

      await act(async () => {
        view.rerender(
          createCustomAmountInfo({
            transactionType: TransactionType.moneyAccountDeposit,
          }),
        );
      });

      expect(updateTokenAmountMock).not.toHaveBeenCalled();
      expect(view.getByTestId('deposit-keyboard')).toBeOnTheScreen();
    });

    it('does not duplicate handleDone when user taps Done with a pending prefill', async () => {
      const updateTokenAmountMock = jest.fn();
      const onAmountSubmitMock = jest.fn();
      useTransactionCustomAmountMock.mockReturnValue(
        createCustomAmountMock({
          amountFiat: '100',
          updateTokenAmount: updateTokenAmountMock,
        }),
      );

      const { getByText } = render({ onAmountSubmit: onAmountSubmitMock });

      // Keyboard is visible → auto-submit blocked
      expect(updateTokenAmountMock).not.toHaveBeenCalled();

      // User taps Done → handleDone fires, keyboard hides, effect re-runs
      // but hasAutoSubmittedPrefill is now true so no second invocation.
      await act(async () => {
        fireEvent.press(getByText(strings('confirm.edit_amount_done')));
      });

      expect(updateTokenAmountMock).toHaveBeenCalledTimes(1);
      expect(onAmountSubmitMock).toHaveBeenCalledTimes(1);
    });
  });

  describe('deposit prefill status', () => {
    function setupDepositPrefill(
      status: DepositPrefillStatus = DepositPrefillStatus.Loading,
    ) {
      useTransactionCustomAmountMock.mockReturnValue(
        createCustomAmountMock({
          amountFiat: '0',
          hasInput: false,
          depositPrefillStatus: status,
        }),
      );
    }

    it('shows keyboard when autoSelectFiatPayment is true and deposit prefill is enabled', () => {
      setupDepositPrefill(DepositPrefillStatus.Skipped);

      const { getByTestId } = render({ autoSelectFiatPayment: true });

      expect(getByTestId('deposit-keyboard')).toBeOnTheScreen();
    });

    it('shows keyboard when fiat payment is selected with no pay token', () => {
      setupDepositPrefill(DepositPrefillStatus.Skipped);
      useTransactionPayTokenMock.mockReturnValue({
        payToken: undefined,
        setPayToken: noop as never,
      });
      useTransactionPayFiatPaymentMock.mockReturnValue({
        selectedPaymentMethodId: 'pm-apple-pay',
      } as never);

      const { getByTestId } = render();

      expect(getByTestId('deposit-keyboard')).toBeOnTheScreen();
    });

    it('shows keyboard when no tokens are available and no pay token is set', () => {
      setupDepositPrefill(DepositPrefillStatus.Skipped);
      useTransactionPayTokenMock.mockReturnValue({
        payToken: undefined,
        setPayToken: noop as never,
      });
      useTransactionPayAvailableTokensMock.mockReturnValue({
        availableTokens: [],
        hasTokens: false,
      });
      useAccountNoFundsAlertMock.mockReturnValue([
        {
          key: AlertKeys.AccountNoFunds,
          title: 'No funds',
          message: 'No funds',
          severity: Severity.Danger,
          isBlocking: true,
        },
      ]);

      const { getByTestId } = render();

      expect(getByTestId('deposit-keyboard')).toBeOnTheScreen();
    });

    it('does not show amount skeleton when fiat auto-selection skips prefill', () => {
      setupDepositPrefill(DepositPrefillStatus.Skipped);

      const { queryByTestId, getByTestId } = render({
        autoSelectFiatPayment: true,
      });

      expect(queryByTestId('custom-amount-skeleton')).toBeNull();
      expect(getByTestId('custom-amount-input')).toBeOnTheScreen();
    });

    it('does not show amount skeleton when no tokens skips prefill', () => {
      setupDepositPrefill(DepositPrefillStatus.Skipped);
      useTransactionPayTokenMock.mockReturnValue({
        payToken: undefined,
        setPayToken: noop as never,
      });
      useTransactionPayAvailableTokensMock.mockReturnValue({
        availableTokens: [],
        hasTokens: false,
      });
      useAccountNoFundsAlertMock.mockReturnValue([
        {
          key: AlertKeys.AccountNoFunds,
          title: 'No funds',
          message: 'No funds',
          severity: Severity.Danger,
          isBlocking: true,
        },
      ]);

      const { queryByTestId, getByTestId } = render();

      expect(queryByTestId('custom-amount-skeleton')).toBeNull();
      expect(getByTestId('custom-amount-input')).toBeOnTheScreen();
    });

    it('opens the keyboard when the loading amount skeleton is pressed', () => {
      // Escape hatch: a prefill that never resolves must not strand the user.
      setupDepositPrefill();

      const { getByTestId, queryByTestId } = render({
        transactionType: TransactionType.moneyAccountDeposit,
      });

      fireEvent.press(getByTestId('custom-amount-skeleton'));

      expect(getByTestId('deposit-keyboard')).toBeOnTheScreen();
      expect(queryByTestId('custom-amount-skeleton')).toBeNull();
      expect(getByTestId('custom-amount-input')).toBeOnTheScreen();
    });

    it('shows amount skeleton while tokens have not loaded yet and prefill is enabled', () => {
      setupDepositPrefill();
      useTransactionPayTokenMock.mockReturnValue({
        payToken: undefined,
        setPayToken: noop as never,
      });
      useTransactionPayAvailableTokensMock.mockReturnValue({
        availableTokens: [],
        hasTokens: false,
      });

      const { getByTestId, queryByTestId } = render({
        transactionType: TransactionType.moneyAccountDeposit,
      });

      expect(getByTestId('custom-amount-skeleton')).toBeOnTheScreen();
      expect(queryByTestId('custom-amount-input')).toBeNull();
    });

    it('shows the zero amount and keyboard when the pay token has no balance', () => {
      setupDepositPrefill(DepositPrefillStatus.Skipped);

      const { getByTestId, queryByTestId } = render({
        transactionType: TransactionType.moneyAccountDeposit,
      });

      expect(queryByTestId('custom-amount-skeleton')).toBeNull();
      expect(getByTestId('custom-amount-input')).toBeOnTheScreen();
      expect(getByTestId('deposit-keyboard')).toBeOnTheScreen();
    });

    it('shows the zero amount and keeps it pressable after prefill finishes with no value', () => {
      useTransactionCustomAmountMock.mockReturnValue(
        createCustomAmountMock({
          amountFiat: '0',
          hasInput: false,
          depositPrefillStatus: DepositPrefillStatus.Prefilled,
        }),
      );

      const { getByTestId, queryByTestId } = render({
        transactionType: TransactionType.moneyAccountDeposit,
      });

      expect(queryByTestId('custom-amount-skeleton')).toBeNull();
      expect(getByTestId('custom-amount-input')).toBeOnTheScreen();
      expect(getByTestId('custom-amount-input')).toHaveProp(
        'accessibilityRole',
        'button',
      );
    });

    it('hides keyboard when deposit prefill is enabled and tokens are available', () => {
      setupDepositPrefill();

      const { queryByTestId } = render();

      expect(queryByTestId('deposit-keyboard')).toBeNull();
    });
  });

  describe('as the PredictNext deposit', () => {
    const renderPredictNextDeposit = (screen = <PredictNextDepositInfo />) =>
      renderWithProvider(screen, {
        state: merge(
          {},
          simpleSendTransactionControllerMock,
          transactionApprovalControllerMock,
          otherControllersMock,
          {
            engine: {
              backgroundState: {
                TransactionController: {
                  transactions: [
                    { type: TransactionType.predictKalshiDeposit },
                  ],
                },
              },
            },
          },
        ),
      });

    const usePredictDepositConfirmationMock = jest.mocked(
      usePredictDepositConfirmation,
    );

    beforeEach(() => {
      useTransactionCustomAmountMock.mockReturnValue(
        createCustomAmountMock({ amountFiat: '0', hasInput: false }),
      );
      usePredictDepositConfirmationMock.mockReturnValue({
        isPredictDeposit: true,
        isAccountSupported: true,
        minimumAmountUsd: 1,
        depositToken: DEPOSIT_TOKEN_MOCK,
        submit: 'not_ready',
      });
    });

    it('keeps Add funds disabled until the transfer pays a Funding Plan with time left', async () => {
      useTransactionCustomAmountMock.mockReturnValue(
        createCustomAmountMock({ amountFiat: '25.50' }),
      );
      const view = renderPredictNextDeposit();
      await act(async () => {
        fireEvent.press(view.getByTestId('deposit-keyboard-done-button'));
      });
      useTransactionPayQuotesMock.mockReturnValue([{}] as never);
      useTransactionPayQuotesLastUpdatedMock.mockReturnValue(1);
      view.rerender(<PredictNextDepositInfo />);
      expect(
        view.getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
      ).toBeDisabled();

      usePredictDepositConfirmationMock.mockReturnValue({
        isPredictDeposit: true,
        isAccountSupported: true,
        minimumAmountUsd: 1,
        depositToken: DEPOSIT_TOKEN_MOCK,
        submit: 'ready',
      });
      view.rerender(<PredictNextDepositInfo />);

      expect(
        view.getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
      ).not.toBeDisabled();
    });

    it.each([
      [false, true],
      [true, false],
    ])(
      'writes the deposit only through commitAmount (superseded %s answers %s)',
      async (superseded, expected) => {
        const preparePredictDepositTransferMock = jest.mocked(
          preparePredictDepositTransfer,
        );
        preparePredictDepositTransferMock.mockResolvedValue({ superseded });
        const depositMeta = {
          id: TRANSACTION_ID_MOCK,
          type: TransactionType.predictKalshiDeposit,
          txParams: { from: '0x123' },
        };
        useTransactionMetadataRequestMock.mockReturnValue(depositMeta as never);
        renderPredictNextDeposit();

        const options = useTransactionCustomAmountMock.mock.calls.at(-1)?.[0];
        expect(preparePredictDepositTransferMock).not.toHaveBeenCalled();

        const isWritten = await options?.commitAmount?.('10');

        expect(isWritten).toBe(expected);
        expect(preparePredictDepositTransferMock).toHaveBeenCalledWith(
          depositMeta,
          '10',
        );
      },
    );

    it('keeps Add funds disabled and adds no token when PredictNext no longer tracks the deposit', async () => {
      usePredictDepositConfirmationMock.mockReturnValue({
        isPredictDeposit: false,
      });
      useTransactionCustomAmountMock.mockReturnValue(
        createCustomAmountMock({ amountFiat: '25.50' }),
      );
      const view = renderPredictNextDeposit();
      await act(async () => {
        fireEvent.press(view.getByTestId('deposit-keyboard-done-button'));
      });
      useTransactionPayQuotesMock.mockReturnValue([{}] as never);
      useTransactionPayQuotesLastUpdatedMock.mockReturnValue(1);
      view.rerender(<PredictNextDepositInfo />);

      expect(
        view.getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON),
      ).toBeDisabled();
      expect(jest.mocked(useAddToken)).not.toHaveBeenCalled();
    });

    it('stays in Loading with Add funds disabled while a Continue with the same amount runs', async () => {
      usePredictDepositConfirmationMock.mockReturnValue({
        isPredictDeposit: true,
        isAccountSupported: true,
        minimumAmountUsd: 1,
        depositToken: DEPOSIT_TOKEN_MOCK,
        submit: 'ready',
      });
      useTransactionMetadataRequestMock.mockReturnValue({
        id: TRANSACTION_ID_MOCK,
        type: TransactionType.predictKalshiDeposit,
        txParams: { from: '0x123' },
      } as never);
      setControllerTransactions([{ id: TRANSACTION_ID_MOCK }]);
      const firstContinue = createDeferredPromise();
      const secondContinue = createDeferredPromise();
      const updateTokenAmountMock = jest
        .fn()
        .mockReturnValueOnce(firstContinue.promise)
        .mockReturnValueOnce(secondContinue.promise);
      useTransactionCustomAmountMock.mockReturnValue(
        createCustomAmountMock({
          amountFiat: '25.50',
          amountHuman: '25.5',
          updateTokenAmount: updateTokenAmountMock,
        }),
      );
      const view = renderPredictNextDeposit();
      const confirmButton = () =>
        view.getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON);

      await act(async () => {
        fireEvent.press(view.getByTestId('deposit-keyboard-done-button'));
      });
      useTransactionPayQuotesMock.mockReturnValue([{}] as never);
      useTransactionPayQuotesLastUpdatedMock.mockReturnValue(1);
      await act(async () => {
        firstContinue.resolve();
      });
      expect(confirmButton()).not.toBeDisabled();

      await act(async () => {
        fireEvent.press(view.getByTestId('custom-amount-input'));
      });
      await act(async () => {
        fireEvent.press(view.getByTestId('deposit-keyboard-done-button'));
      });

      expect(updateTokenAmountMock).toHaveBeenCalledTimes(2);
      expect(view.queryByTestId('deposit-keyboard')).toBeNull();
      expect(confirmButton()).toBeDisabled();

      await act(async () => {
        secondContinue.resolve();
      });

      expect(confirmButton()).not.toBeDisabled();
    });

    it.each([
      ['10', true],
      ['10.', false],
      ['10.00', false],
    ])(
      'returns to the existing direct quote when recommitting $%s (failed Continue between commits: %s)',
      async (amountFiat, failedContinue) => {
        useTransactionMetadataRequestMock.mockReturnValue({
          id: TRANSACTION_ID_MOCK,
          type: TransactionType.predictKalshiDeposit,
          txParams: { from: '0x123' },
        } as never);
        setControllerTransactions([{ id: TRANSACTION_ID_MOCK }]);
        const firstCommit = createDeferredPromise();
        const updateTokenAmount = jest
          .fn()
          .mockReturnValueOnce(firstCommit.promise)
          .mockResolvedValue(true);
        useTransactionCustomAmountMock.mockReturnValue(
          createCustomAmountMock({
            amountFiat: '10',
            amountHuman: '10',
            updateTokenAmount,
          }),
        );
        const view = render({
          transactionType: TransactionType.predictKalshiDeposit,
        });
        const pressContinue = async (): Promise<void> =>
          act(async () => {
            fireEvent.press(view.getByTestId('deposit-keyboard-done-button'));
          });
        const editAmount = (fiat: string, human: string) => {
          useTransactionCustomAmountMock.mockReturnValue(
            createCustomAmountMock({
              amountFiat: fiat,
              amountHuman: human,
              updateTokenAmount,
            }),
          );
          view.rerender(createCustomAmountInfo());
        };
        const confirmButton = () =>
          view.getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON);

        await pressContinue();
        useTransactionPayQuotesMock.mockReturnValue([
          { strategy: TransactionPayStrategy.None },
        ] as never);
        useTransactionPayQuotesLastUpdatedMock.mockReturnValue(1);
        await act(async () => {
          firstCommit.resolve();
        });
        expect(confirmButton()).toBeEnabled();

        fireEvent.press(view.getByTestId('custom-amount-input'));
        if (failedContinue) {
          updateTokenAmount.mockRejectedValueOnce(
            new Error('The minimum deposit is $1.00.'),
          );
          editAmount('0.50', '0.5');
          await pressContinue();
          expect(view.getByTestId('deposit-keyboard')).toBeOnTheScreen();
        }
        editAmount(amountFiat, '10');
        await pressContinue();

        expect(confirmButton()).toBeEnabled();
      },
    );

    it('shows the PredictNext copy of a failed Continue without the MetaMask Pay prefix', async () => {
      useTransactionMetadataRequestMock.mockReturnValue({
        id: TRANSACTION_ID_MOCK,
        type: TransactionType.predictKalshiDeposit,
        txParams: { from: '0x123' },
      } as never);
      setControllerTransactions([{ id: TRANSACTION_ID_MOCK }]);
      useTransactionCustomAmountMock.mockReturnValue(
        createCustomAmountMock({
          amountFiat: '0.50',
          updateTokenAmount: jest
            .fn()
            .mockRejectedValue(new Error('The minimum deposit is $1.00.')),
        }),
      );
      const view = renderPredictNextDeposit();

      await act(async () => {
        fireEvent.press(view.getByTestId('deposit-keyboard-done-button'));
      });

      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          description: 'The minimum deposit is $1.00.',
        }),
      );
    });

    describe('Add funds', () => {
      const confirmPredictDepositSubmitMock = jest.mocked(
        confirmPredictDepositSubmit,
      );

      // Continue at $25.50, then show the totals with Add funds enabled.
      const renderReadyDeposit = async () => {
        usePredictDepositConfirmationMock.mockReturnValue({
          isPredictDeposit: true,
          isAccountSupported: true,
          minimumAmountUsd: 1,
          depositToken: DEPOSIT_TOKEN_MOCK,
          submit: 'ready',
        });
        useTransactionMetadataRequestMock.mockReturnValue({
          id: TRANSACTION_ID_MOCK,
          type: TransactionType.predictKalshiDeposit,
          txParams: { from: '0x123' },
        } as never);
        setControllerTransactions([{ id: TRANSACTION_ID_MOCK }]);
        const firstContinue = createDeferredPromise();
        useTransactionCustomAmountMock.mockReturnValue(
          createCustomAmountMock({
            amountFiat: '25.50',
            amountHuman: '25.5',
            updateTokenAmount: jest.fn().mockReturnValue(firstContinue.promise),
          }),
        );
        const view = renderPredictNextDeposit();
        await act(async () => {
          fireEvent.press(view.getByTestId('deposit-keyboard-done-button'));
        });
        useTransactionPayQuotesMock.mockReturnValue([{}] as never);
        useTransactionPayQuotesLastUpdatedMock.mockReturnValue(1);
        await act(async () => {
          firstContinue.resolve();
        });
        const confirmButton = () =>
          view.getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON);
        expect(confirmButton()).toBeEnabled();
        return { view, confirmButton };
      };

      it('submits once when the user taps again while the deposit submits', async () => {
        const isConfirmationSubmittingRef = { current: false };
        useConfirmationContextMock.mockReturnValue({
          ...useConfirmationContextMock(),
          isConfirmationSubmittingRef,
          setIsConfirmationSubmitting: (isSubmitting: boolean) => {
            isConfirmationSubmittingRef.current = isSubmitting;
          },
        });
        confirmPredictDepositSubmitMock.mockResolvedValue('allow');
        const submit = createDeferredPromise();
        const onConfirm = jest.fn().mockReturnValue(submit.promise);
        useConfirmActionsMock.mockReturnValue({
          onConfirm,
          onReject: jest.fn(),
        });
        const { confirmButton } = await renderReadyDeposit();

        await act(async () => {
          fireEvent.press(confirmButton());
        });
        await act(async () => {
          fireEvent.press(confirmButton());
        });

        expect(onConfirm).toHaveBeenCalledTimes(1);
        expect(confirmPredictDepositSubmitMock).toHaveBeenCalledTimes(1);

        await act(async () => {
          submit.resolve();
        });
      });

      it('does not submit when the pay token changes while the deposit is checked', async () => {
        let allow: (result: 'allow') => void = noop;
        confirmPredictDepositSubmitMock.mockReturnValue(
          new Promise((resolve) => {
            allow = resolve;
          }),
        );
        const onConfirm = jest.fn();
        useConfirmActionsMock.mockReturnValue({
          onConfirm,
          onReject: jest.fn(),
        });
        const { view, confirmButton } = await renderReadyDeposit();

        await act(async () => {
          fireEvent.press(confirmButton());
        });
        useTransactionPayTokenMock.mockReturnValue({
          payToken: {
            ...useTransactionPayTokenMock().payToken,
            assetId: 'eip155:8453/slip44:60',
          },
          setPayToken: noop as never,
        } as never);
        // CustomAmountInfo is memoized: re-render it through a prop change and
        // back, so only the pay token differs from what the user reviewed.
        const deposit = usePredictDepositConfirmationMock(undefined);
        usePredictDepositConfirmationMock.mockReturnValue({
          ...deposit,
          submit: 'not_ready',
        } as never);
        view.rerender(<PredictNextDepositInfo />);
        usePredictDepositConfirmationMock.mockReturnValue(deposit);
        view.rerender(<PredictNextDepositInfo />);
        expect(confirmButton()).toBeEnabled();
        await act(async () => {
          allow('allow');
        });

        expect(confirmPredictDepositSubmitMock).toHaveBeenCalledTimes(1);
        expect(onConfirm).not.toHaveBeenCalled();
        expect(setIsConfirmationSubmittingMock).not.toHaveBeenCalled();
      });
    });

    it('enters the amount at par, with no deposit prefill', () => {
      renderPredictNextDeposit();

      expect(useTransactionCustomAmountMock).toHaveBeenCalledWith(
        expect.objectContaining({
          disableDepositPrefill: true,
          exactOutputAtPar: true,
        }),
      );
    });

    it('converts the amount and keeps deposit prefill for other flows', () => {
      render();

      expect(useTransactionCustomAmountMock).toHaveBeenCalledWith(
        expect.objectContaining({
          disableDepositPrefill: false,
          exactOutputAtPar: false,
        }),
      );
    });

    it('offers the 10%, 25%, 50% and 90% keys and no Max key', () => {
      const { getByText, queryByText } = renderPredictNextDeposit();

      expect(getByText('10%')).toBeOnTheScreen();
      expect(getByText('25%')).toBeOnTheScreen();
      expect(getByText('50%')).toBeOnTheScreen();
      expect(getByText('90%')).toBeOnTheScreen();
      expect(queryByText('Max')).not.toBeOnTheScreen();
    });

    it('enters the amount in USD', () => {
      renderPredictNextDeposit();

      expect(useTransactionCustomAmountMock).toHaveBeenCalledWith(
        expect.objectContaining({ currency: PREDICT_CURRENCY }),
      );
    });

    it('titles the screen and adds the deposit token to the wallet', () => {
      renderPredictNextDeposit();

      expect(jest.mocked(useNavbar)).toHaveBeenCalledWith(
        strings('predict_next.deposit.title'),
      );
      expect(jest.mocked(useAddToken)).toHaveBeenCalledWith({
        chainId: DEPOSIT_TOKEN_MOCK.chainId,
        decimals: DEPOSIT_TOKEN_MOCK.decimals,
        name: DEPOSIT_TOKEN_MOCK.name,
        symbol: DEPOSIT_TOKEN_MOCK.symbol,
        tokenAddress: DEPOSIT_TOKEN_MOCK.tokenAddress,
      });
    });
    describe('alerts', () => {
      const MINIMUM_MESSAGE = 'Minimum deposit is $1.00';
      const ACCOUNT_MESSAGE = strings(
        'alert_system.predict_deposit_account_unsupported.message',
      );
      const PLAN_EXPIRING_MESSAGE = strings(
        'alert_system.predict_deposit_plan_expiring.message',
      );
      const PLAN_INVALIDATED_MESSAGE = strings(
        'alert_system.predict_deposit_plan_expiring.invalidated_message',
      );
      const DEPOSIT_META = {
        id: TRANSACTION_ID_MOCK,
        type: TransactionType.predictKalshiDeposit,
        txParams: { from: '0x123' },
      };
      type View = ReturnType<typeof renderPredictNextDeposit>;
      const doneButton = (view: View): ReturnType<View['getByTestId']> =>
        view.getByTestId('deposit-keyboard-done-button');
      const confirmButton = (view: View): ReturnType<View['getByTestId']> =>
        view.getByTestId(ConfirmationFooterSelectorIDs.CONFIRM_BUTTON);

      const minimumAlert: Alert = {
        key: AlertKeys.PredictDepositMinimum,
        message: MINIMUM_MESSAGE,
        severity: Severity.Danger,
        isBlocking: true,
      };
      const accountAlert: Alert = {
        key: AlertKeys.PredictDepositAccountUnsupported,
        message: ACCOUNT_MESSAGE,
        severity: Severity.Danger,
        isBlocking: true,
      };
      const { AlertsContextProvider, useAlerts: useActualAlerts } =
        jest.requireActual<
          typeof import('../../../context/alert-system-context')
        >('../../../context/alert-system-context');
      const depositScreen = (alerts: Alert[] = []): React.ReactElement => (
        <AlertsContextProvider alerts={alerts}>
          <PredictNextDepositInfo />
        </AlertsContextProvider>
      );

      const DepositScreenWithPlanAlert = (): React.ReactElement => {
        const deposit = usePredictDepositConfirmation(
          useTransactionMetadataRequest(),
        );
        return depositScreen(usePredictDepositPlanAlert(deposit));
      };

      // The amount on the keypad, as CustomAmountInfo publishes it.
      const setKeypadAmount = (
        amountFiat: string,
        updateTokenAmount = jest.fn(),
      ): jest.Mock => {
        useTransactionCustomAmountMock.mockReturnValue(
          createCustomAmountMock({
            amountFiat,
            amountFiatDebounced: amountFiat,
            amountHuman: amountFiat,
            isInputChanged: true,
            updateTokenAmount,
          }),
        );
        return updateTokenAmount;
      };

      // Continue at $25.50, then show the totals with Add funds enabled.
      const renderReview = async (
        screen = depositScreen(),
      ): Promise<{
        view: View;
        updateTokenAmount: jest.Mock;
      }> => {
        usePredictDepositConfirmationMock.mockReturnValue({
          isPredictDeposit: true,
          isAccountSupported: true,
          minimumAmountUsd: 1,
          depositToken: DEPOSIT_TOKEN_MOCK,
          submit: 'ready',
        });
        const firstContinue = createDeferredPromise();
        const updateTokenAmount = setKeypadAmount(
          '25.50',
          jest
            .fn()
            .mockReturnValueOnce(firstContinue.promise)
            .mockResolvedValue(true),
        );
        const view = renderPredictNextDeposit(screen);
        await act(async () => {
          fireEvent.press(doneButton(view));
        });
        useTransactionPayQuotesMock.mockReturnValue([{}] as never);
        useTransactionPayQuotesLastUpdatedMock.mockReturnValue(1);
        await act(async () => {
          firstContinue.resolve();
        });
        expect(confirmButton(view)).toBeEnabled();
        return { view, updateTokenAmount };
      };

      beforeEach(() => {
        useAlertsMock.mockImplementation(useActualAlerts);
        useTransactionCustomAmountAlertsMock.mockImplementation(
          jest.requireActual(
            '../../../hooks/transactions/useTransactionCustomAmountAlerts',
          ).useTransactionCustomAmountAlerts,
        );
        jest.mocked(usePendingAmountAlerts).mockReturnValue([]);
        useTransactionMetadataRequestMock.mockReturnValue(
          DEPOSIT_META as never,
        );
        setControllerTransactions([{ id: TRANSACTION_ID_MOCK }]);
      });

      it('blocks Continue for an amount under the minimum', async () => {
        jest.mocked(usePendingAmountAlerts).mockReturnValue([minimumAlert]);
        const updateTokenAmount = setKeypadAmount('0.50');
        const view = renderPredictNextDeposit();

        expect(view.getByText(MINIMUM_MESSAGE)).toBeOnTheScreen();
        expect(doneButton(view)).toBeDisabled();
        await act(async () => {
          fireEvent.press(doneButton(view));
        });
        expect(updateTokenAmount).not.toHaveBeenCalled();
      });

      it('shows the account alert before the minimum and blocks Continue when the account needs MFA', () => {
        jest.mocked(usePendingAmountAlerts).mockReturnValue([minimumAlert]);
        setKeypadAmount('0.50');
        const view = renderPredictNextDeposit(depositScreen([accountAlert]));

        expect(view.getByText(ACCOUNT_MESSAGE)).toBeOnTheScreen();
        expect(view.queryByText(MINIMUM_MESSAGE)).toBeNull();
        expect(doneButton(view)).toBeDisabled();
      });

      it('disables Add funds while the account needs MFA', async () => {
        const { view } = await renderReview();

        view.rerender(depositScreen([accountAlert]));

        expect(view.getByText(ACCOUNT_MESSAGE)).toBeOnTheScreen();
        expect(confirmButton(view)).toBeDisabled();
      });

      it.each([
        ['expiring', PLAN_EXPIRING_MESSAGE],
        ['invalidated', PLAN_INVALIDATED_MESSAGE],
      ] as const)(
        'blocks Add funds for an %s plan and lets Continue get a new one',
        async (submit, message) => {
          const { view, updateTokenAmount } = await renderReview(
            <DepositScreenWithPlanAlert />,
          );

          const readyDeposit = usePredictDepositConfirmationMock(undefined);
          usePredictDepositConfirmationMock.mockReturnValue({
            isPredictDeposit: true,
            isAccountSupported: true,
            minimumAmountUsd: 1,
            depositToken: DEPOSIT_TOKEN_MOCK,
            submit,
          });
          view.rerender(<DepositScreenWithPlanAlert />);

          expect(view.getByText(message)).toBeOnTheScreen();
          expect(confirmButton(view)).toBeDisabled();

          await act(async () => {
            fireEvent.press(view.getByTestId('custom-amount-input'));
          });

          expect(view.queryByText(message)).toBeNull();
          expect(doneButton(view)).toBeEnabled();
          await act(async () => {
            fireEvent.press(doneButton(view));
          });
          expect(updateTokenAmount).toHaveBeenCalledTimes(2);
          usePredictDepositConfirmationMock.mockReturnValue(readyDeposit);
          view.rerender(<DepositScreenWithPlanAlert />);
          expect(confirmButton(view)).toBeEnabled();
        },
      );
    });
  });
});

describe('CustomAmountInfoSkeleton', () => {
  it('renders skeleton without AccountSelectorSkeleton', () => {
    const { getByTestId, queryByTestId } = renderWithProvider(
      <CustomAmountInfoSkeleton />,
      {
        state: merge(
          {},
          simpleSendTransactionControllerMock,
          transactionApprovalControllerMock,
          otherControllersMock,
        ),
      },
    );

    expect(queryByTestId('account-selector-skeleton')).toBeNull();
    expect(getByTestId('custom-amount-caption')).toHaveStyle({
      position: 'absolute',
    });
  });
});

describe('PrefillCustomAmountInfoSkeleton', () => {
  it('pins the caption skeleton outside the amount flow', () => {
    const { getByTestId } = renderWithProvider(
      <PrefillCustomAmountInfoSkeleton />,
      {
        state: merge(
          {},
          simpleSendTransactionControllerMock,
          transactionApprovalControllerMock,
          otherControllersMock,
        ),
      },
    );

    expect(getByTestId('custom-amount-caption')).toHaveStyle({
      position: 'absolute',
    });
  });
});

describe('AdvancedCustomAmountInfoSkeleton', () => {
  it('renders skeleton with AccountSelectorSkeleton', () => {
    const { getByTestId } = renderWithProvider(
      <AdvancedCustomAmountInfoSkeleton />,
      {
        state: merge(
          {},
          simpleSendTransactionControllerMock,
          transactionApprovalControllerMock,
          otherControllersMock,
        ),
      },
    );

    expect(getByTestId('account-selector-skeleton')).toBeTruthy();
    expect(getByTestId('custom-amount-skeleton')).toBeTruthy();
    expect(getByTestId('pay-with-row-skeleton')).toBeTruthy();
    expect(getByTestId('custom-amount-caption')).toHaveStyle({
      position: 'absolute',
    });
  });

  it('renders skeleton without account and pay-with rows when autoSelectFiatPayment param is set', () => {
    jest.mocked(useRoute).mockReturnValue({
      key: 'mock-route',
      name: 'MockScreen',
      params: { autoSelectFiatPayment: true },
    } as never);

    const { getByTestId, queryByTestId } = renderWithProvider(
      <AdvancedCustomAmountInfoSkeleton />,
      {
        state: merge(
          {},
          simpleSendTransactionControllerMock,
          transactionApprovalControllerMock,
          otherControllersMock,
        ),
      },
    );

    expect(getByTestId('custom-amount-skeleton')).toBeTruthy();
    expect(queryByTestId('account-selector-skeleton')).toBeNull();
    expect(queryByTestId('pay-with-row-skeleton')).toBeNull();
  });
});
