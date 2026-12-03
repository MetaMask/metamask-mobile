import React from 'react';
import { renderHook } from '@testing-library/react-hooks';
import {
  TransactionStatus,
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import { ToastContext } from '../../../../component-library/components/Toast';
import type { ToastRef } from '../../../../component-library/components/Toast/Toast.types';
import Routes from '../../../../constants/navigation/Routes';
import Engine from '../../../../core/Engine';
import { mockTheme } from '../../../../util/theme';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): shared activity type-filter; route-isolation backlog
import { ActivityTypeFilter } from '../../../Views/ActivityScreen/types';
import { ConfirmationLoader } from '../../../Views/confirmations/components/confirm/confirm-component';
import { KALSHI_VENUE_ID } from '../adapters/remote/KalshiRemoteAdapter';
import {
  BASE_DEPOSIT_NETWORK,
  BASE_SEPOLIA_DEPOSIT_NETWORK,
} from '../config/depositEnvironment';
import { depositTransferRequestId } from '../funding/deposit/depositTransferExecutor';
import { makeFailedDeposit } from '../funding/deposit/testUtils';
import {
  addPayDepositSession,
  clearPayDepositSessions,
  removePayDepositSession,
} from '../funding/payDeposit/payDepositSessions';
import type { StartPayDepositOptions } from '../funding/payDeposit/startPayDeposit';
import type {
  PredictAmount,
  PredictDepositOperation,
  PredictEntityId,
  PredictHex,
  PredictTimestamp,
} from '../types';
import {
  clearDepositToastAnnouncements,
  isDepositAnnouncedByToast,
} from './depositAnnouncements';
import { usePredictDepositToastRegistrations } from './usePredictDepositToastRegistrations';

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
const mockNavigateToConfirmation = jest.fn();
const mockStartPayDeposit = jest.fn<boolean, [StartPayDepositOptions]>(
  () => true,
);
const mockFindPayDepositNetworkClientId = jest.fn<string | undefined, [number]>(
  () => 'base-mainnet',
);
const mockSelectPredictAvailability = jest.fn(() => true);
const mockSelectActiveVenue = jest.fn(() => ({
  status: 'ready' as const,
  venue: KALSHI_VENUE_ID,
}));
const mockSelectEvmAddress = jest.fn<string | undefined, [unknown]>(
  () => '0x1111111111111111111111111111111111111111',
);

const mockStore = {
  getState: jest.fn(() => ({})),
};

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useStore: () => mockStore,
}));

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    navigate: mockNavigate,
    goBack: mockGoBack,
  }),
}));

jest.mock('../../../../../locales/i18n', () => ({
  strings: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));

jest.mock('../../../../util/theme', () => ({
  ...jest.requireActual('../../../../util/theme'),
  useAppThemeFromContext: () => mockTheme,
}));

jest.mock('../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      TransactionController: {
        state: { transactions: [] },
      },
    },
  },
}));

jest.mock('../../../../selectors/accountsController', () => ({
  ...jest.requireActual('../../../../selectors/accountsController'),
  selectEvmAddress: (state: unknown) => mockSelectEvmAddress(state),
}));

jest.mock('../../../Views/confirmations/hooks/useConfirmNavigation', () => ({
  useConfirmNavigation: () => ({
    navigateToConfirmation: mockNavigateToConfirmation,
  }),
}));

jest.mock('../availability/selectPredictAvailability', () => ({
  selectPredictAvailability: () => mockSelectPredictAvailability(),
}));

jest.mock('../implementation/activeVenue', () => ({
  selectActiveVenue: () => mockSelectActiveVenue(),
}));

jest.mock('../funding/payDeposit', () => ({
  getPayDepositSession: (id: string | undefined) =>
    jest
      .requireActual('../funding/payDeposit/payDepositSessions')
      .getPayDepositSession(id),
  findPayDepositNetworkClientId: (chainId: number) =>
    mockFindPayDepositNetworkClientId(chainId),
  startPayDeposit: (options: StartPayDepositOptions) =>
    mockStartPayDeposit(options),
}));

const SENDER: PredictHex = '0x1111111111111111111111111111111111111111';
const OTHER_SENDER: PredictHex = '0x2222222222222222222222222222222222222222';
const TX_ID = 'tx-kalshi-deposit-1';
const OPERATION_ID = '019a7c3e-5c1a-7d2e-9a40-3f1c2b0d4e5f' as PredictEntityId;
const TX_HASH: PredictHex = `0x${'ab'.repeat(32)}`;
const USER_REJECTED_ERROR = {
  name: 'Error',
  code: '4001',
  message: 'User rejected the request.',
};
const FAILED_LABELS = [
  { label: 'predict.deposit.error_title', isBold: true },
  { label: '\n', isBold: false },
  { label: 'predict.deposit.error_description', isBold: false },
];
const UNKNOWN_LABELS = [
  { label: 'predict_next.deposit.notification.unknown_title', isBold: true },
  { label: '\n', isBold: false },
  {
    label: 'predict_next.deposit.notification.unknown_description',
    isBold: false,
  },
];

const showToast = jest.fn();
const closeToast = jest.fn();
const toastRef = {
  current: { showToast, closeToast },
} as unknown as React.RefObject<ToastRef>;

const shownToast = (index: number) => showToast.mock.calls[index][0];

const makePayTx = (
  overrides: Partial<TransactionMeta> = {},
): TransactionMeta => ({
  id: TX_ID,
  chainId: '0x2105',
  networkClientId: 'base-mainnet',
  status: TransactionStatus.approved,
  time: Date.now(),
  type: TransactionType.predictKalshiDeposit,
  requestId: depositTransferRequestId(OPERATION_ID),
  txParams: {
    from: SENDER,
    to: BASE_DEPOSIT_NETWORK.usdc.address,
    data: '0xa9059cbb',
    value: '0x0',
  },
  ...overrides,
});

const makeCompletedDeposit = (
  overrides: Partial<PredictDepositOperation> = {},
): PredictDepositOperation => ({
  operationId: OPERATION_ID,
  status: 'completed',
  amount: '25.50' as PredictAmount,
  chainId: BASE_DEPOSIT_NETWORK.chainId,
  tokenContract: BASE_DEPOSIT_NETWORK.usdc.address,
  depositAddress: '0x3b0b371ae3cb08f272b87319684f6518b3b313a0',
  planExpiresAt: '2026-11-13T12:15:00.000Z' as PredictTimestamp,
  txHash: `0x${'ab'.repeat(32)}`,
  createdAt: '2026-11-13T12:00:00.000Z' as PredictTimestamp,
  next: { kind: 'done' },
  ...overrides,
});

const registerSession = (txId = TX_ID, from: PredictHex = SENDER): void => {
  addPayDepositSession({
    transactionId: txId,
    venueId: KALSHI_VENUE_ID,
    from,
    network: BASE_DEPOSIT_NETWORK,
    networkClientId: 'base-mainnet',
    deposit: {
      ...makeCompletedDeposit(),
      status: 'awaiting_transfer',
    },
  });
};

const renderHandlers = () => {
  const { result } = renderHook(() => usePredictDepositToastRegistrations(), {
    wrapper: ({ children }: { children: React.ReactNode }) =>
      React.createElement(
        ToastContext.Provider,
        { value: { toastRef } },
        children,
      ),
  });
  const byEvent = new Map(
    result.current.map((registration) => [
      registration.eventName,
      registration.handler,
    ]),
  );
  const onTxStatusUpdated = byEvent.get(
    'TransactionController:transactionStatusUpdated',
  );
  const onDepositResolved = byEvent.get(
    'PredictFundingService:depositResolved',
  );
  if (!onTxStatusUpdated || !onDepositResolved) {
    throw new Error('Expected deposit toast registrations to be defined');
  }
  return { onTxStatusUpdated, onDepositResolved };
};

describe('usePredictDepositToastRegistrations', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    clearPayDepositSessions();
    clearDepositToastAnnouncements();
    mockSelectPredictAvailability.mockReturnValue(true);
    mockSelectActiveVenue.mockReturnValue({
      status: 'ready',
      venue: KALSHI_VENUE_ID,
    });
    mockSelectEvmAddress.mockReturnValue(SENDER);
    mockFindPayDepositNetworkClientId.mockReturnValue('base-mainnet');
    mockStartPayDeposit.mockReturnValue(true);
    (
      Engine.context.TransactionController as unknown as {
        state: { transactions: TransactionMeta[] };
      }
    ).state.transactions = [];
  });

  afterEach(() => {
    clearPayDepositSessions();
  });
  describe('pending toast', () => {
    it('shows the pending toast with Track when a tracked direct Base USDC deposit is approved', () => {
      registerSession();
      const { onTxStatusUpdated } = renderHandlers();

      onTxStatusUpdated({ transactionMeta: makePayTx() }, showToast);

      expect(showToast).toHaveBeenCalledTimes(1);
      expect(showToast).toHaveBeenCalledWith(
        expect.objectContaining({
          iconName: 'Loading',
          labelOptions: [
            { label: 'predict.deposit.adding_funds', isBold: true },
            { label: '\n', isBold: false },
            {
              label: 'predict_next.deposit.notification.pending_description',
              isBold: false,
            },
          ],
          closeButtonOptions: expect.objectContaining({
            label: 'predict.deposit.track',
            onPress: expect.any(Function),
          }),
        }),
      );

      shownToast(0).closeButtonOptions.onPress();

      expect(closeToast).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith(Routes.TRANSACTIONS_VIEW, {
        screen: Routes.TRANSACTIONS_VIEW,
        params: { initialTypeFilter: ActivityTypeFilter.Predictions },
      });
      expect(mockNavigate).toHaveBeenCalledWith(Routes.ACTIVITY_DETAILS, {
        chainId: 'eip155:8453',
        txIdentifier: TX_ID,
      });
    });

    it('records the deposit as announced so the status line does not announce it again', () => {
      registerSession();
      const { onTxStatusUpdated } = renderHandlers();

      onTxStatusUpdated({ transactionMeta: makePayTx() }, showToast);

      expect(isDepositAnnouncedByToast(OPERATION_ID)).toBe(true);
    });

    it('shows the pending toast immediately at approval for a Relay route before submission', () => {
      registerSession();
      const { onTxStatusUpdated } = renderHandlers();
      const relayTx = makePayTx({
        isExternalSign: true,
        hash: undefined,
        status: TransactionStatus.approved,
      });

      onTxStatusUpdated({ transactionMeta: relayTx }, showToast);

      expect(showToast).toHaveBeenCalledTimes(1);
      expect(shownToast(0).labelOptions[0].label).toBe(
        'predict.deposit.adding_funds',
      );
    });

    it('shows the pending toast once even if approved and submitted events repeat', () => {
      registerSession();
      const { onTxStatusUpdated } = renderHandlers();

      onTxStatusUpdated({ transactionMeta: makePayTx() }, showToast);
      onTxStatusUpdated({ transactionMeta: makePayTx() }, showToast);
      onTxStatusUpdated(
        {
          transactionMeta: makePayTx({
            status: TransactionStatus.submitted,
            hash: TX_HASH,
          }),
        },
        showToast,
      );
      onTxStatusUpdated(
        {
          transactionMeta: makePayTx({
            status: TransactionStatus.confirmed,
            hash: TX_HASH,
          }),
        },
        showToast,
      );

      expect(showToast).toHaveBeenCalledTimes(1);
    });

    it('does not show the pending toast on relaunch when no session is tracked', () => {
      const { onTxStatusUpdated } = renderHandlers();

      onTxStatusUpdated({ transactionMeta: makePayTx() }, showToast);

      expect(showToast).not.toHaveBeenCalled();
    });

    it('ignores plain tokenMethodTransfer transactions from the sandbox or fallback path', () => {
      registerSession();
      const { onTxStatusUpdated } = renderHandlers();

      onTxStatusUpdated(
        {
          transactionMeta: makePayTx({
            type: TransactionType.tokenMethodTransfer,
          }),
        },
        showToast,
      );

      expect(showToast).not.toHaveBeenCalled();
    });
  });

  describe('success toast', () => {
    it('shows the success toast when PredictFundingService resolves a deposit as completed', () => {
      const { onDepositResolved } = renderHandlers();

      onDepositResolved(
        { venueId: KALSHI_VENUE_ID, deposit: makeCompletedDeposit() },
        showToast,
      );

      expect(showToast).toHaveBeenCalledTimes(1);
      expect(showToast).toHaveBeenCalledWith(
        expect.objectContaining({
          iconName: 'Confirmation',
          iconColor: mockTheme.colors.success.default,
          labelOptions: [
            { label: 'predict.deposit.ready_to_trade', isBold: true },
            { label: '\n', isBold: false },
            {
              label:
                'predict.deposit.account_ready_description:{"amount":"$25.50"}',
              isBold: false,
            },
          ],
        }),
      );
    });

    it('falls back to account_ready when the completed deposit amount is zero', () => {
      const { onDepositResolved } = renderHandlers();

      onDepositResolved(
        {
          venueId: KALSHI_VENUE_ID,
          deposit: makeCompletedDeposit({ amount: '0.00' as PredictAmount }),
        },
        showToast,
      );

      expect(showToast).toHaveBeenCalledWith(
        expect.objectContaining({
          labelOptions: [
            { label: 'predict.deposit.ready_to_trade', isBold: true },
            { label: '\n', isBold: false },
            { label: 'predict.deposit.account_ready', isBold: false },
          ],
        }),
      );
    });
  });

  describe('failure toast and Retry', () => {
    it('shows the failed toast with Retry when an approved transfer fails before it has a hash', () => {
      registerSession();
      const { onTxStatusUpdated } = renderHandlers();

      onTxStatusUpdated({ transactionMeta: makePayTx() }, showToast);
      removePayDepositSession(TX_ID);
      onTxStatusUpdated(
        {
          transactionMeta: makePayTx({
            status: TransactionStatus.failed,
            error: { name: 'Error', message: 'quote expired' },
          }),
        },
        showToast,
      );

      expect(showToast).toHaveBeenCalledTimes(2);
      expect(shownToast(1)).toEqual(
        expect.objectContaining({
          iconName: 'Danger',
          labelOptions: FAILED_LABELS,
          linkButtonOptions: {
            label: 'predict.deposit.try_again',
            onPress: expect.any(Function),
          },
        }),
      );

      shownToast(1).linkButtonOptions.onPress();

      expect(closeToast).toHaveBeenCalledTimes(1);
      expect(mockStartPayDeposit).toHaveBeenCalledTimes(1);
      const [startOptions] = mockStartPayDeposit.mock.calls[0];
      expect(startOptions.venueId).toBe(KALSHI_VENUE_ID);
      expect(startOptions.from).toBe(SENDER);
      expect(startOptions.network).toBe(BASE_DEPOSIT_NETWORK);

      startOptions.presentConfirmation();
      expect(mockNavigateToConfirmation).toHaveBeenCalledWith({
        loader: ConfirmationLoader.CustomAmount,
        stack: Routes.PREDICT.ROOT,
      });

      startOptions.dismissConfirmation();
      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });

    it('shows the failed toast when an approved transfer is dropped before it has a hash', () => {
      registerSession();
      const { onTxStatusUpdated } = renderHandlers();

      onTxStatusUpdated({ transactionMeta: makePayTx() }, showToast);
      removePayDepositSession(TX_ID);
      onTxStatusUpdated(
        { transactionMeta: makePayTx({ status: TransactionStatus.dropped }) },
        showToast,
      );

      expect(showToast).toHaveBeenCalledTimes(2);
      expect(shownToast(1).labelOptions).toEqual(FAILED_LABELS);
    });

    it('does not show a failure toast on wallet rejection', () => {
      registerSession();
      const { onTxStatusUpdated } = renderHandlers();

      onTxStatusUpdated(
        {
          transactionMeta: makePayTx({
            status: TransactionStatus.rejected,
            error: USER_REJECTED_ERROR,
          }),
        },
        showToast,
      );

      expect(showToast).not.toHaveBeenCalled();
    });

    it('does not show a failure toast when a failed transaction carries a user rejection error', () => {
      registerSession();
      const { onTxStatusUpdated } = renderHandlers();

      onTxStatusUpdated({ transactionMeta: makePayTx() }, showToast);
      onTxStatusUpdated(
        {
          transactionMeta: makePayTx({
            status: TransactionStatus.failed,
            error: USER_REJECTED_ERROR,
          }),
        },
        showToast,
      );

      expect(showToast).toHaveBeenCalledTimes(1);
    });

    it('does not show a failure toast when a transaction fails before approval', () => {
      registerSession();
      const { onTxStatusUpdated } = renderHandlers();

      onTxStatusUpdated(
        {
          transactionMeta: makePayTx({
            status: TransactionStatus.failed,
            hash: undefined,
            submittedTime: undefined,
            error: { name: 'Error', message: 'internal setup failure' },
          }),
        },
        showToast,
      );

      expect(showToast).not.toHaveBeenCalled();
    });

    it('deduplicates failed toasts when both a transfer failure and depositResolved failed fire', () => {
      registerSession();
      const { onTxStatusUpdated, onDepositResolved } = renderHandlers();

      onTxStatusUpdated({ transactionMeta: makePayTx() }, showToast);
      onTxStatusUpdated(
        {
          transactionMeta: makePayTx({
            status: TransactionStatus.failed,
            error: { name: 'Error', message: 'quote expired' },
          }),
        },
        showToast,
      );
      onDepositResolved(
        {
          venueId: KALSHI_VENUE_ID,
          deposit: makeFailedDeposit({
            operationId: OPERATION_ID,
            chainId: BASE_DEPOSIT_NETWORK.chainId,
          }),
        },
        showToast,
      );

      expect(showToast).toHaveBeenCalledTimes(2);
    });

    it('shows the failed toast without Retry when the sender differs from the selected account', () => {
      registerSession(TX_ID, OTHER_SENDER);
      const { onTxStatusUpdated } = renderHandlers();

      onTxStatusUpdated(
        { transactionMeta: makePayTx({ txParams: { from: OTHER_SENDER } }) },
        showToast,
      );
      onTxStatusUpdated(
        {
          transactionMeta: makePayTx({
            status: TransactionStatus.failed,
            txParams: { from: OTHER_SENDER },
            error: { name: 'Error', message: 'quote expired' },
          }),
        },
        showToast,
      );

      expect(shownToast(1).labelOptions).toEqual(FAILED_LABELS);
      expect(shownToast(1).linkButtonOptions).toBeUndefined();
    });

    it('shows the failed toast without Retry when the Active Venue switched away from Kalshi', () => {
      registerSession();
      mockSelectActiveVenue.mockReturnValue({
        status: 'ready',
        venue: 'polymarket' as typeof KALSHI_VENUE_ID,
      });
      const { onTxStatusUpdated } = renderHandlers();

      onTxStatusUpdated({ transactionMeta: makePayTx() }, showToast);
      onTxStatusUpdated(
        {
          transactionMeta: makePayTx({
            status: TransactionStatus.failed,
            error: { name: 'Error', message: 'quote expired' },
          }),
        },
        showToast,
      );

      expect(shownToast(1).labelOptions).toEqual(FAILED_LABELS);
      expect(shownToast(1).linkButtonOptions).toBeUndefined();
    });

    it('shows the failed toast without MetaMask Pay Retry when a sandbox deposit resolves as failed', () => {
      const { onDepositResolved } = renderHandlers();

      onDepositResolved(
        {
          venueId: KALSHI_VENUE_ID,
          deposit: makeFailedDeposit({
            chainId: BASE_SEPOLIA_DEPOSIT_NETWORK.chainId,
          }),
        },
        showToast,
      );

      expect(showToast).toHaveBeenCalledTimes(1);
      expect(shownToast(0).labelOptions).toEqual(FAILED_LABELS);
      expect(shownToast(0).linkButtonOptions).toBeUndefined();
    });

    it('shows the failed toast with Retry when a production deposit resolves as failed', () => {
      const { onDepositResolved } = renderHandlers();

      onDepositResolved(
        {
          venueId: KALSHI_VENUE_ID,
          deposit: makeFailedDeposit({
            chainId: BASE_DEPOSIT_NETWORK.chainId,
          }),
        },
        showToast,
      );

      expect(showToast).toHaveBeenCalledTimes(1);
      expect(shownToast(0).labelOptions).toEqual(FAILED_LABELS);
      expect(shownToast(0).linkButtonOptions).toEqual({
        label: 'predict.deposit.try_again',
        onPress: expect.any(Function),
      });
    });
  });

  describe('unknown outcome toast', () => {
    it.each([
      [
        'failed with a hash',
        { status: TransactionStatus.failed, hash: TX_HASH },
      ],
      [
        'dropped after submission',
        { status: TransactionStatus.dropped, submittedTime: 1_700_000_000 },
      ],
    ])(
      'shows the unknown outcome toast with Track and no retry when a submitted transfer is %s',
      (_case, overrides) => {
        registerSession();
        const { onTxStatusUpdated } = renderHandlers();

        onTxStatusUpdated({ transactionMeta: makePayTx() }, showToast);
        onTxStatusUpdated({ transactionMeta: makePayTx(overrides) }, showToast);

        expect(showToast).toHaveBeenCalledTimes(2);
        expect(shownToast(1)).toEqual(
          expect.objectContaining({
            iconName: 'Info',
            labelOptions: UNKNOWN_LABELS,
            linkButtonOptions: {
              label: 'predict.deposit.track',
              onPress: expect.any(Function),
            },
          }),
        );

        shownToast(1).linkButtonOptions.onPress();

        expect(closeToast).toHaveBeenCalledTimes(1);
        expect(mockStartPayDeposit).not.toHaveBeenCalled();
        expect(mockNavigate).toHaveBeenCalledWith(Routes.ACTIVITY_DETAILS, {
          chainId: 'eip155:8453',
          txIdentifier: TX_ID,
        });
      },
    );

    it('shows the unknown outcome toast when a transfer fails without a hash after its MetaMask Pay route went out', () => {
      registerSession();
      const { onTxStatusUpdated } = renderHandlers();

      onTxStatusUpdated({ transactionMeta: makePayTx() }, showToast);
      onTxStatusUpdated(
        {
          transactionMeta: makePayTx({
            status: TransactionStatus.failed,
            metamaskPay: { sourceHash: TX_HASH },
          }),
        },
        showToast,
      );

      expect(showToast).toHaveBeenCalledTimes(2);
      expect(shownToast(1).labelOptions).toEqual(UNKNOWN_LABELS);
      expect(shownToast(1).linkButtonOptions.label).toBe(
        'predict.deposit.track',
      );
    });

    it('shows the failed toast when Kalshi later confirms the failure', () => {
      registerSession();
      const { onTxStatusUpdated, onDepositResolved } = renderHandlers();

      onTxStatusUpdated({ transactionMeta: makePayTx() }, showToast);
      onTxStatusUpdated(
        {
          transactionMeta: makePayTx({
            status: TransactionStatus.failed,
            hash: TX_HASH,
          }),
        },
        showToast,
      );
      onDepositResolved(
        {
          venueId: KALSHI_VENUE_ID,
          deposit: makeFailedDeposit({
            operationId: OPERATION_ID,
            chainId: BASE_DEPOSIT_NETWORK.chainId,
          }),
        },
        showToast,
      );

      expect(showToast).toHaveBeenCalledTimes(3);
      expect(shownToast(1).labelOptions).toEqual(UNKNOWN_LABELS);
      expect(shownToast(2).labelOptions).toEqual(FAILED_LABELS);
    });

    it('shows the completed toast when Kalshi credits the transfer after all', () => {
      registerSession();
      const { onTxStatusUpdated, onDepositResolved } = renderHandlers();

      onTxStatusUpdated({ transactionMeta: makePayTx() }, showToast);
      onTxStatusUpdated(
        {
          transactionMeta: makePayTx({
            status: TransactionStatus.failed,
            hash: TX_HASH,
          }),
        },
        showToast,
      );
      onDepositResolved(
        { venueId: KALSHI_VENUE_ID, deposit: makeCompletedDeposit() },
        showToast,
      );

      expect(showToast).toHaveBeenCalledTimes(3);
      expect(shownToast(2).labelOptions[0].label).toBe(
        'predict.deposit.ready_to_trade',
      );
    });

    it('shows nothing for a wallet failure that arrives after Kalshi credited the deposit', () => {
      registerSession();
      const { onTxStatusUpdated, onDepositResolved } = renderHandlers();

      onTxStatusUpdated({ transactionMeta: makePayTx() }, showToast);
      onDepositResolved(
        { venueId: KALSHI_VENUE_ID, deposit: makeCompletedDeposit() },
        showToast,
      );
      onTxStatusUpdated(
        {
          transactionMeta: makePayTx({
            status: TransactionStatus.failed,
            hash: TX_HASH,
          }),
        },
        showToast,
      );

      expect(showToast).toHaveBeenCalledTimes(2);
    });
  });

  describe('abandoned deposits', () => {
    it('shows nothing when Kalshi resolves a deposit the user rejected before approval', () => {
      registerSession();
      const { onTxStatusUpdated, onDepositResolved } = renderHandlers();

      onTxStatusUpdated(
        {
          transactionMeta: makePayTx({
            status: TransactionStatus.rejected,
            error: USER_REJECTED_ERROR,
          }),
        },
        showToast,
      );
      onDepositResolved(
        { venueId: KALSHI_VENUE_ID, deposit: makeCompletedDeposit() },
        showToast,
      );
      onDepositResolved(
        {
          venueId: KALSHI_VENUE_ID,
          deposit: makeFailedDeposit({ operationId: OPERATION_ID }),
        },
        showToast,
      );

      expect(showToast).not.toHaveBeenCalled();
    });

    it('shows nothing when the funding service advances a cancelled deposit with no approved transfer', () => {
      const { onDepositResolved } = renderHandlers();

      onDepositResolved(
        {
          venueId: KALSHI_VENUE_ID,
          deposit: makeCompletedDeposit({ status: 'cancelled' }),
        },
        showToast,
      );
      onDepositResolved(
        { venueId: KALSHI_VENUE_ID, deposit: makeCompletedDeposit() },
        showToast,
      );

      expect(showToast).not.toHaveBeenCalled();
    });

    it('still shows the completed toast for a deposit whose transfer the user approved before it was cancelled', () => {
      registerSession();
      const { onTxStatusUpdated, onDepositResolved } = renderHandlers();

      onTxStatusUpdated({ transactionMeta: makePayTx() }, showToast);
      onDepositResolved(
        {
          venueId: KALSHI_VENUE_ID,
          deposit: makeCompletedDeposit({ status: 'cancelled' }),
        },
        showToast,
      );
      onDepositResolved(
        { venueId: KALSHI_VENUE_ID, deposit: makeCompletedDeposit() },
        showToast,
      );

      expect(showToast).toHaveBeenCalledTimes(2);
      expect(shownToast(1).labelOptions[0].label).toBe(
        'predict.deposit.ready_to_trade',
      );
    });
  });
});
