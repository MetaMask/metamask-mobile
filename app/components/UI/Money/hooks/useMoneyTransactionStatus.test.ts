import { KeyringTypes } from '@metamask/keyring-controller';
import {
  CHAIN_IDS,
  TransactionMeta,
  TransactionStatus,
  TransactionType,
} from '@metamask/transaction-controller';
import { renderHook } from '@testing-library/react-hooks';
import { ethers } from 'ethers';
import Engine from '../../../../core/Engine';
import EngineService from '../../../../core/EngineService';
import {
  useMoneyTransactionStatus,
  formatMusdAmountForToast,
  IN_PROGRESS_DELAY_MS,
} from './useMoneyTransactionStatus';
import useMoneyToasts, { MoneyToastOptionsConfig } from './useMoneyToasts';
import {
  clearMoneyAccountDepositIntent,
  getMoneyAccountDepositIntent,
} from './useMoneyAccount';
import { shouldShowMoneyFirstTimeDepositAnimation } from '../utils/firstTimeDeposit';
import { getMemoizedInternalAccountByAddress } from '../../../../selectors/accountsController';
import { selectCurrentCurrency } from '../../../../selectors/currencyRateController';
import { selectAccountToGroupMap } from '../../../../selectors/multichainAccounts/accountTreeController';
import { isHardwareAccount } from '../../../../util/address';
import Routes from '../../../../constants/navigation/Routes';
import NavigationService from '../../../../core/NavigationService/NavigationService';

jest.mock(
  '../../../../selectors/multichainAccounts/accountTreeController',
  () => ({
    selectAccountToGroupMap: jest.fn(() => ({})),
  }),
);

let mockActiveMfaFlow:
  | { result: Promise<unknown>; reason: { operation: string } }
  | undefined;
const mockMfaFlowListeners = new Set<() => void>();
jest.mock('../../../../util/identity/mfa/engine/activeFlow', () => ({
  getActiveMfaFlow: () => mockActiveMfaFlow,
  subscribeToActiveMfaFlow: (listener: () => void) => {
    mockMfaFlowListeners.add(listener);
    return () => mockMfaFlowListeners.delete(listener);
  },
}));

const mockSelectPrimaryMoneyAccount = jest.fn();
jest.mock('../../../../selectors/moneyAccountController', () => ({
  selectPrimaryMoneyAccount: () => mockSelectPrimaryMoneyAccount(),
}));

jest.mock('./useMoneyAccount', () => ({
  __esModule: true,
  getMoneyAccountDepositIntent: jest.fn(),
  clearMoneyAccountDepositIntent: jest.fn(),
}));

jest.mock('../utils/firstTimeDeposit', () => ({
  shouldShowMoneyFirstTimeDepositAnimation: jest.fn(() => false),
}));
import { NotificationMoment } from '../../../../util/haptics';
import { TOAST_TRACKING_CLEANUP_DELAY_MS } from '../../Earn/constants/musd';

jest.mock('../../../../core/Engine');
jest.mock('../../../../core/EngineService', () => ({
  __esModule: true,
  default: { flushState: jest.fn() },
}));
jest.mock('./useMoneyToasts');
jest.mock('../../../../core/NavigationService/NavigationService', () => ({
  navigation: { navigate: jest.fn() },
}));
jest.mock('../../../../store', () => ({
  store: { getState: jest.fn(() => ({})) },
}));
jest.mock('../../../../util/Logger', () => ({
  __esModule: true,
  default: { error: jest.fn() },
}));
jest.mock('../../../../selectors/tokenRatesController', () => ({
  ...jest.requireActual('../../../../selectors/tokenRatesController'),
  selectTokenMarketData: jest.fn(() => undefined),
}));
jest.mock('../../../../selectors/currencyRateController', () => ({
  ...jest.requireActual('../../../../selectors/currencyRateController'),
  selectCurrencyRates: jest.fn(() => undefined),
  selectCurrentCurrency: jest.fn(() => 'usd'),
}));
jest.mock('../../../../selectors/networkController', () => ({
  ...jest.requireActual('../../../../selectors/networkController'),
  selectNetworkConfigurations: jest.fn(() => undefined),
}));
jest.mock('../../../../selectors/accountsController', () => ({
  ...jest.requireActual('../../../../selectors/accountsController'),
  getMemoizedInternalAccountByAddress: jest.fn(() => ({
    metadata: { name: 'Account 1' },
  })),
}));
jest.mock('../../../../util/address', () => ({
  ...jest.requireActual('../../../../util/address'),
  isHardwareAccount: jest.fn(() => false),
}));
jest.mock('../../../../util/theme', () => ({
  useAppThemeFromContext: jest.fn(() => ({
    colors: {
      success: { default: '#success' },
      error: { default: '#error' },
      icon: { default: '#icon' },
      background: { default: '#bg' },
      primary: { default: '#primary' },
    },
  })),
  mockTheme: {
    colors: {
      success: { default: '#success' },
      error: { default: '#error' },
      icon: { default: '#icon' },
      background: { default: '#bg' },
      primary: { default: '#primary' },
    },
  },
}));

type TransactionStatusUpdatedHandler = (event: {
  transactionMeta: TransactionMeta;
}) => void;
type TransactionConfirmedHandler = (transactionMeta: TransactionMeta) => void;

const mockSubscribe = jest.fn<
  void,
  [string, TransactionStatusUpdatedHandler | TransactionConfirmedHandler]
>();
const mockUnsubscribe = jest.fn<
  void,
  [string, TransactionStatusUpdatedHandler | TransactionConfirmedHandler]
>();
const mockNavigate = jest.fn();

Object.defineProperty(Engine, 'controllerMessenger', {
  value: { subscribe: mockSubscribe, unsubscribe: mockUnsubscribe },
  writable: true,
  configurable: true,
});

const mockControllerTransactions: TransactionMeta[] = [];
const mockTransactionPayData: Record<
  string,
  {
    accountOverride?: string;
    quotes?: unknown[];
    fiatPayment?: { selectedPaymentMethodId?: string };
  }
> = {};

jest.mock('../../../../selectors/transactionPayController', () => ({
  ...jest.requireActual('../../../../selectors/transactionPayController'),
  selectAccountOverrideAddressByTransactionId: (_state: unknown, id: string) =>
    mockTransactionPayData[id]?.accountOverride,
  selectTransactionPayFiatPaymentByTransactionId: (
    _state: unknown,
    id: string,
  ) => mockTransactionPayData[id]?.fiatPayment,
  selectTransactionPayRawQuotesByTransactionId: (_state: unknown, id: string) =>
    mockTransactionPayData[id]?.quotes,
}));

jest.mock('../../../../selectors/transactionController', () => ({
  selectTransactions: () => mockControllerTransactions,
  selectBatchTransactionCounts: () => ({}),
  selectTransactionMetadataById: (_state: unknown, id: string) =>
    mockControllerTransactions.find((tx) => tx.id === id),
}));

const mockUseMoneyToasts = jest.mocked(useMoneyToasts);

const TELLER_INTERFACE = new ethers.utils.Interface([
  'function deposit(address depositAsset, uint256 depositAmount, uint256 minimumMint, address referralAddress) payable returns (uint256 shares)',
  'function withdraw(address withdrawAsset, uint256 shareAmount, uint256 minimumAssets, address to) returns (uint256 assetsOut)',
]);

const MUSD_ADDRESS = '0xaca92e438df0b2401ff60da7e4337b687a2435da';

const encodeDepositData = (amountWei: bigint) =>
  TELLER_INTERFACE.encodeFunctionData('deposit', [
    MUSD_ADDRESS,
    amountWei.toString(),
    '0',
    '0x0000000000000000000000000000000000000000',
  ]);

const encodeWithdrawData = (amountWei: bigint) =>
  TELLER_INTERFACE.encodeFunctionData('withdraw', [
    MUSD_ADDRESS,
    amountWei.toString(),
    '0',
    '0x0000000000000000000000000000000000000000',
  ]);

const ERC20_TRANSFER_INTERFACE = new ethers.utils.Interface([
  'function transfer(address to, uint256 amount)',
]);

const RECIPIENT_ADDRESS = '0x1111111111111111111111111111111111111111';

const encodeTransferData = (recipient: string, amountWei: bigint = BigInt(0)) =>
  ERC20_TRANSFER_INTERFACE.encodeFunctionData('transfer', [
    recipient,
    amountWei.toString(),
  ]);

const buildTxMeta = (overrides: Partial<TransactionMeta>): TransactionMeta =>
  ({
    id: 'tx-id-1',
    chainId: '0x1',
    status: TransactionStatus.unapproved,
    type: TransactionType.moneyAccountDeposit,
    txParams: { from: '0x0', data: '0x' },
    ...overrides,
  }) as unknown as TransactionMeta;

describe('useMoneyTransactionStatus', () => {
  const mockShowToast = jest.fn();
  const mockCloseToast = jest.fn();

  const baseInProgressToast = {
    hasNoTimeout: true,
    hapticsType: NotificationMoment.Warning,
    title: 'In progress',
  };
  const baseSuccessToast = {
    hasNoTimeout: false,
    hapticsType: NotificationMoment.Success,
    title: 'Success',
  };
  const baseFailedToast = {
    hasNoTimeout: false,
    hapticsType: NotificationMoment.Error,
    title: 'Failed',
  };

  const depositInProgressFn = jest.fn<
    ReturnType<MoneyToastOptionsConfig['deposit']['inProgress']>,
    Parameters<MoneyToastOptionsConfig['deposit']['inProgress']>
  >(() => baseInProgressToast);
  const depositSuccessFn = jest.fn<
    ReturnType<MoneyToastOptionsConfig['deposit']['success']>,
    Parameters<MoneyToastOptionsConfig['deposit']['success']>
  >(() => baseSuccessToast);
  const depositFailedFn = jest.fn<
    ReturnType<MoneyToastOptionsConfig['deposit']['failed']>,
    Parameters<MoneyToastOptionsConfig['deposit']['failed']>
  >(() => baseFailedToast);
  const depositDeclinedFn = jest.fn<
    ReturnType<MoneyToastOptionsConfig['deposit']['declined']>,
    Parameters<MoneyToastOptionsConfig['deposit']['declined']>
  >(() => baseFailedToast);
  const withdrawInProgressFn = jest.fn<
    ReturnType<MoneyToastOptionsConfig['withdraw']['inProgress']>,
    Parameters<MoneyToastOptionsConfig['withdraw']['inProgress']>
  >(() => baseInProgressToast);
  const withdrawSuccessFn = jest.fn<
    ReturnType<MoneyToastOptionsConfig['withdraw']['success']>,
    Parameters<MoneyToastOptionsConfig['withdraw']['success']>
  >(() => baseSuccessToast);
  const withdrawFailedFn = jest.fn<
    ReturnType<MoneyToastOptionsConfig['withdraw']['failed']>,
    Parameters<MoneyToastOptionsConfig['withdraw']['failed']>
  >(() => baseFailedToast);
  const sendInProgressFn = jest.fn<
    ReturnType<MoneyToastOptionsConfig['send']['inProgress']>,
    Parameters<MoneyToastOptionsConfig['send']['inProgress']>
  >(() => baseInProgressToast);
  const sendSuccessFn = jest.fn<
    ReturnType<MoneyToastOptionsConfig['send']['success']>,
    Parameters<MoneyToastOptionsConfig['send']['success']>
  >(() => baseSuccessToast);
  const sendFailedFn = jest.fn<
    ReturnType<MoneyToastOptionsConfig['send']['failed']>,
    Parameters<MoneyToastOptionsConfig['send']['failed']>
  >(() => baseFailedToast);

  const moneyToastOptions: MoneyToastOptionsConfig = {
    deposit: {
      inProgress: depositInProgressFn,
      success: depositSuccessFn,
      failed: depositFailedFn,
      declined: depositDeclinedFn,
    },
    withdraw: {
      inProgress: withdrawInProgressFn,
      success: withdrawSuccessFn,
      failed: withdrawFailedFn,
    },
    send: {
      inProgress: sendInProgressFn,
      success: sendSuccessFn,
      failed: sendFailedFn,
    },
    rescue: {
      inProgress: jest.fn(() => baseInProgressToast),
      success: jest.fn(() => baseSuccessToast),
      failed: jest.fn(() => baseFailedToast),
    },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockSelectPrimaryMoneyAccount.mockReturnValue(undefined);
    jest.useFakeTimers();
    mockControllerTransactions.length = 0;
    Object.keys(mockTransactionPayData).forEach((key) => {
      delete mockTransactionPayData[key];
    });
    (isHardwareAccount as jest.Mock).mockReturnValue(false);

    Object.assign(NavigationService.navigation, { navigate: mockNavigate });
    mockUseMoneyToasts.mockReturnValue({
      showToast: mockShowToast,
      closeToast: mockCloseToast,
      MoneyToastOptions: moneyToastOptions,
    });
  });

  afterEach(() => {
    jest.clearAllMocks();
    jest.useRealTimers();
  });

  const renderAndGetHandlers = () => {
    renderHook(() => useMoneyTransactionStatus());
    const findHandler = (eventName: string) =>
      mockSubscribe.mock.calls.find(([event]) => event === eventName)?.[1];
    return {
      statusUpdatedHandler: findHandler(
        'TransactionController:transactionStatusUpdated',
      ) as TransactionStatusUpdatedHandler,
      confirmedHandler: findHandler(
        'TransactionController:transactionConfirmed',
      ) as TransactionConfirmedHandler,
    };
  };

  it('subscribes to and unsubscribes from all transaction events', () => {
    const events = [
      'TransactionController:transactionStatusUpdated',
      'TransactionController:transactionConfirmed',
    ];

    const { unmount } = renderHook(() => useMoneyTransactionStatus());

    events.forEach((event) => {
      expect(mockSubscribe).toHaveBeenCalledWith(event, expect.any(Function));
    });

    unmount();

    events.forEach((event) => {
      expect(mockUnsubscribe).toHaveBeenCalledWith(event, expect.any(Function));
    });
  });

  it('ignores non-Money Account transaction types', () => {
    const { statusUpdatedHandler } = renderAndGetHandlers();

    statusUpdatedHandler({
      transactionMeta: buildTxMeta({
        type: TransactionType.simpleSend,
        status: TransactionStatus.approved,
      }),
    });

    expect(mockShowToast).not.toHaveBeenCalled();
    expect(depositInProgressFn).not.toHaveBeenCalled();
  });

  describe('deposit lifecycle', () => {
    it('approved → in-progress toast (after deferral)', () => {
      const { statusUpdatedHandler } = renderAndGetHandlers();

      statusUpdatedHandler({
        transactionMeta: buildTxMeta({
          type: TransactionType.moneyAccountDeposit,
          status: TransactionStatus.approved,
        }),
      });

      expect(depositInProgressFn).not.toHaveBeenCalled();

      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);

      expect(depositInProgressFn).toHaveBeenCalledTimes(1);
      expect(mockShowToast).toHaveBeenCalledWith(baseInProgressToast);
    });

    it('hardware payer: approved does not show in-progress until funding legs are signed', () => {
      (isHardwareAccount as jest.Mock).mockReturnValue(true);
      const parentId = 'hw-deposit-parent';
      const fundingId = 'hw-funding-leg';
      const parent = buildTxMeta({
        id: parentId,
        type: TransactionType.moneyAccountDeposit,
        status: TransactionStatus.approved,
        requiredTransactionIds: [fundingId],
        txParams: {
          from: '0xMoneyAccount',
          data: encodeDepositData(BigInt(1)),
        },
      });
      const funding = buildTxMeta({
        id: fundingId,
        type: TransactionType.simpleSend,
        status: TransactionStatus.unapproved,
        txParams: { from: '0xLedger', data: '0x' },
      });
      mockControllerTransactions.push(parent, funding);
      mockTransactionPayData[parentId] = {
        accountOverride: '0xLedger',
        quotes: [{}],
      };

      const { statusUpdatedHandler } = renderAndGetHandlers();

      statusUpdatedHandler({ transactionMeta: parent });
      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);
      expect(depositInProgressFn).not.toHaveBeenCalled();

      funding.status = TransactionStatus.signed;
      statusUpdatedHandler({ transactionMeta: funding });
      expect(depositInProgressFn).not.toHaveBeenCalled();

      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);
      expect(depositInProgressFn).toHaveBeenCalledTimes(1);
      expect(mockShowToast).toHaveBeenCalledWith(baseInProgressToast);
    });

    it('approved → in-progress toast forwards the batch intent', () => {
      (
        getMoneyAccountDepositIntent as jest.MockedFunction<
          typeof getMoneyAccountDepositIntent
        >
      ).mockReturnValueOnce('addMusd');

      const { statusUpdatedHandler } = renderAndGetHandlers();

      statusUpdatedHandler({
        transactionMeta: buildTxMeta({
          id: 'tx-id-intent',
          type: TransactionType.moneyAccountDeposit,
          status: TransactionStatus.approved,
          batchId: '0xINTENTBATCH',
        }),
      });
      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);

      expect(getMoneyAccountDepositIntent).toHaveBeenCalledWith(
        '0xINTENTBATCH',
      );
      expect(depositInProgressFn).toHaveBeenCalledWith(
        expect.objectContaining({ intent: 'addMusd' }),
      );
    });

    it('clears the batch intent on terminal states', () => {
      const { statusUpdatedHandler, confirmedHandler } = renderAndGetHandlers();

      confirmedHandler(
        buildTxMeta({
          type: TransactionType.moneyAccountDeposit,
          status: TransactionStatus.confirmed,
          batchId: '0xBATCH_CONFIRMED',
          txParams: {
            from: '0x0',
            data: encodeDepositData(BigInt(1)),
          },
        }),
      );

      expect(clearMoneyAccountDepositIntent).toHaveBeenCalledWith(
        '0xBATCH_CONFIRMED',
      );

      statusUpdatedHandler({
        transactionMeta: buildTxMeta({
          id: 'tx-id-failed',
          type: TransactionType.moneyAccountDeposit,
          status: TransactionStatus.failed,
          batchId: '0xBATCH_FAILED',
        }),
      });

      expect(clearMoneyAccountDepositIntent).toHaveBeenCalledWith(
        '0xBATCH_FAILED',
      );

      statusUpdatedHandler({
        transactionMeta: buildTxMeta({
          id: 'tx-id-rejected',
          type: TransactionType.moneyAccountDeposit,
          status: TransactionStatus.rejected,
          batchId: '0xBATCH_REJECTED',
        }),
      });

      expect(clearMoneyAccountDepositIntent).toHaveBeenCalledWith(
        '0xBATCH_REJECTED',
      );
    });

    it('forwards intent to deposit.success on confirmed', () => {
      (
        getMoneyAccountDepositIntent as jest.MockedFunction<
          typeof getMoneyAccountDepositIntent
        >
      ).mockReturnValueOnce('addMusd');

      const { confirmedHandler } = renderAndGetHandlers();

      confirmedHandler(
        buildTxMeta({
          type: TransactionType.moneyAccountDeposit,
          status: TransactionStatus.confirmed,
          batchId: '0xBATCH_SUCCESS',
          txParams: {
            from: '0x0',
            data: encodeDepositData(BigInt(12_340_000)),
          },
        }),
      );

      expect(depositSuccessFn).toHaveBeenCalledWith(
        expect.objectContaining({ intent: 'addMusd' }),
      );
    });

    it('suppresses the success toast when the first-time deposit animation will show', () => {
      jest
        .mocked(shouldShowMoneyFirstTimeDepositAnimation)
        .mockReturnValueOnce(true);

      const { confirmedHandler } = renderAndGetHandlers();

      confirmedHandler(
        buildTxMeta({
          type: TransactionType.moneyAccountDeposit,
          status: TransactionStatus.confirmed,
          batchId: '0xBATCH_FIRST_DEPOSIT',
          txParams: {
            from: '0x0',
            data: encodeDepositData(BigInt(12_340_000)),
          },
        }),
      );

      expect(depositSuccessFn).not.toHaveBeenCalled();
      expect(mockShowToast).not.toHaveBeenCalled();
    });

    it('closes the displayed in-progress toast when the success toast is suppressed', () => {
      jest
        .mocked(shouldShowMoneyFirstTimeDepositAnimation)
        .mockReturnValueOnce(true);

      const { statusUpdatedHandler, confirmedHandler } = renderAndGetHandlers();

      statusUpdatedHandler({
        transactionMeta: buildTxMeta({
          type: TransactionType.moneyAccountDeposit,
          status: TransactionStatus.approved,
        }),
      });
      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);

      expect(mockShowToast).toHaveBeenCalledWith(baseInProgressToast);

      confirmedHandler(
        buildTxMeta({
          type: TransactionType.moneyAccountDeposit,
          status: TransactionStatus.confirmed,
          txParams: {
            from: '0x0',
            data: encodeDepositData(BigInt(12_340_000)),
          },
        }),
      );

      expect(mockCloseToast).toHaveBeenCalledTimes(1);
      expect(depositSuccessFn).not.toHaveBeenCalled();
    });

    it('does not close the toast when the in-progress toast never displayed', () => {
      jest
        .mocked(shouldShowMoneyFirstTimeDepositAnimation)
        .mockReturnValueOnce(true);

      const { statusUpdatedHandler, confirmedHandler } = renderAndGetHandlers();

      statusUpdatedHandler({
        transactionMeta: buildTxMeta({
          type: TransactionType.moneyAccountDeposit,
          status: TransactionStatus.approved,
        }),
      });

      // Confirmation arrives before the in-progress deferral elapses.
      confirmedHandler(
        buildTxMeta({
          type: TransactionType.moneyAccountDeposit,
          status: TransactionStatus.confirmed,
          txParams: {
            from: '0x0',
            data: encodeDepositData(BigInt(12_340_000)),
          },
        }),
      );

      expect(mockCloseToast).not.toHaveBeenCalled();
      expect(mockShowToast).not.toHaveBeenCalled();
    });

    it('still clears the batch intent when the success toast is suppressed', () => {
      jest
        .mocked(shouldShowMoneyFirstTimeDepositAnimation)
        .mockReturnValueOnce(true);

      const { confirmedHandler } = renderAndGetHandlers();

      confirmedHandler(
        buildTxMeta({
          type: TransactionType.moneyAccountDeposit,
          status: TransactionStatus.confirmed,
          batchId: '0xBATCH_FIRST_DEPOSIT',
          txParams: {
            from: '0x0',
            data: encodeDepositData(BigInt(12_340_000)),
          },
        }),
      );

      expect(clearMoneyAccountDepositIntent).toHaveBeenCalledWith(
        '0xBATCH_FIRST_DEPOSIT',
      );
    });

    it('shows the success toast when the animation will not show', () => {
      jest
        .mocked(shouldShowMoneyFirstTimeDepositAnimation)
        .mockReturnValueOnce(false);

      const { confirmedHandler } = renderAndGetHandlers();

      confirmedHandler(
        buildTxMeta({
          type: TransactionType.moneyAccountDeposit,
          status: TransactionStatus.confirmed,
          batchId: '0xBATCH_LATER_DEPOSIT',
          txParams: {
            from: '0x0',
            data: encodeDepositData(BigInt(12_340_000)),
          },
        }),
      );

      expect(depositSuccessFn).toHaveBeenCalledTimes(1);
      expect(mockShowToast).toHaveBeenCalledWith(baseSuccessToast);
    });

    it('forwards intent to deposit.failed on failed', () => {
      (
        getMoneyAccountDepositIntent as jest.MockedFunction<
          typeof getMoneyAccountDepositIntent
        >
      ).mockReturnValueOnce('addMusd');

      const { statusUpdatedHandler } = renderAndGetHandlers();

      statusUpdatedHandler({
        transactionMeta: buildTxMeta({
          id: 'tx-id-failed-intent',
          type: TransactionType.moneyAccountDeposit,
          status: TransactionStatus.failed,
          batchId: '0xBATCH_FAILED_INTENT',
        }),
      });

      expect(depositFailedFn).toHaveBeenCalledWith(
        expect.objectContaining({ intent: 'addMusd' }),
      );
    });

    describe('intent falls back to the transaction funding method when no batch intent is stored', () => {
      it('derives "card" from a fiat on-ramp deposit', () => {
        const { statusUpdatedHandler } = renderAndGetHandlers();

        statusUpdatedHandler({
          transactionMeta: buildTxMeta({
            id: 'tx-fiat-deposit',
            type: TransactionType.moneyAccountDeposit,
            status: TransactionStatus.approved,
            metamaskPay: { fiat: true },
          } as unknown as Partial<TransactionMeta>),
        });
        jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);

        expect(depositInProgressFn).toHaveBeenCalledWith(
          expect.objectContaining({ intent: 'card' }),
        );
      });

      it('derives "addMusd" from a deposit paid with mUSD', () => {
        const { statusUpdatedHandler } = renderAndGetHandlers();

        statusUpdatedHandler({
          transactionMeta: buildTxMeta({
            id: 'tx-musd-deposit',
            type: TransactionType.moneyAccountDeposit,
            status: TransactionStatus.approved,
            metamaskPay: { tokenAddress: MUSD_ADDRESS },
          } as unknown as Partial<TransactionMeta>),
        });
        jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);

        expect(depositInProgressFn).toHaveBeenCalledWith(
          expect.objectContaining({ intent: 'addMusd' }),
        );
      });

      it('derives "convert" from a crypto deposit with no fiat/mUSD payment', () => {
        const { statusUpdatedHandler } = renderAndGetHandlers();

        statusUpdatedHandler({
          transactionMeta: buildTxMeta({
            id: 'tx-crypto-deposit',
            type: TransactionType.moneyAccountDeposit,
            status: TransactionStatus.approved,
          }),
        });
        jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);

        expect(depositInProgressFn).toHaveBeenCalledWith(
          expect.objectContaining({ intent: 'convert' }),
        );
      });

      it('re-reads metamaskPay populated after approval instead of the stale snapshot', () => {
        const { statusUpdatedHandler } = renderAndGetHandlers();

        // `approved` fires with no payment data yet.
        const approvedMeta = buildTxMeta({
          id: 'tx-late-metamaskpay',
          type: TransactionType.moneyAccountDeposit,
          status: TransactionStatus.approved,
        });
        statusUpdatedHandler({ transactionMeta: approvedMeta });

        // Controller fills in `metamaskPay` before the deferred toast fires,
        // without another status event re-delivering the meta.
        mockControllerTransactions.push({
          ...approvedMeta,
          metamaskPay: { fiat: true },
        } as unknown as TransactionMeta);

        jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);

        expect(depositInProgressFn).toHaveBeenCalledWith(
          expect.objectContaining({ intent: 'card' }),
        );
      });
    });

    it('confirmed → success toast with decoded dollar amount', () => {
      const { confirmedHandler } = renderAndGetHandlers();

      confirmedHandler(
        buildTxMeta({
          type: TransactionType.moneyAccountDeposit,
          status: TransactionStatus.confirmed,
          txParams: {
            from: '0x0',
            data: encodeDepositData(BigInt(12_340_000)),
          },
        }),
      );

      expect(depositSuccessFn).toHaveBeenCalledTimes(1);
      const params = depositSuccessFn.mock.calls[0][0];
      expect(params.amountFiat).toBe('$12.34');
    });

    it('failed → deposit failed toast', () => {
      const { statusUpdatedHandler } = renderAndGetHandlers();

      statusUpdatedHandler({
        transactionMeta: buildTxMeta({
          type: TransactionType.moneyAccountDeposit,
          status: TransactionStatus.failed,
        }),
      });

      expect(depositFailedFn).toHaveBeenCalledTimes(1);
      expect(withdrawFailedFn).not.toHaveBeenCalled();
    });

    it('shows the declined toast for a terminal fiat order failure', () => {
      const { statusUpdatedHandler } = renderAndGetHandlers();

      statusUpdatedHandler({
        transactionMeta: buildTxMeta({
          type: TransactionType.moneyAccountDeposit,
          status: TransactionStatus.failed,
          metamaskPay: { strategy: 'fiat' },
          error: {
            name: 'Error',
            message: 'MetaMask Pay: Fiat: Fiat order failed',
          },
        }),
      });

      expect(depositDeclinedFn).toHaveBeenCalledTimes(1);
      expect(depositFailedFn).not.toHaveBeenCalled();
      expect(clearMoneyAccountDepositIntent).toHaveBeenCalled();
    });

    it('keeps the generic toast for a failed fiat deposit with another error', () => {
      const { statusUpdatedHandler } = renderAndGetHandlers();

      statusUpdatedHandler({
        transactionMeta: buildTxMeta({
          type: TransactionType.moneyAccountDeposit,
          status: TransactionStatus.failed,
          metamaskPay: { strategy: 'fiat' },
          error: {
            name: 'Error',
            message: 'MetaMask Pay: Fiat: Fiat order polling timed out',
          },
        }),
      });

      expect(depositDeclinedFn).not.toHaveBeenCalled();
      expect(depositFailedFn).toHaveBeenCalledTimes(1);
    });

    it('shows the declined toast for a failed Pro subscription top-up', () => {
      const { statusUpdatedHandler } = renderAndGetHandlers();

      statusUpdatedHandler({
        transactionMeta: buildTxMeta({
          type: TransactionType.batch,
          status: TransactionStatus.failed,
          nestedTransactions: [
            { type: TransactionType.membershipSubscription },
          ],
          metamaskPay: { strategy: 'fiat' },
          error: {
            name: 'Error',
            message: 'MetaMask Pay: Fiat: Fiat order failed',
          },
        }),
      });

      expect(depositDeclinedFn).toHaveBeenCalledWith({ onPress: undefined });
      expect(depositFailedFn).not.toHaveBeenCalled();
      expect(withdrawFailedFn).not.toHaveBeenCalled();
    });

    it('shows the add-funds toast for another Pro subscription top-up failure', () => {
      const { statusUpdatedHandler } = renderAndGetHandlers();

      statusUpdatedHandler({
        transactionMeta: buildTxMeta({
          type: TransactionType.batch,
          status: TransactionStatus.failed,
          nestedTransactions: [
            { type: TransactionType.membershipSubscription },
          ],
          error: {
            name: 'Error',
            message: 'MetaMask Pay: Fiat: Fiat order polling timed out',
          },
        }),
      });

      expect(depositDeclinedFn).not.toHaveBeenCalled();
      expect(depositFailedFn).toHaveBeenCalledWith({
        intent: 'addMusd',
        onPress: undefined,
      });
    });

    it('does not add a Money in-progress toast for an approved top-up', () => {
      const { statusUpdatedHandler } = renderAndGetHandlers();

      statusUpdatedHandler({
        transactionMeta: buildTxMeta({
          type: TransactionType.batch,
          status: TransactionStatus.approved,
          nestedTransactions: [
            { type: TransactionType.membershipSubscription },
          ],
        }),
      });

      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);

      expect(depositInProgressFn).not.toHaveBeenCalled();
      expect(mockShowToast).not.toHaveBeenCalled();
    });

    it.each([
      ['dropped', TransactionStatus.dropped],
      ['cancelled', TransactionStatus.cancelled],
    ])('statusUpdated with %s → deposit failed toast', (_label, status) => {
      const { statusUpdatedHandler } = renderAndGetHandlers();

      statusUpdatedHandler({
        transactionMeta: buildTxMeta({
          type: TransactionType.moneyAccountDeposit,
          status,
        }),
      });

      expect(depositFailedFn).toHaveBeenCalledTimes(1);
    });

    it('rejected → no toast (user backed out of confirmation)', () => {
      const { statusUpdatedHandler } = renderAndGetHandlers();

      statusUpdatedHandler({
        transactionMeta: buildTxMeta({
          type: TransactionType.moneyAccountDeposit,
          status: TransactionStatus.rejected,
        }),
      });

      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);

      expect(depositFailedFn).not.toHaveBeenCalled();
      expect(depositInProgressFn).not.toHaveBeenCalled();
      expect(mockShowToast).not.toHaveBeenCalled();
    });

    it('approved → rejected before delay → no toast and pending in-progress cleared', () => {
      const { statusUpdatedHandler } = renderAndGetHandlers();

      const tx = buildTxMeta({
        type: TransactionType.moneyAccountDeposit,
        status: TransactionStatus.approved,
      });
      statusUpdatedHandler({ transactionMeta: tx });
      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS - 1);
      statusUpdatedHandler({
        transactionMeta: { ...tx, status: TransactionStatus.rejected },
      });
      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);

      expect(depositInProgressFn).not.toHaveBeenCalled();
      expect(depositFailedFn).not.toHaveBeenCalled();
      expect(mockShowToast).not.toHaveBeenCalled();
    });
  });

  describe('MPC Money account 2-step verification', () => {
    const MPC_ADDRESS = '0x3be95e6b8af3c8bb3bb24177a4721de27ef479c6';
    const originalContext = Engine.context;

    const buildMpcWithdraw = (status: TransactionStatus) =>
      buildTxMeta({
        type: TransactionType.moneyAccountWithdraw,
        status,
        txParams: { from: MPC_ADDRESS, data: '0x' },
      });

    const startVerification = (
      result: Promise<unknown>,
      operation = 'money.mpcSign',
    ) => {
      mockActiveMfaFlow = { result, reason: { operation } };
      mockMfaFlowListeners.forEach((listener) => listener());
    };

    beforeEach(() => {
      mockActiveMfaFlow = undefined;
      Object.defineProperty(Engine, 'context', {
        value: {
          KeyringController: {
            state: {
              keyrings: [
                { type: KeyringTypes.mpcMoney, accounts: [MPC_ADDRESS] },
              ],
            },
          },
        },
        writable: true,
        configurable: true,
      });
    });

    afterEach(() => {
      Object.defineProperty(Engine, 'context', {
        value: originalContext,
        writable: true,
        configurable: true,
      });
    });

    it('shows in-progress only after verification succeeds', async () => {
      const { statusUpdatedHandler } = renderAndGetHandlers();
      const approved = buildMpcWithdraw(TransactionStatus.approved);
      mockControllerTransactions.push(approved);

      statusUpdatedHandler({ transactionMeta: approved });
      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);
      expect(withdrawInProgressFn).not.toHaveBeenCalled();

      startVerification(Promise.resolve({}));
      await Promise.resolve();
      await Promise.resolve();
      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);

      expect(withdrawInProgressFn).toHaveBeenCalledTimes(1);
    });

    it('ignores verifications other than signing', async () => {
      const { statusUpdatedHandler } = renderAndGetHandlers();
      const approved = buildMpcWithdraw(TransactionStatus.approved);
      mockControllerTransactions.push(approved);

      statusUpdatedHandler({ transactionMeta: approved });
      startVerification(Promise.resolve({}), 'money.mpcRestore');
      await Promise.resolve();
      await Promise.resolve();
      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);

      expect(withdrawInProgressFn).not.toHaveBeenCalled();
    });

    it('does not show in-progress when verification is cancelled', async () => {
      const { statusUpdatedHandler } = renderAndGetHandlers();
      const approved = buildMpcWithdraw(TransactionStatus.approved);
      mockControllerTransactions.push(approved);

      statusUpdatedHandler({ transactionMeta: approved });
      startVerification(Promise.reject(new Error('flow_cancelled')));
      await Promise.resolve();
      await Promise.resolve();
      statusUpdatedHandler({
        transactionMeta: buildMpcWithdraw(TransactionStatus.failed),
      });
      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);

      expect(withdrawInProgressFn).not.toHaveBeenCalled();
      expect(withdrawFailedFn).toHaveBeenCalledTimes(1);
    });

    it('shows no failure toast when the user declines verification', () => {
      const { statusUpdatedHandler } = renderAndGetHandlers();

      statusUpdatedHandler({
        transactionMeta: buildMpcWithdraw(TransactionStatus.approved),
      });
      statusUpdatedHandler({
        transactionMeta: {
          ...buildMpcWithdraw(TransactionStatus.failed),
          error: {
            name: 'Error',
            message:
              'Gas Station 7702: Keyring Controller signTypedMessage: User rejected the request.',
          },
        },
      });
      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);

      expect(withdrawInProgressFn).not.toHaveBeenCalled();
      expect(withdrawFailedFn).not.toHaveBeenCalled();
      expect(mockShowToast).not.toHaveBeenCalled();
    });

    it('waits for verification when the Money account pays for a Predict deposit', async () => {
      mockSelectPrimaryMoneyAccount.mockReturnValue({ address: MPC_ADDRESS });
      const { statusUpdatedHandler } = renderAndGetHandlers();
      const approved = buildTxMeta({
        id: 'predict-tx-1',
        type: TransactionType.predictDeposit,
        status: TransactionStatus.approved,
        metamaskPay: {
          tokenAddress: MUSD_ADDRESS,
          chainId: CHAIN_IDS.MONAD,
          targetFiat: '1',
          totalFiat: '1.04',
        },
      } as unknown as Partial<TransactionMeta>);
      mockControllerTransactions.push(approved);

      statusUpdatedHandler({ transactionMeta: approved });
      statusUpdatedHandler({
        transactionMeta: { ...approved, status: TransactionStatus.signed },
      });
      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);
      expect(sendInProgressFn).not.toHaveBeenCalled();

      mockControllerTransactions[0] = {
        ...approved,
        status: TransactionStatus.signed,
      };
      startVerification(Promise.resolve({}));
      await Promise.resolve();
      await Promise.resolve();
      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);

      expect(sendInProgressFn).toHaveBeenCalledTimes(1);
    });

    it('shows in-progress at submitted when no verification runs', () => {
      const { statusUpdatedHandler } = renderAndGetHandlers();

      statusUpdatedHandler({
        transactionMeta: buildMpcWithdraw(TransactionStatus.approved),
      });
      statusUpdatedHandler({
        transactionMeta: buildMpcWithdraw(TransactionStatus.submitted),
      });
      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);

      expect(withdrawInProgressFn).toHaveBeenCalledTimes(1);
    });
  });

  describe('withdraw lifecycle', () => {
    it('approved → in-progress toast (withdraw namespace, after deferral)', () => {
      const { statusUpdatedHandler } = renderAndGetHandlers();

      statusUpdatedHandler({
        transactionMeta: buildTxMeta({
          type: TransactionType.moneyAccountWithdraw,
          status: TransactionStatus.approved,
        }),
      });

      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);

      expect(withdrawInProgressFn).toHaveBeenCalledTimes(1);
      expect(depositInProgressFn).not.toHaveBeenCalled();
    });

    it('confirmed → success toast resolves destination from the nested transfer recipient', () => {
      const { confirmedHandler } = renderAndGetHandlers();

      confirmedHandler(
        buildTxMeta({
          type: TransactionType.moneyAccountWithdraw,
          status: TransactionStatus.confirmed,
          txParams: {
            from: '0x0',
            data: encodeWithdrawData(BigInt(50_000_000)),
          },
          nestedTransactions: [
            {
              type: TransactionType.tokenMethodTransfer,
              data: encodeTransferData(RECIPIENT_ADDRESS, BigInt(50_000_000)),
            },
          ],
        } as unknown as Partial<TransactionMeta>),
      );

      expect(withdrawSuccessFn).toHaveBeenCalledTimes(1);
      const params = withdrawSuccessFn.mock.calls[0][0];
      expect(params.amountFiat).toContain('50.00');
      expect(params.destination).toBe('Account 1');
      expect(getMemoizedInternalAccountByAddress).toHaveBeenCalledWith(
        expect.anything(),
        expect.stringMatching(/^0x1111/i),
      );
    });

    it('confirmed → success amount is the transfer amount, not the teller share amount', () => {
      const { confirmedHandler } = renderAndGetHandlers();

      confirmedHandler(
        buildTxMeta({
          type: TransactionType.moneyAccountWithdraw,
          status: TransactionStatus.confirmed,
          txParams: {
            from: '0x0',
            // Share amount for $2.00 at a vault rate of ~1.005 — decoding this
            // param is the bug that showed "$1.99" for a $2.00 send.
            data: encodeWithdrawData(BigInt(1_990_050)),
          },
          nestedTransactions: [
            {
              type: TransactionType.tokenMethodTransfer,
              data: encodeTransferData(RECIPIENT_ADDRESS, BigInt(2_000_000)),
            },
          ],
        } as unknown as Partial<TransactionMeta>),
      );

      expect(withdrawSuccessFn).toHaveBeenCalledTimes(1);
      expect(withdrawSuccessFn.mock.calls[0][0].amountFiat).toBe('$2.00');
    });

    it('falls back to a shortened address when the recipient is not an internal account', () => {
      jest
        .mocked(getMemoizedInternalAccountByAddress)
        .mockReturnValueOnce(undefined);

      const { confirmedHandler } = renderAndGetHandlers();

      confirmedHandler(
        buildTxMeta({
          type: TransactionType.moneyAccountWithdraw,
          status: TransactionStatus.confirmed,
          txParams: {
            from: '0x0',
            data: encodeWithdrawData(BigInt(10_000_000)),
          },
          nestedTransactions: [
            {
              type: TransactionType.tokenMethodTransfer,
              data: encodeTransferData(RECIPIENT_ADDRESS),
            },
          ],
        } as unknown as Partial<TransactionMeta>),
      );

      expect(withdrawSuccessFn).toHaveBeenCalledTimes(1);
      const destination = withdrawSuccessFn.mock.calls[0][0].destination ?? '';
      expect(destination).toMatch(/^0x[0-9a-fA-F]+\.{3}[0-9a-fA-F]+$/);
    });

    it('falls back to "your account" when the recipient is an internal account with a blank name', () => {
      jest.mocked(getMemoizedInternalAccountByAddress).mockReturnValueOnce({
        metadata: { name: '   ' },
      } as unknown as ReturnType<typeof getMemoizedInternalAccountByAddress>);

      const { confirmedHandler } = renderAndGetHandlers();

      confirmedHandler(
        buildTxMeta({
          type: TransactionType.moneyAccountWithdraw,
          status: TransactionStatus.confirmed,
          txParams: {
            from: '0x0',
            data: encodeWithdrawData(BigInt(10_000_000)),
          },
          nestedTransactions: [
            {
              type: TransactionType.tokenMethodTransfer,
              data: encodeTransferData(RECIPIENT_ADDRESS),
            },
          ],
        } as unknown as Partial<TransactionMeta>),
      );

      expect(withdrawSuccessFn).toHaveBeenCalledTimes(1);
      expect(withdrawSuccessFn.mock.calls[0][0].destination).toBe(
        'your account',
      );
    });

    it('prefers the account group name over the internal account name', () => {
      jest.mocked(getMemoizedInternalAccountByAddress).mockReturnValueOnce({
        id: 'acc-1',
        metadata: { name: 'Account 1' },
      } as unknown as ReturnType<typeof getMemoizedInternalAccountByAddress>);
      jest.mocked(selectAccountToGroupMap).mockReturnValueOnce({
        'acc-1': { metadata: { name: 'My savings' } },
      } as unknown as ReturnType<typeof selectAccountToGroupMap>);

      const { confirmedHandler } = renderAndGetHandlers();

      confirmedHandler(
        buildTxMeta({
          type: TransactionType.moneyAccountWithdraw,
          status: TransactionStatus.confirmed,
          txParams: {
            from: '0x0',
            data: encodeWithdrawData(BigInt(10_000_000)),
          },
          nestedTransactions: [
            {
              type: TransactionType.tokenMethodTransfer,
              data: encodeTransferData(RECIPIENT_ADDRESS),
            },
          ],
        } as unknown as Partial<TransactionMeta>),
      );

      expect(withdrawSuccessFn).toHaveBeenCalledTimes(1);
      expect(withdrawSuccessFn.mock.calls[0][0].destination).toBe('My savings');
    });

    it('falls back to the internal account name when no account group is found', () => {
      jest.mocked(getMemoizedInternalAccountByAddress).mockReturnValueOnce({
        id: 'acc-1',
        metadata: { name: 'Account 1' },
      } as unknown as ReturnType<typeof getMemoizedInternalAccountByAddress>);
      jest.mocked(selectAccountToGroupMap).mockReturnValueOnce({});

      const { confirmedHandler } = renderAndGetHandlers();

      confirmedHandler(
        buildTxMeta({
          type: TransactionType.moneyAccountWithdraw,
          status: TransactionStatus.confirmed,
          txParams: {
            from: '0x0',
            data: encodeWithdrawData(BigInt(10_000_000)),
          },
          nestedTransactions: [
            {
              type: TransactionType.tokenMethodTransfer,
              data: encodeTransferData(RECIPIENT_ADDRESS),
            },
          ],
        } as unknown as Partial<TransactionMeta>),
      );

      expect(withdrawSuccessFn).toHaveBeenCalledTimes(1);
      expect(withdrawSuccessFn.mock.calls[0][0].destination).toBe('Account 1');
    });

    it('falls back to "your account" when both group and internal names are blank', () => {
      jest.mocked(getMemoizedInternalAccountByAddress).mockReturnValueOnce({
        id: 'acc-1',
        metadata: { name: '' },
      } as unknown as ReturnType<typeof getMemoizedInternalAccountByAddress>);
      jest.mocked(selectAccountToGroupMap).mockReturnValueOnce({
        'acc-1': { metadata: { name: '  ' } },
      } as unknown as ReturnType<typeof selectAccountToGroupMap>);

      const { confirmedHandler } = renderAndGetHandlers();

      confirmedHandler(
        buildTxMeta({
          type: TransactionType.moneyAccountWithdraw,
          status: TransactionStatus.confirmed,
          txParams: {
            from: '0x0',
            data: encodeWithdrawData(BigInt(10_000_000)),
          },
          nestedTransactions: [
            {
              type: TransactionType.tokenMethodTransfer,
              data: encodeTransferData(RECIPIENT_ADDRESS),
            },
          ],
        } as unknown as Partial<TransactionMeta>),
      );

      expect(withdrawSuccessFn).toHaveBeenCalledTimes(1);
      expect(withdrawSuccessFn.mock.calls[0][0].destination).toBe(
        'your account',
      );
    });

    it('falls back to "your account" with no amount when the nested transfer tx is absent', () => {
      const { confirmedHandler } = renderAndGetHandlers();

      confirmedHandler(
        buildTxMeta({
          type: TransactionType.moneyAccountWithdraw,
          status: TransactionStatus.confirmed,
          txParams: {
            from: '0x0',
            data: encodeWithdrawData(BigInt(1_000_000)),
          },
        }),
      );

      expect(withdrawSuccessFn).toHaveBeenCalledTimes(1);
      expect(withdrawSuccessFn.mock.calls[0][0].destination).toBe(
        'your account',
      );
      expect(withdrawSuccessFn.mock.calls[0][0].amountFiat).toBeUndefined();
    });

    it('falls back to "your account" when the transfer keeps the mUSD on the money account', () => {
      const moneyAccount = '0x2222222222222222222222222222222222222222';
      const { confirmedHandler } = renderAndGetHandlers();

      confirmedHandler(
        buildTxMeta({
          type: TransactionType.moneyAccountWithdraw,
          status: TransactionStatus.confirmed,
          txParams: {
            from: moneyAccount,
            data: encodeWithdrawData(BigInt(5_000_000)),
          },
          nestedTransactions: [
            {
              type: TransactionType.tokenMethodTransfer,
              data: encodeTransferData(moneyAccount, BigInt(5_000_000)),
            },
          ],
        } as unknown as Partial<TransactionMeta>),
      );

      expect(withdrawSuccessFn).toHaveBeenCalledTimes(1);
      expect(withdrawSuccessFn.mock.calls[0][0].destination).toBe(
        'your account',
      );
    });

    it('failed → withdraw failed toast', () => {
      const { statusUpdatedHandler } = renderAndGetHandlers();

      statusUpdatedHandler({
        transactionMeta: buildTxMeta({
          type: TransactionType.moneyAccountWithdraw,
          status: TransactionStatus.failed,
        }),
      });

      expect(withdrawFailedFn).toHaveBeenCalledTimes(1);
      expect(depositFailedFn).not.toHaveBeenCalled();
    });
  });

  describe('perps/predict send lifecycle', () => {
    const buildSendTxMeta = (
      type: TransactionType,
      overrides: Partial<TransactionMeta> = {},
    ): TransactionMeta =>
      buildTxMeta({
        id: 'send-tx-1',
        type,
        metamaskPay: {
          tokenAddress: MUSD_ADDRESS,
          chainId: CHAIN_IDS.MONAD,
          targetFiat: '100',
          totalFiat: '106',
        },
        ...overrides,
      } as unknown as Partial<TransactionMeta>);

    it('approved → send in-progress toast (after deferral), not deposit/withdraw', () => {
      const { statusUpdatedHandler } = renderAndGetHandlers();

      statusUpdatedHandler({
        transactionMeta: buildSendTxMeta(TransactionType.perpsDeposit, {
          status: TransactionStatus.approved,
        }),
      });

      expect(sendInProgressFn).not.toHaveBeenCalled();

      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);

      expect(sendInProgressFn).toHaveBeenCalledTimes(1);
      expect(depositInProgressFn).not.toHaveBeenCalled();
      expect(withdrawInProgressFn).not.toHaveBeenCalled();
    });

    it('confirmed → send success toast uses targetFiat (amount received), not totalFiat (amount + fee), with "Perps" destination', () => {
      const { confirmedHandler } = renderAndGetHandlers();

      confirmedHandler(
        buildSendTxMeta(TransactionType.perpsDeposit, {
          status: TransactionStatus.confirmed,
        }),
      );

      expect(sendSuccessFn).toHaveBeenCalledTimes(1);
      const params = sendSuccessFn.mock.calls[0][0];
      expect(params.amountFiat).toContain('100');
      expect(params.amountFiat).not.toContain('106');
      expect(params.destination).toBe('Perps');
      expect(depositSuccessFn).not.toHaveBeenCalled();
      expect(withdrawSuccessFn).not.toHaveBeenCalled();
    });

    it('confirmed predict deposit → "Predict" destination', () => {
      const { confirmedHandler } = renderAndGetHandlers();

      confirmedHandler(
        buildSendTxMeta(TransactionType.predictDeposit, {
          status: TransactionStatus.confirmed,
        }),
      );

      expect(sendSuccessFn).toHaveBeenCalledTimes(1);
      expect(sendSuccessFn.mock.calls[0][0].destination).toBe('Predict');
    });

    it('confirmed with missing/zero fiat → success without amount', () => {
      const { confirmedHandler } = renderAndGetHandlers();

      confirmedHandler(
        buildSendTxMeta(TransactionType.perpsDeposit, {
          status: TransactionStatus.confirmed,
          metamaskPay: {
            tokenAddress: MUSD_ADDRESS,
            chainId: CHAIN_IDS.MONAD,
            targetFiat: '0',
          },
        } as unknown as Partial<TransactionMeta>),
      );

      expect(sendSuccessFn).toHaveBeenCalledTimes(1);
      expect(sendSuccessFn.mock.calls[0][0].amountFiat).toBeUndefined();
    });

    it('confirmed with missing targetFiat → success without amount, never falls back to totalFiat', () => {
      const { confirmedHandler } = renderAndGetHandlers();

      confirmedHandler(
        buildSendTxMeta(TransactionType.perpsDeposit, {
          status: TransactionStatus.confirmed,
          metamaskPay: {
            tokenAddress: MUSD_ADDRESS,
            chainId: CHAIN_IDS.MONAD,
            totalFiat: '106',
          },
        } as unknown as Partial<TransactionMeta>),
      );

      expect(sendSuccessFn).toHaveBeenCalledTimes(1);
      expect(sendSuccessFn.mock.calls[0][0].amountFiat).toBeUndefined();
    });

    it.each([
      ['failed', TransactionStatus.failed],
      ['dropped', TransactionStatus.dropped],
      ['cancelled', TransactionStatus.cancelled],
    ])('statusUpdated with %s → send failed toast', (_label, status) => {
      const { statusUpdatedHandler } = renderAndGetHandlers();

      statusUpdatedHandler({
        transactionMeta: buildSendTxMeta(TransactionType.perpsDeposit, {
          status,
        }),
      });

      expect(sendFailedFn).toHaveBeenCalledTimes(1);
      expect(depositFailedFn).not.toHaveBeenCalled();
      expect(withdrawFailedFn).not.toHaveBeenCalled();
      expect(clearMoneyAccountDepositIntent).not.toHaveBeenCalled();
    });

    it('ignores a perps deposit not funded with mUSD on the Money chain', () => {
      const { statusUpdatedHandler } = renderAndGetHandlers();

      statusUpdatedHandler({
        transactionMeta: buildTxMeta({
          id: 'send-tx-other',
          type: TransactionType.perpsDeposit,
          status: TransactionStatus.approved,
          metamaskPay: {
            tokenAddress: MUSD_ADDRESS,
            chainId: '0x1',
            totalFiat: '100',
          },
        } as unknown as Partial<TransactionMeta>),
      });
      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);

      expect(sendInProgressFn).not.toHaveBeenCalled();
      expect(mockShowToast).not.toHaveBeenCalled();
    });
  });

  describe('perps/predict receive (money withdraw) lifecycle', () => {
    const buildReceiveTxMeta = (
      type: TransactionType,
      overrides: Partial<TransactionMeta> = {},
    ): TransactionMeta =>
      buildTxMeta({
        id: 'receive-tx-1',
        type,
        metamaskPay: {
          tokenAddress: MUSD_ADDRESS,
          chainId: CHAIN_IDS.MONAD,
          isPostQuote: true,
          targetFiat: '50',
        },
        ...overrides,
      } as unknown as Partial<TransactionMeta>);

    it('confirmed → deposit success toast with fiat amount and addMusd intent', () => {
      const { confirmedHandler } = renderAndGetHandlers();

      confirmedHandler(
        buildReceiveTxMeta(TransactionType.perpsWithdraw, {
          status: TransactionStatus.confirmed,
        }),
      );

      expect(depositSuccessFn).toHaveBeenCalledTimes(1);
      const params = depositSuccessFn.mock.calls[0][0];
      expect(params.intent).toBe('addMusd');
      expect(params.amountFiat).toContain('50');
      expect(withdrawSuccessFn).not.toHaveBeenCalled();
      expect(sendSuccessFn).not.toHaveBeenCalled();
    });

    it('confirmed with invalid targetFiat → success without amount', () => {
      const { confirmedHandler } = renderAndGetHandlers();

      confirmedHandler(
        buildReceiveTxMeta(TransactionType.perpsWithdraw, {
          status: TransactionStatus.confirmed,
          metamaskPay: {
            tokenAddress: MUSD_ADDRESS,
            chainId: CHAIN_IDS.MONAD,
            isPostQuote: true,
            targetFiat: 'not-a-number',
          },
        } as unknown as Partial<TransactionMeta>),
      );

      expect(depositSuccessFn).toHaveBeenCalledTimes(1);
      expect(depositSuccessFn.mock.calls[0][0].amountFiat).toBeUndefined();
      expect(depositSuccessFn.mock.calls[0][0].intent).toBe('addMusd');
    });

    it('does not fire in-progress or failed money toasts for a receive (those stay native)', () => {
      const { statusUpdatedHandler } = renderAndGetHandlers();

      statusUpdatedHandler({
        transactionMeta: buildReceiveTxMeta(TransactionType.perpsWithdraw, {
          status: TransactionStatus.approved,
        }),
      });
      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);

      statusUpdatedHandler({
        transactionMeta: buildReceiveTxMeta(TransactionType.perpsWithdraw, {
          id: 'receive-tx-failed',
          status: TransactionStatus.failed,
        }),
      });

      expect(withdrawInProgressFn).not.toHaveBeenCalled();
      expect(depositInProgressFn).not.toHaveBeenCalled();
      expect(sendInProgressFn).not.toHaveBeenCalled();
      expect(withdrawFailedFn).not.toHaveBeenCalled();
      expect(depositFailedFn).not.toHaveBeenCalled();
      expect(sendFailedFn).not.toHaveBeenCalled();
      expect(mockShowToast).not.toHaveBeenCalled();
    });

    it('ignores a perps withdraw not landing as mUSD on the Money chain', () => {
      const { confirmedHandler } = renderAndGetHandlers();

      confirmedHandler(
        buildTxMeta({
          id: 'receive-tx-other',
          type: TransactionType.perpsWithdraw,
          status: TransactionStatus.confirmed,
          metamaskPay: {
            tokenAddress: MUSD_ADDRESS,
            chainId: '0x1',
            isPostQuote: true,
            targetFiat: '50',
          },
        } as unknown as Partial<TransactionMeta>),
      );

      expect(depositSuccessFn).not.toHaveBeenCalled();
      expect(mockShowToast).not.toHaveBeenCalled();
    });
  });

  describe('tap-to-navigate onPress', () => {
    const buildNavSendTxMeta = (
      overrides: Partial<TransactionMeta> = {},
    ): TransactionMeta =>
      buildTxMeta({
        id: 'nav-send-tx',
        type: TransactionType.perpsDeposit,
        metamaskPay: {
          tokenAddress: MUSD_ADDRESS,
          chainId: CHAIN_IDS.MONAD,
          targetFiat: '100',
        },
        ...overrides,
      } as unknown as Partial<TransactionMeta>);

    it('deposit approved → in-progress onPress navigates to Money transaction details with the tx id', () => {
      const { statusUpdatedHandler } = renderAndGetHandlers();

      statusUpdatedHandler({
        transactionMeta: buildTxMeta({
          id: 'nav-deposit-approved',
          type: TransactionType.moneyAccountDeposit,
          status: TransactionStatus.approved,
        }),
      });
      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);
      const params = depositInProgressFn.mock.calls[0][0];
      expect(params?.onPress).toEqual(expect.any(Function));
      params?.onPress?.();

      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.MONEY.TRANSACTION_DETAILS,
        { transactionId: 'nav-deposit-approved' },
      );
    });

    it('deposit failed → failed onPress navigates to Money transaction details with the tx id', () => {
      const { statusUpdatedHandler } = renderAndGetHandlers();

      statusUpdatedHandler({
        transactionMeta: buildTxMeta({
          id: 'nav-deposit-failed',
          type: TransactionType.moneyAccountDeposit,
          status: TransactionStatus.failed,
        }),
      });
      const params = depositFailedFn.mock.calls[0][0];
      expect(params?.onPress).toEqual(expect.any(Function));
      params?.onPress?.();

      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.MONEY.TRANSACTION_DETAILS,
        { transactionId: 'nav-deposit-failed' },
      );
    });

    it('deposit confirmed → success onPress navigates to Money transaction details with the tx id', () => {
      const { confirmedHandler } = renderAndGetHandlers();

      confirmedHandler(
        buildTxMeta({
          id: 'nav-deposit-confirmed',
          type: TransactionType.moneyAccountDeposit,
          status: TransactionStatus.confirmed,
          txParams: {
            from: '0x0',
            data: encodeDepositData(BigInt(1_000_000)),
          },
        }),
      );
      const params = depositSuccessFn.mock.calls[0][0];
      expect(params?.onPress).toEqual(expect.any(Function));
      params?.onPress?.();

      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.MONEY.TRANSACTION_DETAILS,
        { transactionId: 'nav-deposit-confirmed' },
      );
    });

    it('perps receive confirmed → deposit success onPress navigates to Money transaction details with the tx id', () => {
      const { confirmedHandler } = renderAndGetHandlers();

      confirmedHandler(
        buildTxMeta({
          id: 'nav-receive-confirmed',
          type: TransactionType.perpsWithdraw,
          status: TransactionStatus.confirmed,
          metamaskPay: {
            tokenAddress: MUSD_ADDRESS,
            chainId: CHAIN_IDS.MONAD,
            isPostQuote: true,
            targetFiat: '50',
          },
        } as unknown as Partial<TransactionMeta>),
      );
      const params = depositSuccessFn.mock.calls[0][0];
      expect(params?.onPress).toEqual(expect.any(Function));
      params?.onPress?.();

      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.MONEY.TRANSACTION_DETAILS,
        { transactionId: 'nav-receive-confirmed' },
      );
    });

    it('send approved → in-progress onPress navigates to Money transaction details with the tx id', () => {
      const { statusUpdatedHandler } = renderAndGetHandlers();

      statusUpdatedHandler({
        transactionMeta: buildNavSendTxMeta({
          id: 'nav-send-approved',
          status: TransactionStatus.approved,
        }),
      });
      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);
      const params = sendInProgressFn.mock.calls[0][0];
      expect(params?.onPress).toEqual(expect.any(Function));
      params?.onPress?.();

      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.MONEY.TRANSACTION_DETAILS,
        { transactionId: 'nav-send-approved' },
      );
    });

    it('send failed → failed onPress navigates to Money transaction details with the tx id', () => {
      const { statusUpdatedHandler } = renderAndGetHandlers();

      statusUpdatedHandler({
        transactionMeta: buildNavSendTxMeta({
          id: 'nav-send-failed',
          status: TransactionStatus.failed,
        }),
      });
      const params = sendFailedFn.mock.calls[0][0];
      expect(params?.onPress).toEqual(expect.any(Function));
      params?.onPress?.();

      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.MONEY.TRANSACTION_DETAILS,
        { transactionId: 'nav-send-failed' },
      );
    });

    it('send confirmed → success onPress navigates to Money transaction details with the tx id', () => {
      const { confirmedHandler } = renderAndGetHandlers();

      confirmedHandler(
        buildNavSendTxMeta({
          id: 'nav-send-confirmed',
          status: TransactionStatus.confirmed,
        }),
      );
      const params = sendSuccessFn.mock.calls[0][0];
      expect(params?.onPress).toEqual(expect.any(Function));
      params?.onPress?.();

      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.MONEY.TRANSACTION_DETAILS,
        { transactionId: 'nav-send-confirmed' },
      );
    });

    it('withdraw confirmed → success params carry no onPress', () => {
      const { confirmedHandler } = renderAndGetHandlers();

      confirmedHandler(
        buildTxMeta({
          id: 'nav-withdraw-confirmed',
          type: TransactionType.moneyAccountWithdraw,
          status: TransactionStatus.confirmed,
          txParams: {
            from: '0x0',
            data: encodeWithdrawData(BigInt(1_000_000)),
          },
        }),
      );

      expect(withdrawSuccessFn).toHaveBeenCalledTimes(1);
      expect(withdrawSuccessFn.mock.calls[0][0]).not.toHaveProperty('onPress');
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('withdraw failed → failed builder receives no onPress', () => {
      const { statusUpdatedHandler } = renderAndGetHandlers();

      statusUpdatedHandler({
        transactionMeta: buildTxMeta({
          id: 'nav-withdraw-failed',
          type: TransactionType.moneyAccountWithdraw,
          status: TransactionStatus.failed,
        }),
      });

      expect(withdrawFailedFn).toHaveBeenCalledTimes(1);
      expect(withdrawFailedFn).toHaveBeenCalledWith();
      expect(mockNavigate).not.toHaveBeenCalled();
    });
  });

  describe('dedup + cleanup', () => {
    it('does not fire the same status+id toast twice', () => {
      const { statusUpdatedHandler } = renderAndGetHandlers();

      const event = {
        transactionMeta: buildTxMeta({
          type: TransactionType.moneyAccountDeposit,
          status: TransactionStatus.approved,
        }),
      };
      statusUpdatedHandler(event);
      statusUpdatedHandler(event);

      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);

      expect(depositInProgressFn).toHaveBeenCalledTimes(1);
    });

    it('allows the same id+status after the cleanup delay', () => {
      const { statusUpdatedHandler } = renderAndGetHandlers();

      const failedEvent = {
        transactionMeta: buildTxMeta({
          type: TransactionType.moneyAccountDeposit,
          status: TransactionStatus.failed,
        }),
      };
      statusUpdatedHandler(failedEvent);
      expect(depositFailedFn).toHaveBeenCalledTimes(1);

      jest.advanceTimersByTime(TOAST_TRACKING_CLEANUP_DELAY_MS + 1);

      statusUpdatedHandler(failedEvent);
      expect(depositFailedFn).toHaveBeenCalledTimes(2);
    });

    it('ignores transactionConfirmed events with non-confirmed status', () => {
      const { confirmedHandler } = renderAndGetHandlers();

      confirmedHandler(
        buildTxMeta({
          type: TransactionType.moneyAccountDeposit,
          status: TransactionStatus.failed,
        }),
      );

      expect(depositSuccessFn).not.toHaveBeenCalled();
    });
  });

  describe('formatMusdAmountForToast', () => {
    it('formats the decoded mUSD amount as US dollars', () => {
      expect(formatMusdAmountForToast(BigInt(1_000_000))).toBe('$1.00');
      expect(formatMusdAmountForToast(BigInt(123_456))).toBe('$0.12');
      expect(formatMusdAmountForToast(BigInt(5_000_000))).toBe('$5.00');
    });
  });

  describe('USD formatting regardless of preferred currency', () => {
    beforeEach(() => {
      jest.mocked(selectCurrentCurrency).mockReturnValue('EUR');
    });

    afterEach(() => {
      jest.mocked(selectCurrentCurrency).mockReturnValue('usd');
    });

    it('confirmed deposit → success amount is dollar-formatted when the preferred currency is EUR', () => {
      const { confirmedHandler } = renderAndGetHandlers();

      confirmedHandler(
        buildTxMeta({
          type: TransactionType.moneyAccountDeposit,
          status: TransactionStatus.confirmed,
          txParams: {
            from: '0x0',
            data: encodeDepositData(BigInt(12_340_000)),
          },
        }),
      );

      expect(depositSuccessFn).toHaveBeenCalledTimes(1);
      const amountFiat = depositSuccessFn.mock.calls[0][0].amountFiat;
      expect(amountFiat).toMatch(/^US\$/);
      expect(amountFiat).not.toContain('€');
    });

    it('confirmed withdraw → success amount is dollar-formatted when the preferred currency is EUR', () => {
      const { confirmedHandler } = renderAndGetHandlers();

      confirmedHandler(
        buildTxMeta({
          type: TransactionType.moneyAccountWithdraw,
          status: TransactionStatus.confirmed,
          txParams: {
            from: '0x0',
            data: encodeWithdrawData(BigInt(50_000_000)),
          },
          nestedTransactions: [
            {
              type: TransactionType.tokenMethodTransfer,
              data: encodeTransferData(RECIPIENT_ADDRESS, BigInt(50_000_000)),
            },
          ],
        } as unknown as Partial<TransactionMeta>),
      );

      expect(withdrawSuccessFn).toHaveBeenCalledTimes(1);
      const amountFiat = withdrawSuccessFn.mock.calls[0][0].amountFiat;
      expect(amountFiat).toMatch(/^US\$/);
      expect(amountFiat).not.toContain('€');
    });

    it('confirmed perps send → success amount is dollar-formatted when the preferred currency is EUR', () => {
      const { confirmedHandler } = renderAndGetHandlers();

      confirmedHandler(
        buildTxMeta({
          id: 'eur-send-tx',
          type: TransactionType.perpsDeposit,
          status: TransactionStatus.confirmed,
          metamaskPay: {
            tokenAddress: MUSD_ADDRESS,
            chainId: CHAIN_IDS.MONAD,
            targetFiat: '100',
          },
        } as unknown as Partial<TransactionMeta>),
      );

      expect(sendSuccessFn).toHaveBeenCalledTimes(1);
      const amountFiat = sendSuccessFn.mock.calls[0][0].amountFiat;
      expect(amountFiat).toMatch(/^US\$/);
      expect(amountFiat).not.toContain('€');
    });
  });

  describe('handler resilience', () => {
    it('ignores non-terminal statuses (e.g. submitted) in transactionStatusUpdated', () => {
      const { statusUpdatedHandler } = renderAndGetHandlers();

      statusUpdatedHandler({
        transactionMeta: buildTxMeta({
          type: TransactionType.moneyAccountDeposit,
          status: TransactionStatus.submitted,
        }),
      });

      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);

      expect(mockShowToast).not.toHaveBeenCalled();
    });

    it('still shows success toast when txParams.data is malformed', () => {
      const { confirmedHandler } = renderAndGetHandlers();

      confirmedHandler(
        buildTxMeta({
          type: TransactionType.moneyAccountDeposit,
          status: TransactionStatus.confirmed,
          txParams: { from: '0x0', data: '0xdeadbeef' },
        }),
      );

      expect(depositSuccessFn).toHaveBeenCalledWith(
        expect.objectContaining({ amountFiat: undefined, intent: 'convert' }),
      );
    });
  });

  describe('hardware payer deferral', () => {
    const parentId = 'hw-parent';
    const legA = 'hw-leg-a';

    const seedHardwareDeposit = (
      requiredTransactionIds: string[],
      overrides: Partial<TransactionMeta> = {},
    ) => {
      (isHardwareAccount as jest.Mock).mockImplementation(
        (address: string) => address === '0xLedger',
      );
      const parent = buildTxMeta({
        id: parentId,
        type: TransactionType.moneyAccountDeposit,
        status: TransactionStatus.approved,
        requiredTransactionIds,
        txParams: {
          from: '0xMoneyAccount',
          data: encodeDepositData(BigInt(1)),
        },
        ...overrides,
      });
      mockControllerTransactions.push(parent);
      mockTransactionPayData[parentId] = {
        accountOverride: '0xLedger',
        quotes: [{}],
      };
      return parent;
    };

    const seedLeg = (id: string) => {
      const leg = buildTxMeta({
        id,
        type: TransactionType.simpleSend,
        status: TransactionStatus.unapproved,
        txParams: { from: '0xLedger', data: '0x' },
      });
      mockControllerTransactions.push(leg);
      return leg;
    };

    it('shows nothing when the deposit is rejected on the device, even if a leg later signs', () => {
      const parent = seedHardwareDeposit([legA]);
      const leg = seedLeg(legA);
      const { statusUpdatedHandler } = renderAndGetHandlers();

      statusUpdatedHandler({ transactionMeta: parent });
      parent.status = TransactionStatus.rejected;
      statusUpdatedHandler({ transactionMeta: parent });
      leg.status = TransactionStatus.signed;
      statusUpdatedHandler({ transactionMeta: leg });
      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);

      expect(depositInProgressFn).not.toHaveBeenCalled();
      expect(mockShowToast).not.toHaveBeenCalled();
    });

    it('shows only the failed toast when the deposit fails before signing completes', () => {
      const parent = seedHardwareDeposit([legA]);
      seedLeg(legA);
      const { statusUpdatedHandler } = renderAndGetHandlers();

      statusUpdatedHandler({ transactionMeta: parent });
      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);
      parent.status = TransactionStatus.failed;
      statusUpdatedHandler({ transactionMeta: parent });
      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);

      expect(depositInProgressFn).not.toHaveBeenCalled();
      expect(depositFailedFn).toHaveBeenCalledTimes(1);
      expect(mockShowToast).toHaveBeenCalledTimes(1);
    });

    it('schedules the toast once, even when several signed events arrive', () => {
      const parent = seedHardwareDeposit([legA]);
      const leg = seedLeg(legA);
      const { statusUpdatedHandler } = renderAndGetHandlers();

      statusUpdatedHandler({ transactionMeta: parent });
      leg.status = TransactionStatus.signed;
      statusUpdatedHandler({ transactionMeta: leg });
      leg.status = TransactionStatus.submitted;
      statusUpdatedHandler({ transactionMeta: leg });
      parent.status = TransactionStatus.submitted;
      statusUpdatedHandler({ transactionMeta: parent });
      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);

      expect(depositInProgressFn).toHaveBeenCalledTimes(1);
      expect(mockShowToast).toHaveBeenCalledTimes(1);
    });

    it('does not close a toast that was never shown when a first deposit confirms while waiting', () => {
      jest
        .mocked(shouldShowMoneyFirstTimeDepositAnimation)
        .mockReturnValueOnce(true);
      const parent = seedHardwareDeposit([legA]);
      seedLeg(legA);
      const { statusUpdatedHandler, confirmedHandler } = renderAndGetHandlers();

      statusUpdatedHandler({ transactionMeta: parent });
      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);
      parent.status = TransactionStatus.confirmed;
      confirmedHandler(parent);
      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);

      expect(mockCloseToast).not.toHaveBeenCalled();
      expect(depositInProgressFn).not.toHaveBeenCalled();
      expect(depositSuccessFn).not.toHaveBeenCalled();
    });
  });

  describe('deferred in-progress', () => {
    it('does not show in-progress when transaction confirms before the delay elapses', () => {
      const { statusUpdatedHandler, confirmedHandler } = renderAndGetHandlers();

      const tx = buildTxMeta({
        type: TransactionType.moneyAccountDeposit,
        status: TransactionStatus.approved,
        txParams: { from: '0x0', data: encodeDepositData(BigInt(1_000_000)) },
      });
      statusUpdatedHandler({ transactionMeta: tx });
      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS - 1);
      confirmedHandler({ ...tx, status: TransactionStatus.confirmed });
      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);

      expect(depositInProgressFn).not.toHaveBeenCalled();
      expect(depositSuccessFn).toHaveBeenCalledTimes(1);
    });

    it('does not show in-progress when transaction fails before the delay elapses', () => {
      const { statusUpdatedHandler } = renderAndGetHandlers();

      const tx = buildTxMeta({
        type: TransactionType.moneyAccountDeposit,
        status: TransactionStatus.approved,
      });
      statusUpdatedHandler({ transactionMeta: tx });
      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS - 1);
      statusUpdatedHandler({
        transactionMeta: { ...tx, status: TransactionStatus.failed },
      });
      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);

      expect(depositInProgressFn).not.toHaveBeenCalled();
      expect(depositFailedFn).toHaveBeenCalledTimes(1);
    });

    it('does not show in-progress when transaction drops before the delay elapses', () => {
      const { statusUpdatedHandler } = renderAndGetHandlers();

      const tx = buildTxMeta({
        type: TransactionType.moneyAccountDeposit,
        status: TransactionStatus.approved,
      });
      statusUpdatedHandler({ transactionMeta: tx });
      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS - 1);
      statusUpdatedHandler({
        transactionMeta: { ...tx, status: TransactionStatus.dropped },
      });
      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);

      expect(depositInProgressFn).not.toHaveBeenCalled();
      expect(depositFailedFn).toHaveBeenCalledTimes(1);
    });

    it('shows in-progress after the delay when no terminal event arrives', () => {
      const { statusUpdatedHandler } = renderAndGetHandlers();

      statusUpdatedHandler({
        transactionMeta: buildTxMeta({
          type: TransactionType.moneyAccountWithdraw,
          status: TransactionStatus.approved,
        }),
      });
      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);

      expect(withdrawInProgressFn).toHaveBeenCalledTimes(1);
    });

    it('clears pending in-progress timers on unmount', () => {
      const { unmount } = renderHook(() => useMoneyTransactionStatus());
      const statusUpdatedHandler = mockSubscribe.mock.calls.find(
        ([event]) => event === 'TransactionController:transactionStatusUpdated',
      )?.[1] as TransactionStatusUpdatedHandler;

      statusUpdatedHandler({
        transactionMeta: buildTxMeta({
          type: TransactionType.moneyAccountDeposit,
          status: TransactionStatus.approved,
        }),
      });

      unmount();
      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);

      expect(depositInProgressFn).not.toHaveBeenCalled();
    });
  });

  describe('EIP-7702 batched transactions', () => {
    const batchTxWith = (
      nestedType: TransactionType,
      overrides: Partial<TransactionMeta> = {},
    ): TransactionMeta =>
      ({
        id: 'batch-tx-1',
        chainId: '0x1',
        status: TransactionStatus.unapproved,
        type: TransactionType.batch,
        txParams: { from: '0x0', data: '0x' },
        nestedTransactions: [{ type: nestedType, data: '0x' }],
        ...overrides,
      }) as unknown as TransactionMeta;

    it('treats type="batch" with nested moneyAccountDeposit as a deposit', () => {
      const { statusUpdatedHandler } = renderAndGetHandlers();

      statusUpdatedHandler({
        transactionMeta: batchTxWith(TransactionType.moneyAccountDeposit, {
          status: TransactionStatus.approved,
        }),
      });
      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);

      expect(depositInProgressFn).toHaveBeenCalledTimes(1);
      expect(withdrawInProgressFn).not.toHaveBeenCalled();
    });

    it('treats type="batch" with nested moneyAccountWithdraw as a withdraw', () => {
      const { statusUpdatedHandler } = renderAndGetHandlers();

      statusUpdatedHandler({
        transactionMeta: batchTxWith(TransactionType.moneyAccountWithdraw, {
          status: TransactionStatus.failed,
        }),
      });

      expect(withdrawFailedFn).toHaveBeenCalledTimes(1);
      expect(depositFailedFn).not.toHaveBeenCalled();
    });

    it('ignores type="batch" without any Money-Account nested types', () => {
      const { statusUpdatedHandler } = renderAndGetHandlers();

      statusUpdatedHandler({
        transactionMeta: batchTxWith(TransactionType.simpleSend, {
          status: TransactionStatus.approved,
        }),
      });
      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);

      expect(mockShowToast).not.toHaveBeenCalled();
    });

    it('decodes amount from nested deposit tx data on confirmation', () => {
      const { confirmedHandler } = renderAndGetHandlers();

      confirmedHandler(
        batchTxWith(TransactionType.moneyAccountDeposit, {
          status: TransactionStatus.confirmed,
          nestedTransactions: [
            {
              type: TransactionType.moneyAccountDeposit,
              data: encodeDepositData(BigInt(7_770_000)) as `0x${string}`,
            },
          ],
        }),
      );

      expect(depositSuccessFn).toHaveBeenCalledTimes(1);
      expect(depositSuccessFn.mock.calls[0][0].amountFiat).toContain('7.77');
    });

    it('decodes amount from the nested transfer tx data on withdraw confirmation', () => {
      const { confirmedHandler } = renderAndGetHandlers();

      confirmedHandler(
        batchTxWith(TransactionType.moneyAccountWithdraw, {
          status: TransactionStatus.confirmed,
          nestedTransactions: [
            {
              type: TransactionType.moneyAccountWithdraw,
              data: encodeWithdrawData(BigInt(33_100_000)) as `0x${string}`,
            },
            {
              type: TransactionType.tokenMethodTransfer,
              data: encodeTransferData(
                RECIPIENT_ADDRESS,
                BigInt(33_330_000),
              ) as `0x${string}`,
            },
          ],
        }),
      );

      expect(withdrawSuccessFn).toHaveBeenCalledTimes(1);
      expect(withdrawSuccessFn.mock.calls[0][0].amountFiat).toContain('33.33');
    });
  });

  describe('activity row sync (engine state flush)', () => {
    const mockFlushState = jest.mocked(EngineService.flushState);

    it('flushes engine state when a Money Account tx status updates', () => {
      const { statusUpdatedHandler } = renderAndGetHandlers();

      statusUpdatedHandler({
        transactionMeta: buildTxMeta({
          type: TransactionType.moneyAccountDeposit,
          status: TransactionStatus.approved,
        }),
      });

      expect(mockFlushState).toHaveBeenCalledTimes(1);
    });

    it('flushes engine state when a Money Account tx confirms', () => {
      const { confirmedHandler } = renderAndGetHandlers();

      confirmedHandler(
        buildTxMeta({
          type: TransactionType.moneyAccountWithdraw,
          status: TransactionStatus.confirmed,
          txParams: {
            from: '0x0',
            data: encodeWithdrawData(BigInt(1_000_000)),
          },
        }),
      );

      expect(mockFlushState).toHaveBeenCalledTimes(1);
    });

    it('flushes engine state when a Money Account tx fails or drops', () => {
      const { statusUpdatedHandler } = renderAndGetHandlers();

      statusUpdatedHandler({
        transactionMeta: buildTxMeta({
          type: TransactionType.moneyAccountDeposit,
          status: TransactionStatus.failed,
        }),
      });
      statusUpdatedHandler({
        transactionMeta: buildTxMeta({
          id: 'tx-id-2',
          type: TransactionType.moneyAccountDeposit,
          status: TransactionStatus.dropped,
        }),
      });

      expect(mockFlushState).toHaveBeenCalledTimes(2);
    });

    it('flushes engine state for a perps/predict Money transfer', () => {
      const { confirmedHandler } = renderAndGetHandlers();

      confirmedHandler(
        buildTxMeta({
          type: TransactionType.perpsDeposit,
          status: TransactionStatus.confirmed,
          metamaskPay: {
            tokenAddress: MUSD_ADDRESS,
            chainId: CHAIN_IDS.MONAD,
            targetFiat: '100',
          },
        } as unknown as Partial<TransactionMeta>),
      );

      expect(mockFlushState).toHaveBeenCalledTimes(1);
    });

    it('flushes for a leg funding a Money deposit, not for other parents', () => {
      mockControllerTransactions.push(
        buildTxMeta({
          id: 'hw-parent',
          type: TransactionType.moneyAccountDeposit,
          status: TransactionStatus.approved,
          requiredTransactionIds: ['hw-leg'],
        }),
        buildTxMeta({
          id: 'perps-parent',
          type: TransactionType.perpsDeposit,
          status: TransactionStatus.approved,
          requiredTransactionIds: ['perps-leg'],
        }),
      );
      const { statusUpdatedHandler } = renderAndGetHandlers();
      const leg = (id: string) =>
        buildTxMeta({
          id,
          type: TransactionType.simpleSend,
          status: TransactionStatus.signed,
        });

      statusUpdatedHandler({ transactionMeta: leg('perps-leg') });
      expect(mockFlushState).not.toHaveBeenCalled();

      statusUpdatedHandler({ transactionMeta: leg('hw-leg') });
      expect(mockFlushState).toHaveBeenCalledTimes(1);
    });

    it('does not flush for transactions outside the Money activity list', () => {
      const { statusUpdatedHandler, confirmedHandler } = renderAndGetHandlers();

      statusUpdatedHandler({
        transactionMeta: buildTxMeta({
          type: TransactionType.simpleSend,
          status: TransactionStatus.approved,
        }),
      });
      confirmedHandler(
        buildTxMeta({
          type: TransactionType.simpleSend,
          status: TransactionStatus.confirmed,
        }),
      );

      expect(mockFlushState).not.toHaveBeenCalled();
    });

    it('does not flush on a transactionConfirmed event carrying a non-confirmed status', () => {
      const { confirmedHandler } = renderAndGetHandlers();

      confirmedHandler(
        buildTxMeta({
          type: TransactionType.moneyAccountDeposit,
          status: TransactionStatus.submitted,
        }),
      );

      expect(mockFlushState).not.toHaveBeenCalled();
    });
  });

  describe('bridge-linked Money txs', () => {
    const BATCH_ID = '0xbatch';

    beforeEach(() => {
      Object.defineProperty(Engine, 'context', {
        configurable: true,
        writable: true,
        value: {
          BridgeStatusController: {
            state: {
              txHistory: {
                'bridge-1': {
                  depositTxMeta: { batchId: BATCH_ID },
                  withdrawTxMeta: { batchId: BATCH_ID },
                  status: { srcChain: { txHash: '0xabc' } },
                },
              },
            },
          },
        },
      });
    });

    it('does not show in-progress for a bridge-linked deposit', () => {
      const { statusUpdatedHandler } = renderAndGetHandlers();

      statusUpdatedHandler({
        transactionMeta: buildTxMeta({
          type: TransactionType.moneyAccountDeposit,
          status: TransactionStatus.approved,
          batchId: BATCH_ID,
        }),
      });
      jest.advanceTimersByTime(IN_PROGRESS_DELAY_MS);

      expect(depositInProgressFn).not.toHaveBeenCalled();
      expect(mockShowToast).not.toHaveBeenCalled();
    });

    it('does not show success for a bridge-linked withdraw', () => {
      const { confirmedHandler } = renderAndGetHandlers();

      confirmedHandler(
        buildTxMeta({
          type: TransactionType.moneyAccountWithdraw,
          status: TransactionStatus.confirmed,
          batchId: BATCH_ID,
        }),
      );

      expect(withdrawSuccessFn).not.toHaveBeenCalled();
      expect(mockShowToast).not.toHaveBeenCalled();
    });

    it('does not show failed for a bridge-linked deposit', () => {
      const { statusUpdatedHandler } = renderAndGetHandlers();

      statusUpdatedHandler({
        transactionMeta: buildTxMeta({
          type: TransactionType.moneyAccountDeposit,
          status: TransactionStatus.failed,
          batchId: BATCH_ID,
        }),
      });

      expect(depositFailedFn).not.toHaveBeenCalled();
      expect(withdrawFailedFn).not.toHaveBeenCalled();
      expect(mockShowToast).not.toHaveBeenCalled();
    });
  });
});
