import { act } from '@testing-library/react-native';
import {
  TransactionStatus,
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import ExtendedKeyringTypes from '../../../../../constants/keyringTypes';
import Engine from '../../../../../core/Engine';
import ReduxService from '../../../../../core/redux';
import type { RootState } from '../../../../../reducers';
import { renderHookWithProvider } from '../../../../../util/test/renderWithProvider';
import { strings } from '../../../../../../locales/i18n';
import { BASE_DEPOSIT_NETWORK } from '../../config/depositEnvironment';
import { PredictError, PredictErrorCode } from '../../errors';
import type {
  PredictAmount,
  PredictDepositOperation,
  PredictEntityId,
  PredictHex,
  PredictTimestamp,
  PredictVenueId,
} from '../../types';
import { depositTransferRequestId } from '../deposit/depositTransferExecutor';
import { encodeUsdcTransfer } from '../deposit/usdcTransfer';
import {
  addPayDepositSession,
  clearPayDepositSessions,
  updatePayDepositSession,
} from './payDepositSessions';
import {
  isPredictDepositTransaction,
  preparePredictDepositTransfer,
  usePredictDepositConfirmation,
} from './predictDepositConfirmation';

jest.mock('../../../../../core/Engine', () => ({
  context: {
    TransactionController: { state: { transactions: [] } },
  },
  controllerMessenger: { call: jest.fn() },
}));

jest.mock('../../../../../core/redux', () => ({
  __esModule: true,
  default: { store: { getState: jest.fn(() => ({})) } },
}));

jest.mock('../../../../../selectors/accountsController', () => ({
  ...jest.requireActual('../../../../../selectors/accountsController'),
  selectInternalAccounts: jest.fn(() => []),
}));

const VENUE_ID = 'kalshi' as PredictVenueId;
const FROM: PredictHex = '0x1111111111111111111111111111111111111111';
const USDC = BASE_DEPOSIT_NETWORK.usdc.address;
const DEPOSIT_ADDRESS: PredictHex =
  '0x3b0b371ae3cb08f272b87319684f6518b3b313a0';
const OPERATION_ID = '019a7c3e-5c1a-7d2e-9a40-3f1c2b0d4e5f';
const TRANSACTION_ID = 'tx-pay-deposit';
const AMOUNT = '25.50' as PredictAmount;
const NOW = Date.parse('2026-11-30T12:00:00.000Z');
const EXPIRES_AT = '2026-11-30T12:15:00.000Z' as PredictTimestamp;

const transaction = {
  id: TRANSACTION_ID,
  chainId: '0x2105',
  status: TransactionStatus.unapproved,
  type: TransactionType.predictKalshiDeposit,
  requestId: depositTransferRequestId(OPERATION_ID),
  txParams: {
    from: FROM,
    to: USDC,
    data: encodeUsdcTransfer(DEPOSIT_ADDRESS, AMOUNT),
    value: '0x0',
  },
} as unknown as TransactionMeta;

const deposit = {
  operationId: OPERATION_ID as PredictEntityId,
  status: 'awaiting_transfer',
  amount: AMOUNT,
  chainId: 8453,
  tokenContract: USDC,
  depositAddress: DEPOSIT_ADDRESS,
  planExpiresAt: EXPIRES_AT,
  txHash: null,
  createdAt: '2026-11-30T12:00:00.000Z' as PredictTimestamp,
  next: {
    kind: 'wallet_transfer',
    chainId: 8453,
    tokenContract: USDC,
    amount: AMOUNT,
    depositAddress: DEPOSIT_ADDRESS,
    planExpiresAt: EXPIRES_AT,
  },
} as PredictDepositOperation;

const stateWithKeyrings = (
  keyrings: { type: string; accounts: string[] }[],
): RootState =>
  ({
    engine: {
      backgroundState: {
        KeyringController: { isUnlocked: true, keyrings },
      },
    },
  }) as unknown as RootState;

const HD_FUNDING_WALLET = stateWithKeyrings([
  { type: ExtendedKeyringTypes.hd, accounts: [FROM] },
]);
const MFA_FUNDING_WALLET = stateWithKeyrings([
  { type: ExtendedKeyringTypes.mpcMoney, accounts: [FROM] },
]);

const addSession = () =>
  addPayDepositSession({
    transactionId: TRANSACTION_ID,
    venueId: VENUE_ID,
    from: FROM,
    network: BASE_DEPOSIT_NETWORK,
    networkClientId: 'base-mainnet',
  });

const preparePlan = () =>
  updatePayDepositSession(TRANSACTION_ID, {
    deposit,
    plan: {
      chainId: 8453,
      tokenContract: USDC,
      amount: AMOUNT,
      depositAddress: DEPOSIT_ADDRESS,
      planExpiresAt: EXPIRES_AT,
    },
  });

describe('isPredictDepositTransaction', () => {
  beforeEach(() => {
    clearPayDepositSessions();
  });

  it('answers true for a transfer the PredictNext launcher tracks', () => {
    addSession();

    const result = isPredictDepositTransaction(transaction);

    expect(result).toBe(true);
  });

  it('answers false for any other transfer', () => {
    const result = isPredictDepositTransaction(transaction);

    expect(result).toBe(false);
  });

  it('answers false for a token transfer even when the registry has a session for its ID', () => {
    addSession();

    const result = isPredictDepositTransaction({
      ...transaction,
      type: TransactionType.tokenMethodTransfer,
    });

    expect(result).toBe(false);
  });
});

describe('preparePredictDepositTransfer', () => {
  const callMock = jest.mocked(Engine.controllerMessenger.call);

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(ReduxService.store.getState).mockReturnValue(HD_FUNDING_WALLET);
    clearPayDepositSessions();
    addSession();
  });

  it('throws the unsupported account copy before signing for an MFA Funding Wallet', async () => {
    jest
      .mocked(ReduxService.store.getState)
      .mockReturnValue(MFA_FUNDING_WALLET);

    await expect(
      preparePredictDepositTransfer(transaction, '25.50'),
    ).rejects.toThrow(
      strings('predict_next.deposit.pay_errors.account_unsupported'),
    );

    expect(callMock).not.toHaveBeenCalled();
  });

  it('throws the minimum copy for an amount under $1', async () => {
    await expect(
      preparePredictDepositTransfer(transaction, '0.50'),
    ).rejects.toThrow(strings('predict_next.deposit.pay_errors.minimum'));

    expect(callMock).not.toHaveBeenCalled();
  });

  it('throws the in-progress copy when another deposit is open', async () => {
    callMock.mockRejectedValue(
      PredictError.from(PredictErrorCode.DEPOSIT_IN_PROGRESS),
    );

    await expect(
      preparePredictDepositTransfer(transaction, '25.50'),
    ).rejects.toThrow(strings('predict_next.deposit.pay_errors.in_progress'));
  });

  it('throws the generic failure copy once the screen has closed', async () => {
    clearPayDepositSessions();

    await expect(
      preparePredictDepositTransfer(transaction, '25.50'),
    ).rejects.toThrow(strings('predict_next.deposit.failed'));
  });
});

describe('usePredictDepositConfirmation', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(NOW);
    clearPayDepositSessions();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('answers that a transfer without a session is no Predict deposit', () => {
    const { result } = renderHookWithProvider(
      () => usePredictDepositConfirmation(transaction),
      { state: HD_FUNDING_WALLET },
    );

    expect(result.current).toStrictEqual({ isPredictDeposit: false });
  });

  it('answers that a non-Kalshi transfer is no Predict deposit even when a session exists', () => {
    addSession();
    const { result } = renderHookWithProvider(
      () =>
        usePredictDepositConfirmation({
          ...transaction,
          type: TransactionType.tokenMethodTransfer,
        }),
      { state: HD_FUNDING_WALLET },
    );

    expect(result.current).toStrictEqual({ isPredictDeposit: false });
  });

  it('keeps Add funds blocked until Continue prepares a plan', () => {
    addSession();
    const { result } = renderHookWithProvider(
      () => usePredictDepositConfirmation(transaction),
      { state: HD_FUNDING_WALLET },
    );
    expect(result.current).toStrictEqual({
      isPredictDeposit: true,
      isAccountSupported: true,
      minimumAmountUsd: 1,
      submit: 'not_ready',
    });

    act(() => {
      preparePlan();
    });

    expect(result.current).toMatchObject({ submit: 'ready' });
  });

  it('blocks Add funds once two minutes or less remain on the plan', () => {
    addSession();
    preparePlan();
    const { result } = renderHookWithProvider(
      () => usePredictDepositConfirmation(transaction),
      { state: HD_FUNDING_WALLET },
    );
    expect(result.current).toMatchObject({ submit: 'ready' });

    act(() => {
      jest.advanceTimersByTime(13 * 60_000 + 1);
    });

    expect(result.current).toMatchObject({ submit: 'expiring' });
  });

  it('marks a Funding Wallet whose signing requires MFA as unsupported', () => {
    addSession();

    const { result } = renderHookWithProvider(
      () => usePredictDepositConfirmation(transaction),
      { state: MFA_FUNDING_WALLET },
    );

    expect(result.current).toMatchObject({
      isPredictDeposit: true,
      isAccountSupported: false,
    });
  });
});
