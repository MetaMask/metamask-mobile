import { MoneyAccountAction, StatusTypes } from '@metamask/bridge-controller';
import { fireEvent, render, renderHook } from '@testing-library/react-native';
import {
  TransactionStatus,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import Engine from '../../../../../core/Engine';
import { registerNotificationSkipPredicate } from '../../../../../core/notificationSkipPredicates';
import { store } from '../../../../../store';
import { strings } from '../../../../../../locales/i18n';
import { navigateToMoneyHomeRoute } from '../../../Money/navigation/navigateToMoneyHome';
import useMoneyToasts from '../../../Money/hooks/useMoneyToasts';
import { shouldShowMoneyFirstTimeDepositAnimation } from '../../../Money/utils/firstTimeDeposit';
import { useBridgeToastRegistrations } from './index';

jest.mock('../../../../../core/notificationSkipPredicates', () => ({
  __esModule: true,
  registerNotificationSkipPredicate: jest.fn(() => jest.fn()),
}));

jest.mock('../../../../../store', () => ({
  store: { getState: jest.fn(() => ({})) },
}));

jest.mock('../../../Money/utils/firstTimeDeposit', () => ({
  shouldShowMoneyFirstTimeDepositAnimation: jest.fn(() => false),
}));

jest.mock('../../../Money/hooks/useMoneyToasts', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('../../../Money/navigation/navigateToMoneyHome', () => ({
  navigateToMoneyHomeRoute: jest.fn(),
}));

const mockGetAccountByAddress = jest.fn();
const mockGetAccountContext = jest.fn();
const mockGetAccountGroupObject = jest.fn();

jest.mock('../../../../../core/Engine', () => ({
  context: {
    BridgeStatusController: {
      state: { txHistory: {} },
    },
    TransactionController: {
      state: { transactions: [] },
    },
    AccountsController: {
      getAccountByAddress: (...args: unknown[]) =>
        mockGetAccountByAddress(...args),
    },
    AccountTreeController: {
      getAccountContext: (...args: unknown[]) => mockGetAccountContext(...args),
      getAccountGroupObject: (...args: unknown[]) =>
        mockGetAccountGroupObject(...args),
    },
  },
}));

const mockShowToast = jest.fn();
const mockCloseToast = jest.fn();
const withdrawInProgress = jest.fn((params) => ({
  kind: 'withdraw-in-progress',
  params,
}));
const withdrawSuccess = jest.fn((params) => ({
  kind: 'withdraw-success',
  params,
}));
const withdrawFailed = jest.fn((params) => ({
  kind: 'withdraw-failed',
  params,
}));
const depositInProgress = jest.fn((params) => ({
  kind: 'deposit-in-progress',
  params,
}));
const depositSuccess = jest.fn((params) => ({
  kind: 'deposit-success',
  params,
}));
const depositFailed = jest.fn((params) => ({
  kind: 'deposit-failed',
  params,
}));

const TX_ID = 'tx-1';
const BATCH_ID = '0xbatch';
const DEPOSIT_BATCH_ID = '0xdeposit';
const WITHDRAW_BATCH_ID = '0xwithdraw';
const ACTION_ID = 'action-1';
const TX_HASH = '0xabc';

const buildTx = (overrides: Partial<TransactionMeta> = {}): TransactionMeta =>
  ({
    id: TX_ID,
    batchId: BATCH_ID,
    status: TransactionStatus.approved,
    ...overrides,
  }) as TransactionMeta;

const buildHistoryItem = (overrides: Record<string, unknown> = {}) => ({
  txMetaId: TX_ID,
  batchId: BATCH_ID,
  status: {
    status: StatusTypes.PENDING,
    srcChain: { txHash: TX_HASH },
  },
  ...overrides,
});

const setTxHistory = (txHistory: Record<string, unknown>) => {
  Engine.context.BridgeStatusController.state.txHistory = txHistory as never;
};

const setTransactions = (transactions: Partial<TransactionMeta>[]) => {
  Engine.context.TransactionController.state.transactions =
    transactions as TransactionMeta[];
};

describe('useBridgeToastRegistrations', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    jest
      .mocked(shouldShowMoneyFirstTimeDepositAnimation)
      .mockReturnValue(false);
    setTxHistory({});
    setTransactions([]);
    mockGetAccountByAddress.mockReturnValue(undefined);
    mockGetAccountContext.mockReturnValue(undefined);
    mockGetAccountGroupObject.mockReturnValue(undefined);
    jest.mocked(useMoneyToasts).mockReturnValue({
      showToast: mockShowToast,
      closeToast: mockCloseToast,
      MoneyToastOptions: {
        withdraw: {
          inProgress: withdrawInProgress,
          success: withdrawSuccess,
          failed: withdrawFailed,
        },
        deposit: {
          inProgress: depositInProgress,
          success: depositSuccess,
          failed: depositFailed,
          declined: jest.fn(),
        },
        send: {
          inProgress: jest.fn(),
          success: jest.fn(),
          failed: jest.fn(),
        },
        rescue: {
          inProgress: jest.fn(),
          success: jest.fn(),
          failed: jest.fn(),
        },
      },
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const renderHandlers = () => {
    const { result, unmount } = renderHook(() => useBridgeToastRegistrations());
    return {
      track: result.current[0].handler,
      onHistory: result.current[1].handler,
      registrations: result.current,
      unmount,
    };
  };

  const trackBridgeTx = (
    tx: TransactionMeta,
    history: Record<string, unknown>,
  ) => {
    setTxHistory(history);
    const { track, onHistory, unmount, registrations } = renderHandlers();
    track({ transactionMeta: tx }, jest.fn());
    return { track, onHistory, unmount, registrations };
  };

  it('registers a skip predicate that skips bridge activity txs', () => {
    const history = {
      'bridge-1': buildHistoryItem(),
    };
    setTxHistory(history);

    renderHook(() => useBridgeToastRegistrations());
    const predicate = jest.mocked(registerNotificationSkipPredicate).mock
      .calls[0][0];

    expect(predicate(undefined)).toBe(false);
    expect(predicate(buildTx())).toBe(true);
    expect(predicate(buildTx({ id: 'other-tx', batchId: '0xother' }))).toBe(
      false,
    );
  });

  it('unregisters the skip predicate on unmount', () => {
    const unregister = jest.fn();
    jest
      .mocked(registerNotificationSkipPredicate)
      .mockReturnValueOnce(unregister);
    const { unmount } = renderHook(() => useBridgeToastRegistrations());

    unmount();

    expect(unregister).toHaveBeenCalledTimes(1);
  });

  it('clears tracked ids on unmount so later history updates do not toast', () => {
    const history = {
      'bridge-1': buildHistoryItem({
        next: [{ operation: MoneyAccountAction.Deposit }],
      }),
    };
    const { onHistory, unmount } = trackBridgeTx(buildTx(), history);

    unmount();
    onHistory({ txHistory: history }, jest.fn());

    expect(mockShowToast).not.toHaveBeenCalled();
  });

  it('subscribes to transaction status and bridge history events', () => {
    const { result } = renderHook(() => useBridgeToastRegistrations());

    expect(
      result.current.map((registration) => registration.eventName),
    ).toEqual([
      'TransactionController:transactionStatusUpdated',
      'BridgeStatusController:stateChange',
    ]);
  });

  it('ignores new txs without transaction meta', () => {
    const { track, onHistory } = renderHandlers();

    track(undefined, jest.fn());
    track({}, jest.fn());
    onHistory({ txHistory: { 'bridge-1': buildHistoryItem() } }, jest.fn());

    expect(mockShowToast).not.toHaveBeenCalled();
  });

  it('ignores new txs that are not local bridge txs', () => {
    const { track, onHistory } = renderHandlers();

    track({ transactionMeta: buildTx() }, jest.fn());
    onHistory(
      {
        txHistory: {
          'bridge-1': buildHistoryItem({
            next: [{ operation: MoneyAccountAction.Deposit }],
          }),
        },
      },
      jest.fn(),
    );

    expect(mockShowToast).not.toHaveBeenCalled();
  });

  it('ignores bridge txs without a batch id', () => {
    const history = {
      'bridge-1': buildHistoryItem({ batchId: undefined }),
    };
    const { onHistory } = trackBridgeTx(
      buildTx({ batchId: undefined }),
      history,
    );

    onHistory({ txHistory: history }, jest.fn());

    expect(mockShowToast).not.toHaveBeenCalled();
  });

  it('ignores history payloads without txHistory', () => {
    const { onHistory } = renderHandlers();

    onHistory(undefined, jest.fn());
    onHistory('not-an-object', jest.fn());
    onHistory({}, jest.fn());

    expect(mockShowToast).not.toHaveBeenCalled();
  });

  it('ignores history items that are not a money deposit or withdraw', () => {
    const history = { 'bridge-1': buildHistoryItem() };
    const { onHistory } = trackBridgeTx(buildTx(), history);

    onHistory({ txHistory: history }, jest.fn());

    expect(mockShowToast).not.toHaveBeenCalled();
  });

  it('returns without toasting when the matched history item has no flow id', () => {
    const trackHistory = {
      'bridge-1': buildHistoryItem({
        withdrawTxMeta: { id: TX_ID },
      }),
    };
    const { onHistory } = trackBridgeTx(buildTx(), trackHistory);
    const history = {
      'bridge-1': {
        status: { srcChain: { txHash: TX_HASH } },
        withdrawTxMeta: { id: TX_ID },
      },
    };

    onHistory({ txHistory: history }, jest.fn());

    expect(mockShowToast).not.toHaveBeenCalled();
  });

  it('shows deposit in-progress when a tracked pre-deposit swap is pending', () => {
    const history = {
      'bridge-1': buildHistoryItem({
        quoteId: 'quote-1',
        next: [{ operation: MoneyAccountAction.Deposit }],
      }),
    };
    const { onHistory } = trackBridgeTx(
      buildTx({ actionId: ACTION_ID }),
      history,
    );

    onHistory({ txHistory: history }, jest.fn());

    expect(depositInProgress).toHaveBeenCalledWith();
    expect(mockShowToast).toHaveBeenCalledWith({
      kind: 'deposit-in-progress',
      params: undefined,
      title: strings('money.toasts.in_progress_title'),
      description: strings('money.toasts.in_progress_body'),
    });
  });

  it('shows deposit in-progress when history status is missing', () => {
    const history = {
      'bridge-1': buildHistoryItem({
        next: [{ operation: MoneyAccountAction.Deposit }],
        status: { srcChain: { txHash: TX_HASH } },
      }),
    };
    const { onHistory } = trackBridgeTx(buildTx(), history);

    onHistory({ txHistory: history }, jest.fn());

    expect(depositInProgress).toHaveBeenCalledTimes(1);
  });

  it('shows withdraw in-progress when a tracked withdraw history item is pending', () => {
    const history = {
      'bridge-1': buildHistoryItem({
        withdrawTxMeta: { batchId: WITHDRAW_BATCH_ID, id: TX_ID },
      }),
    };
    const { onHistory } = trackBridgeTx(buildTx(), history);

    onHistory({ txHistory: history }, jest.fn());

    expect(withdrawInProgress).toHaveBeenCalledWith();
    expect(mockShowToast).toHaveBeenCalledWith({
      kind: 'withdraw-in-progress',
      params: undefined,
      title: strings('money.toasts.withdraw_in_progress_title_swap'),
      description: strings('money.toasts.in_progress_body'),
    });
  });

  it('matches history by withdraw tx id, deposit batch id, deposit id, action id, and tx meta id', () => {
    const { track, onHistory } = renderHandlers();
    const swapHistory = {
      'bridge-1': buildHistoryItem({ actionId: ACTION_ID }),
    };
    setTxHistory(swapHistory);
    track({ transactionMeta: buildTx({ actionId: ACTION_ID }) }, jest.fn());

    onHistory(
      {
        txHistory: {
          byWithdrawId: buildHistoryItem({
            withdrawTxMeta: { id: TX_ID },
            status: {
              status: StatusTypes.PENDING,
              srcChain: { txHash: TX_HASH },
            },
          }),
        },
      },
      jest.fn(),
    );
    onHistory(
      {
        txHistory: {
          byActionId: buildHistoryItem({
            batchId: undefined,
            txMetaId: undefined,
            actionId: ACTION_ID,
            withdrawTxMeta: { batchId: WITHDRAW_BATCH_ID },
            status: {
              status: StatusTypes.PENDING,
              srcChain: { txHash: TX_HASH },
            },
          }),
        },
      },
      jest.fn(),
    );
    onHistory(
      {
        txHistory: {
          byTxMetaId: buildHistoryItem({
            batchId: undefined,
            withdrawTxMeta: { batchId: '0xother-withdraw' },
            status: {
              status: StatusTypes.PENDING,
              srcChain: { txHash: TX_HASH },
            },
          }),
        },
      },
      jest.fn(),
    );

    expect(withdrawInProgress).toHaveBeenCalled();
  });

  it('matches a deposit history item by depositTxMeta batch id and id', () => {
    const { track, onHistory } = renderHandlers();
    const history = {
      'bridge-1': buildHistoryItem({
        depositTxMeta: { batchId: DEPOSIT_BATCH_ID, id: 'deposit-1' },
      }),
    };
    setTxHistory(history);
    track(
      {
        transactionMeta: buildTx({
          id: 'deposit-1',
          batchId: DEPOSIT_BATCH_ID,
        }),
      },
      jest.fn(),
    );

    onHistory({ txHistory: history }, jest.fn());

    expect(depositInProgress).toHaveBeenCalledTimes(1);
  });

  it('shows deposit in-progress when depositTxMeta has an id and no batch id', () => {
    const history = {
      'bridge-1': buildHistoryItem({
        txMetaId: 'deposit-1',
        depositTxMeta: { id: 'deposit-1' },
      }),
    };
    setTxHistory(history);
    const { track, onHistory } = renderHandlers();

    track(
      {
        transactionMeta: buildTx({
          id: 'deposit-1',
          batchId: DEPOSIT_BATCH_ID,
        }),
      },
      jest.fn(),
    );
    onHistory({ txHistory: history }, jest.fn());

    expect(depositInProgress).toHaveBeenCalledTimes(1);
  });

  it('dedupes repeated in-progress events for the same flow', () => {
    const history = {
      'bridge-1': buildHistoryItem({
        withdrawTxMeta: { id: TX_ID },
      }),
    };
    const { onHistory } = trackBridgeTx(buildTx(), history);

    onHistory({ txHistory: history }, jest.fn());
    onHistory({ txHistory: history }, jest.fn());

    expect(mockShowToast).toHaveBeenCalledTimes(1);
  });

  it('shows a failed toast when any tracked deposit segment fails', () => {
    const history = {
      'bridge-1': buildHistoryItem({
        next: [{ operation: MoneyAccountAction.Deposit }],
        status: { status: StatusTypes.FAILED, srcChain: { txHash: TX_HASH } },
      }),
    };
    const { onHistory } = trackBridgeTx(buildTx(), history);

    onHistory({ txHistory: history }, jest.fn());

    expect(depositFailed).toHaveBeenCalledWith();
    expect(mockShowToast).toHaveBeenCalledWith({
      kind: 'deposit-failed',
      params: undefined,
      title: strings('money.toasts.deposit_failed_title_swap'),
      description: strings('money.toasts.deposit_failed_body_swap'),
    });
  });

  it('shows a failed toast when any tracked withdraw segment fails', () => {
    const history = {
      'bridge-1': buildHistoryItem({
        withdrawTxMeta: { batchId: WITHDRAW_BATCH_ID },
        status: { status: StatusTypes.FAILED, srcChain: { txHash: TX_HASH } },
      }),
    };
    const { onHistory } = trackBridgeTx(buildTx(), history);

    onHistory({ txHistory: history }, jest.fn());

    expect(withdrawFailed).toHaveBeenCalledWith();
    expect(mockShowToast).toHaveBeenCalledWith({
      kind: 'withdraw-failed',
      params: undefined,
      title: strings('money.toasts.withdraw_failed_title_swap'),
      description: strings('money.toasts.withdraw_failed_body'),
    });
  });

  it('does not toast complete when a pending deposit still sits in next', () => {
    const history = {
      'bridge-1': buildHistoryItem({
        next: [{ operation: MoneyAccountAction.Deposit }],
        status: { status: StatusTypes.COMPLETE, srcChain: { txHash: TX_HASH } },
      }),
    };
    const { onHistory } = trackBridgeTx(buildTx(), history);

    onHistory({ txHistory: history }, jest.fn());

    expect(mockShowToast).not.toHaveBeenCalled();
  });

  it('does not toast complete when depositTxMeta has no batch id', () => {
    const history = {
      'bridge-1': buildHistoryItem({
        depositTxMeta: { id: TX_ID },
        status: { status: StatusTypes.COMPLETE, srcChain: { txHash: TX_HASH } },
      }),
    };
    const { onHistory } = trackBridgeTx(buildTx(), history);

    onHistory({ txHistory: history }, jest.fn());

    expect(mockShowToast).not.toHaveBeenCalled();
  });

  it('does not toast complete when the deposit tx is missing from TransactionController', () => {
    const history = {
      'bridge-1': buildHistoryItem({
        depositTxMeta: { batchId: DEPOSIT_BATCH_ID, id: 'deposit-1' },
        status: { status: StatusTypes.COMPLETE, srcChain: { txHash: TX_HASH } },
      }),
    };
    const { onHistory } = trackBridgeTx(
      buildTx({ id: 'deposit-1', batchId: DEPOSIT_BATCH_ID }),
      history,
    );

    onHistory({ txHistory: history }, jest.fn());

    expect(mockShowToast).not.toHaveBeenCalled();
  });

  it('does not toast complete while the deposit tx is still unconfirmed', () => {
    const history = {
      'bridge-1': buildHistoryItem({
        depositTxMeta: { batchId: DEPOSIT_BATCH_ID, id: 'deposit-1' },
        status: { status: StatusTypes.COMPLETE, srcChain: { txHash: TX_HASH } },
      }),
    };
    setTransactions([
      { batchId: DEPOSIT_BATCH_ID, status: TransactionStatus.submitted },
    ]);
    const { onHistory } = trackBridgeTx(
      buildTx({ id: 'deposit-1', batchId: DEPOSIT_BATCH_ID }),
      history,
    );

    onHistory({ txHistory: history }, jest.fn());

    expect(mockShowToast).not.toHaveBeenCalled();
  });

  it('shows deposit success when the Money deposit confirms', () => {
    const history = {
      'bridge-1': buildHistoryItem({
        depositTxMeta: { batchId: DEPOSIT_BATCH_ID, id: 'deposit-1' },
        pricingData: { amountSentInUsd: '25' },
        status: { status: StatusTypes.COMPLETE, srcChain: { txHash: TX_HASH } },
      }),
    };
    setTransactions([
      { batchId: '0xother', status: TransactionStatus.confirmed },
      { batchId: DEPOSIT_BATCH_ID, status: TransactionStatus.confirmed },
    ]);
    const { onHistory } = trackBridgeTx(
      buildTx({ id: 'deposit-1', batchId: DEPOSIT_BATCH_ID }),
      history,
    );

    onHistory({ txHistory: history }, jest.fn());

    expect(depositSuccess).toHaveBeenCalledWith({
      amountFiat: '$25.00',
    });
    expect(mockShowToast.mock.calls[0][0].title).toBe(
      strings('money.toasts.deposit_success_title_swap'),
    );

    const { getByText } = render(mockShowToast.mock.calls[0][0].description);
    expect(getByText('$25.00 added to MetaMask Money.')).toBeOnTheScreen();

    fireEvent.press(
      getByText(
        strings('money.toasts.deposit_success_action_button_label_swap'),
      ),
    );

    expect(navigateToMoneyHomeRoute).toHaveBeenCalledTimes(1);
  });

  it('omits amountFiat when the sent usd amount is missing or not a number', () => {
    const history = {
      'bridge-1': buildHistoryItem({
        depositTxMeta: { batchId: DEPOSIT_BATCH_ID, id: 'deposit-1' },
        pricingData: { amountSentInUsd: 'not-a-number' },
        status: { status: StatusTypes.COMPLETE, srcChain: { txHash: TX_HASH } },
      }),
    };
    setTransactions([
      { batchId: DEPOSIT_BATCH_ID, status: TransactionStatus.confirmed },
    ]);
    const { onHistory } = trackBridgeTx(
      buildTx({ id: 'deposit-1', batchId: DEPOSIT_BATCH_ID }),
      history,
    );

    onHistory({ txHistory: history }, jest.fn());

    expect(depositSuccess).toHaveBeenCalledWith({
      amountFiat: undefined,
    });
  });

  it('suppresses the success toast when the first-time deposit animation will show', () => {
    jest.mocked(shouldShowMoneyFirstTimeDepositAnimation).mockReturnValue(true);
    const depositTx = {
      batchId: DEPOSIT_BATCH_ID,
      status: TransactionStatus.confirmed,
    };
    const history = {
      'bridge-1': buildHistoryItem({
        depositTxMeta: { batchId: DEPOSIT_BATCH_ID, id: 'deposit-1' },
        status: { status: StatusTypes.COMPLETE, srcChain: { txHash: TX_HASH } },
      }),
    };
    setTransactions([depositTx]);
    const { onHistory } = trackBridgeTx(
      buildTx({ id: 'deposit-1', batchId: DEPOSIT_BATCH_ID }),
      history,
    );

    onHistory({ txHistory: history }, jest.fn());
    onHistory({ txHistory: history }, jest.fn());

    expect(shouldShowMoneyFirstTimeDepositAnimation).toHaveBeenCalledWith(
      store.getState(),
      depositTx,
    );
    expect(depositSuccess).not.toHaveBeenCalled();
    expect(mockCloseToast).not.toHaveBeenCalled();
  });

  it('closes the in-progress toast when first-time deposit animation takes over', () => {
    jest.mocked(shouldShowMoneyFirstTimeDepositAnimation).mockReturnValue(true);
    const pendingHistory = {
      'bridge-1': buildHistoryItem({
        next: [{ operation: MoneyAccountAction.Deposit }],
      }),
    };
    const { track, onHistory } = trackBridgeTx(buildTx(), pendingHistory);
    onHistory({ txHistory: pendingHistory }, jest.fn());

    const completeHistory = {
      'bridge-1': buildHistoryItem({
        depositTxMeta: { batchId: DEPOSIT_BATCH_ID, id: 'deposit-1' },
        status: { status: StatusTypes.COMPLETE, srcChain: { txHash: TX_HASH } },
      }),
    };
    setTxHistory(completeHistory);
    track(
      {
        transactionMeta: buildTx({
          id: 'deposit-1',
          batchId: DEPOSIT_BATCH_ID,
        }),
      },
      jest.fn(),
    );
    setTransactions([
      { batchId: DEPOSIT_BATCH_ID, status: TransactionStatus.confirmed },
    ]);

    onHistory({ txHistory: completeHistory }, jest.fn());
    onHistory({ txHistory: completeHistory }, jest.fn());

    expect(mockCloseToast).toHaveBeenCalledTimes(1);
    expect(depositSuccess).not.toHaveBeenCalled();
  });

  it('shows withdraw success with the destination account name', () => {
    mockGetAccountByAddress.mockReturnValue({ id: 'account-1' });
    mockGetAccountContext.mockReturnValue({ groupId: 'group-1' });
    mockGetAccountGroupObject.mockReturnValue({
      metadata: { name: 'Trading' },
    });
    const history = {
      'bridge-1': buildHistoryItem({
        withdrawTxMeta: { batchId: WITHDRAW_BATCH_ID },
        quote: {
          destWalletAddress: '0xdestwallet',
          destAsset: { address: '0xdest', symbol: 'USDC' },
        },
        pricingData: { amountSentInUsd: '10' },
        status: { status: StatusTypes.COMPLETE, srcChain: { txHash: TX_HASH } },
      }),
    };
    const { onHistory } = trackBridgeTx(buildTx(), history);

    onHistory({ txHistory: history }, jest.fn());

    expect(mockGetAccountByAddress).toHaveBeenCalledWith('0xdestwallet');
    expect(withdrawSuccess).toHaveBeenCalledWith({
      amountFiat: '$10.00',
      destination: 'USDC',
    });
    expect(mockShowToast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: strings('money.toasts.withdraw_success_title_swap'),
        description: strings('money.toasts.withdraw_success_body_swap', {
          amount: '$10.00',
          accountName: 'Trading',
        }),
      }),
    );
  });

  it('leaves the withdraw destination empty when the dest asset is missing', () => {
    const history = {
      'bridge-1': buildHistoryItem({
        withdrawTxMeta: { batchId: WITHDRAW_BATCH_ID },
        status: { status: StatusTypes.COMPLETE, srcChain: { txHash: TX_HASH } },
      }),
    };
    const { onHistory } = trackBridgeTx(buildTx(), history);

    onHistory({ txHistory: history }, jest.fn());

    expect(withdrawSuccess).toHaveBeenCalledWith({
      amountFiat: undefined,
      destination: undefined,
    });
    expect(mockShowToast).toHaveBeenCalledWith(
      expect.objectContaining({
        description: strings('money.toasts.withdraw_success_body_no_amount', {
          destination: undefined,
        }),
      }),
    );
  });

  it('tracks a bridge tx that has a batch id but no transaction id', () => {
    const history = {
      'bridge-1': buildHistoryItem({
        next: [{ operation: MoneyAccountAction.Deposit }],
      }),
    };
    setTxHistory(history);
    const { track, onHistory } = renderHandlers();

    track(
      {
        transactionMeta: {
          batchId: BATCH_ID,
          status: TransactionStatus.approved,
        } as TransactionMeta,
      },
      jest.fn(),
    );
    onHistory({ txHistory: history }, jest.fn());

    expect(depositInProgress).toHaveBeenCalledTimes(1);
  });

  it('omits accountName when the dest address is not a local account', () => {
    mockGetAccountByAddress.mockReturnValue(undefined);
    const history = {
      'bridge-1': buildHistoryItem({
        withdrawTxMeta: { batchId: WITHDRAW_BATCH_ID },
        quote: {
          walletAddress: '0xwallet',
        },
        status: { status: StatusTypes.COMPLETE, srcChain: { txHash: TX_HASH } },
      }),
    };
    const { onHistory } = trackBridgeTx(buildTx(), history);

    onHistory({ txHistory: history }, jest.fn());

    expect(withdrawSuccess).toHaveBeenCalledWith({
      amountFiat: undefined,
      destination: undefined,
    });
    expect(mockShowToast).toHaveBeenCalledWith(
      expect.objectContaining({
        description: strings('money.toasts.withdraw_success_body_no_amount', {
          destination: undefined,
        }),
      }),
    );
  });

  it('omits accountName when the dest account has no account group', () => {
    mockGetAccountByAddress.mockReturnValue({ id: 'account-1' });
    mockGetAccountContext.mockReturnValue({ groupId: 'group-1' });
    mockGetAccountGroupObject.mockReturnValue(undefined);
    const history = {
      'bridge-1': buildHistoryItem({
        withdrawTxMeta: { batchId: WITHDRAW_BATCH_ID },
        quote: {
          destWalletAddress: '0xdestwallet',
          destAsset: { address: '0xdest', symbol: 'USDC' },
        },
        status: { status: StatusTypes.COMPLETE, srcChain: { txHash: TX_HASH } },
      }),
    };
    const { onHistory } = trackBridgeTx(buildTx(), history);

    onHistory({ txHistory: history }, jest.fn());

    expect(withdrawSuccess).toHaveBeenCalledWith({
      amountFiat: undefined,
      destination: 'USDC',
    });
    expect(mockShowToast).toHaveBeenCalledWith(
      expect.objectContaining({
        description: strings('money.toasts.withdraw_success_body_no_amount', {
          destination: 'USDC',
        }),
      }),
    );
  });

  it('unwraps a raw transaction meta payload when tracking a new bridge tx', () => {
    const history = {
      'bridge-1': buildHistoryItem({
        next: [{ operation: MoneyAccountAction.Deposit }],
      }),
    };
    setTxHistory(history);
    const { track, onHistory } = renderHandlers();

    track(buildTx(), jest.fn());
    onHistory({ txHistory: history }, jest.fn());

    expect(depositInProgress).toHaveBeenCalledTimes(1);
  });

  it('ignores complete history with an unrecognized status', () => {
    const history = {
      'bridge-1': buildHistoryItem({
        next: [{ operation: MoneyAccountAction.Deposit }],
        status: { status: 'UNKNOWN', srcChain: { txHash: TX_HASH } },
      }),
    };
    const { onHistory } = trackBridgeTx(buildTx(), history);

    onHistory({ txHistory: history }, jest.fn());

    expect(mockShowToast).not.toHaveBeenCalled();
  });
});
