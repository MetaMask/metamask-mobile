import { renderHook } from '@testing-library/react-hooks';
import { toast, ToastSeverity } from '@metamask/design-system-react-native';
import {
  TransactionStatus,
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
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
  const { result } = renderHook(() => usePredictDepositToastRegistrations());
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
  const showToast = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    clearPayDepositSessions();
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
    it('shows Legacy pending toast with Track when a tracked direct Base USDC deposit is approved', () => {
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
              label: 'predict.deposit.available_in_minutes:{"minutes":1}',
              isBold: false,
            },
          ],
          closeButtonOptions: expect.objectContaining({
            label: 'predict.deposit.track',
            onPress: expect.any(Function),
          }),
        }),
      );

      showToast.mock.calls[0][0].closeButtonOptions.onPress();

      expect(mockNavigate).toHaveBeenCalledWith(Routes.TRANSACTIONS_VIEW, {
        screen: Routes.TRANSACTIONS_VIEW,
        params: { initialTypeFilter: ActivityTypeFilter.Predictions },
      });
      expect(mockNavigate).toHaveBeenCalledWith(Routes.ACTIVITY_DETAILS, {
        chainId: 'eip155:8453',
        txIdentifier: TX_ID,
      });
    });

    it('shows Legacy pending toast immediately at approval for a Relay route before submission', () => {
      registerSession();
      const { onTxStatusUpdated } = renderHandlers();
      const relayTx = makePayTx({
        isExternalSign: true,
        hash: undefined,
        status: TransactionStatus.approved,
      });

      onTxStatusUpdated({ transactionMeta: relayTx }, showToast);

      expect(showToast).toHaveBeenCalledTimes(1);
      expect(showToast.mock.calls[0][0].labelOptions[0].label).toBe(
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
            hash: `0x${'ab'.repeat(32)}`,
          }),
        },
        showToast,
      );
      onTxStatusUpdated(
        {
          transactionMeta: makePayTx({
            status: TransactionStatus.confirmed,
            hash: `0x${'ab'.repeat(32)}`,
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
    it('shows Legacy success toast when PredictFundingService resolves a deposit as completed', () => {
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
    it('shows Legacy error toast with Retry when an approved deposit transfer fails', () => {
      registerSession();
      const { onTxStatusUpdated } = renderHandlers();

      onTxStatusUpdated({ transactionMeta: makePayTx() }, showToast);
      removePayDepositSession(TX_ID);
      onTxStatusUpdated(
        {
          transactionMeta: makePayTx({
            status: TransactionStatus.failed,
            error: { name: 'Error', message: 'execution reverted' },
          }),
        },
        showToast,
      );

      expect(toast).toHaveBeenCalledTimes(1);
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'predict.deposit.error_title',
          description: 'predict.deposit.error_description',
          severity: ToastSeverity.Danger,
          actionButtonLabel: 'predict.deposit.try_again',
          actionButtonOnPress: expect.any(Function),
        }),
      );

      const retry = jest.mocked(toast).mock.calls[0][0].actionButtonOnPress;
      retry?.({} as never);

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

    it('shows Legacy error toast when an approved deposit transfer is dropped', () => {
      registerSession();
      const { onTxStatusUpdated } = renderHandlers();

      onTxStatusUpdated({ transactionMeta: makePayTx() }, showToast);
      removePayDepositSession(TX_ID);
      onTxStatusUpdated(
        {
          transactionMeta: makePayTx({
            status: TransactionStatus.dropped,
          }),
        },
        showToast,
      );

      expect(toast).toHaveBeenCalledTimes(1);
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'predict.deposit.error_title',
          description: 'predict.deposit.error_description',
          severity: ToastSeverity.Danger,
        }),
      );
    });

    it('does not show an error toast on wallet rejection', () => {
      registerSession();
      const { onTxStatusUpdated } = renderHandlers();

      onTxStatusUpdated(
        {
          transactionMeta: makePayTx({
            status: TransactionStatus.rejected,
            error: {
              name: 'Error',
              code: '4001',
              message: 'User rejected the request.',
            },
          }),
        },
        showToast,
      );

      expect(showToast).not.toHaveBeenCalled();
      expect(toast).not.toHaveBeenCalled();
    });

    it('does not show an error toast when a failed transaction carries a user rejection error', () => {
      registerSession();
      const { onTxStatusUpdated } = renderHandlers();

      onTxStatusUpdated({ transactionMeta: makePayTx() }, showToast);
      onTxStatusUpdated(
        {
          transactionMeta: makePayTx({
            status: TransactionStatus.failed,
            error: {
              name: 'Error',
              code: '4001',
              message: 'User rejected the request.',
            },
          }),
        },
        showToast,
      );

      expect(toast).not.toHaveBeenCalled();
    });

    it('does not show an error toast when a transaction fails before approval', () => {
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

      expect(toast).not.toHaveBeenCalled();
    });

    it('deduplicates error toasts when both transaction failure and depositResolved failed fire', () => {
      registerSession();
      const { onTxStatusUpdated, onDepositResolved } = renderHandlers();

      onTxStatusUpdated({ transactionMeta: makePayTx() }, showToast);
      onTxStatusUpdated(
        {
          transactionMeta: makePayTx({
            status: TransactionStatus.failed,
            error: { name: 'Error', message: 'reverted' },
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

      expect(toast).toHaveBeenCalledTimes(1);
    });

    it('shows error toast without Retry when sender differs from the selected account', () => {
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
            error: { name: 'Error', message: 'reverted' },
          }),
        },
        showToast,
      );

      expect(toast).toHaveBeenCalledWith(
        expect.not.objectContaining({
          actionButtonLabel: expect.anything(),
          actionButtonOnPress: expect.anything(),
        }),
      );
    });

    it('shows error toast without Retry when Active Venue switched away from Kalshi', () => {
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
            error: { name: 'Error', message: 'reverted' },
          }),
        },
        showToast,
      );

      expect(toast).toHaveBeenCalledWith(
        expect.not.objectContaining({
          actionButtonLabel: expect.anything(),
        }),
      );
    });

    it('shows error toast without MetaMask Pay Retry when a sandbox deposit resolves as failed', () => {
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

      expect(toast).toHaveBeenCalledTimes(1);
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'predict.deposit.error_title',
          description: 'predict.deposit.error_description',
          severity: ToastSeverity.Danger,
        }),
      );
      expect(toast).toHaveBeenCalledWith(
        expect.not.objectContaining({
          actionButtonLabel: expect.anything(),
        }),
      );
    });

    it('shows error toast with Retry when a production deposit resolves as failed', () => {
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

      expect(toast).toHaveBeenCalledTimes(1);
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'predict.deposit.error_title',
          description: 'predict.deposit.error_description',
          severity: ToastSeverity.Danger,
          actionButtonLabel: 'predict.deposit.try_again',
          actionButtonOnPress: expect.any(Function),
        }),
      );
    });
  });
});
