import { providerErrors } from '@metamask/rpc-errors';
import {
  TransactionStatus,
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import Engine from '../../../../../core/Engine';
import { BASE_DEPOSIT_NETWORK } from '../../config/depositEnvironment';
import type {
  PredictAmount,
  PredictDepositOperation,
  PredictEntityId,
  PredictHex,
  PredictTimestamp,
  PredictVenueId,
} from '../../types';
import { depositTransferRequestId } from '../deposit/depositTransferExecutor';
import {
  clearAllSessionDepositTransfers,
  getSessionDepositTransfer,
} from '../deposit/reconcileDepositTransfer';
import { encodeUsdcTransfer } from '../deposit/usdcTransfer';
import { flushMicrotasks } from '../deposit/testUtils';
import {
  clearPayDepositSessions,
  getPayDepositSession,
  updatePayDepositSession,
} from './payDepositSessions';
import { startPayDeposit } from './startPayDeposit';

jest.mock('../../../../../core/Engine', () => ({
  context: {
    TransactionController: {
      state: { transactions: [] },
      addTransaction: jest.fn(),
    },
    TransactionPayController: {
      setTransactionConfig: jest.fn(),
    },
    ApprovalController: {
      rejectRequest: jest.fn(),
    },
    NetworkController: {
      findNetworkClientIdByChainId: jest.fn(),
    },
  },
  controllerMessenger: {
    call: jest.fn(),
  },
}));

jest.mock('../../../../../core/redux', () => ({
  __esModule: true,
  default: { store: { getState: jest.fn(() => ({})) } },
}));

jest.mock('../../../../../selectors/accountsController', () => ({
  ...jest.requireActual('../../../../../selectors/accountsController'),
  selectInternalAccounts: jest.fn(() => [
    { address: '0x1111111111111111111111111111111111111111' },
  ]),
}));

jest.mock('../../../../../util/Logger', () => ({
  __esModule: true,
  default: { error: jest.fn() },
}));

const VENUE_ID = 'kalshi' as PredictVenueId;
const FROM: PredictHex = '0x1111111111111111111111111111111111111111';
const USDC = BASE_DEPOSIT_NETWORK.usdc.address;
const DEPOSIT_ADDRESS: PredictHex =
  '0x3b0b371ae3cb08f272b87319684f6518b3b313a0';
const OPERATION_ID = '019a7c3e-5c1a-7d2e-9a40-3f1c2b0d4e5f';
const TRANSACTION_ID = 'tx-pay-deposit';
const TX_HASH: PredictHex = `0x${'cd'.repeat(32)}`;
const AMOUNT = '25.50' as PredictAmount;

const planExpiresAt = () =>
  new Date(Date.now() + 15 * 60_000).toISOString() as PredictTimestamp;

const awaitingTransfer = (): PredictDepositOperation => {
  const expiresAt = planExpiresAt();
  return {
    operationId: OPERATION_ID as PredictEntityId,
    status: 'awaiting_transfer',
    amount: AMOUNT,
    chainId: 8453,
    tokenContract: USDC,
    depositAddress: DEPOSIT_ADDRESS,
    planExpiresAt: expiresAt,
    txHash: null,
    createdAt: new Date().toISOString() as PredictTimestamp,
    next: {
      kind: 'wallet_transfer',
      chainId: 8453,
      tokenContract: USDC,
      amount: AMOUNT,
      depositAddress: DEPOSIT_ADDRESS,
      planExpiresAt: expiresAt,
    },
  };
};

const makeTransaction = (data: string): TransactionMeta => ({
  id: TRANSACTION_ID,
  chainId: '0x2105',
  networkClientId: 'base-mainnet',
  status: TransactionStatus.submitted,
  time: Date.now(),
  type: TransactionType.predictKalshiDeposit,
  requestId: depositTransferRequestId(OPERATION_ID),
  hash: TX_HASH,
  txParams: { from: FROM, to: USDC, data, value: '0x0' },
});

const setTransactions = (transactions: TransactionMeta[]) => {
  (
    Engine.context.TransactionController as unknown as {
      state: { transactions: TransactionMeta[] };
    }
  ).state = { transactions };
};

/** Prepares the session as Continue leaves it: the deposit and its plan. */
const prepareSession = () => {
  const deposit = awaitingTransfer();
  updatePayDepositSession(TRANSACTION_ID, {
    deposit,
    plan: {
      chainId: 8453,
      tokenContract: USDC,
      amount: AMOUNT,
      depositAddress: DEPOSIT_ADDRESS,
      planExpiresAt: deposit.planExpiresAt as PredictTimestamp,
    },
  });
};

describe('startPayDeposit', () => {
  const addTransactionMock = jest.mocked(
    Engine.context.TransactionController.addTransaction,
  );
  const setTransactionConfigMock = jest.mocked(
    Engine.context.TransactionPayController.setTransactionConfig,
  );
  const findNetworkClientIdMock = jest.mocked(
    Engine.context.NetworkController.findNetworkClientIdByChainId,
  );
  const messengerCallMock = jest.mocked(Engine.controllerMessenger.call);
  const rejectRequestMock = jest.mocked(
    Engine.context.ApprovalController.rejectRequest,
  );

  let resolveResult: (hash: string) => void;
  let rejectResult: (error: unknown) => void;

  const start = () => {
    const presentConfirmation = jest.fn();
    const dismissConfirmation = jest.fn();
    const started = startPayDeposit({
      venueId: VENUE_ID,
      from: FROM,
      network: BASE_DEPOSIT_NETWORK,
      presentConfirmation,
      dismissConfirmation,
    });
    return { started, presentConfirmation, dismissConfirmation };
  };

  beforeEach(() => {
    jest.clearAllMocks();
    clearPayDepositSessions();
    clearAllSessionDepositTransfers();
    setTransactions([]);
    findNetworkClientIdMock.mockReturnValue('base-mainnet');
    setTransactionConfigMock.mockImplementation(() => undefined);
    addTransactionMock.mockImplementation(async () => ({
      transactionMeta: { id: TRANSACTION_ID } as TransactionMeta,
      result: new Promise<string>((resolve, reject) => {
        resolveResult = resolve;
        rejectResult = reject;
      }),
    }));
    messengerCallMock.mockImplementation(async () => awaitingTransfer());
  });

  it('opens nothing when the wallet has no network client for the deposit chain', () => {
    findNetworkClientIdMock.mockReturnValue('');

    const { started, presentConfirmation } = start();

    expect(started).toBe(false);
    expect(presentConfirmation).not.toHaveBeenCalled();
    expect(addTransactionMock).not.toHaveBeenCalled();
  });

  it('opens the screen, then adds a transfer of nothing to the Funding Wallet with an exact output', async () => {
    const { started, presentConfirmation } = start();
    await flushMicrotasks();

    expect(started).toBe(true);
    expect(presentConfirmation.mock.invocationCallOrder[0]).toBeLessThan(
      addTransactionMock.mock.invocationCallOrder[0],
    );
    expect(addTransactionMock).toHaveBeenCalledWith(
      {
        from: FROM,
        to: USDC,
        data: encodeUsdcTransfer(FROM, '0.00' as PredictAmount),
        value: '0x0',
      },
      {
        networkClientId: 'base-mainnet',
        origin: 'metamask',
        isInternal: true,
        type: TransactionType.predictKalshiDeposit,
      },
    );
    const config = { isTrueExactOutput: false };
    setTransactionConfigMock.mock.calls[0][1](config);
    expect(setTransactionConfigMock).toHaveBeenCalledWith(
      TRANSACTION_ID,
      expect.any(Function),
    );
    expect(config.isTrueExactOutput).toBe(true);
    expect(getPayDepositSession(TRANSACTION_ID)).toMatchObject({
      venueId: 'kalshi',
      from: FROM,
      networkClientId: 'base-mainnet',
    });
  });

  it('reports the submitted transfer on the deposit chain and forgets the session', async () => {
    start();
    await flushMicrotasks();
    prepareSession();
    setTransactions([
      makeTransaction(encodeUsdcTransfer(DEPOSIT_ADDRESS, AMOUNT)),
    ]);

    resolveResult(TX_HASH);
    await flushMicrotasks();

    expect(messengerCallMock).toHaveBeenCalledWith(
      'PredictFundingService:reportDepositTransfer',
      'kalshi',
      OPERATION_ID,
      { txHash: TX_HASH, chainId: 8453 },
    );
    expect(getPayDepositSession(TRANSACTION_ID)).toBeUndefined();
  });

  it('keeps the transfer for the resume path when the report is lost', async () => {
    messengerCallMock.mockImplementation((async (action: string) => {
      if (action === 'PredictFundingService:reportDepositTransfer') {
        throw new Error('Network request failed');
      }
      return awaitingTransfer();
    }) as never);
    start();
    await flushMicrotasks();
    prepareSession();
    const plan = getPayDepositSession(TRANSACTION_ID)?.plan;
    setTransactions([
      makeTransaction(encodeUsdcTransfer(DEPOSIT_ADDRESS, AMOUNT)),
    ]);

    resolveResult(TX_HASH);
    await flushMicrotasks();

    expect(messengerCallMock).not.toHaveBeenCalledWith(
      'PredictFundingService:cancelDeposit',
      expect.anything(),
      expect.anything(),
    );
    expect(
      getSessionDepositTransfer({
        venueId: VENUE_ID,
        operationId: OPERATION_ID,
        from: FROM,
        plan: plan as never,
      }),
    ).toStrictEqual({
      txHash: TX_HASH,
      chainId: 8453,
      to: USDC,
      data: encodeUsdcTransfer(DEPOSIT_ADDRESS, AMOUNT),
    });
  });

  it('refuses to report a submitted transfer that does not pay the plan, and cancels the deposit', async () => {
    start();
    await flushMicrotasks();
    prepareSession();
    setTransactions([makeTransaction(encodeUsdcTransfer(FROM, AMOUNT))]);

    resolveResult(TX_HASH);
    await flushMicrotasks();

    expect(messengerCallMock).not.toHaveBeenCalledWith(
      'PredictFundingService:reportDepositTransfer',
      expect.anything(),
      expect.anything(),
      expect.anything(),
    );
    expect(messengerCallMock).toHaveBeenCalledWith(
      'PredictFundingService:cancelDeposit',
      'kalshi',
      OPERATION_ID,
    );
  });

  it('cancels the prepared deposit when the user closes the screen', async () => {
    start();
    await flushMicrotasks();
    prepareSession();

    rejectResult(providerErrors.userRejectedRequest());
    await flushMicrotasks();

    expect(messengerCallMock).toHaveBeenCalledWith(
      'PredictFundingService:cancelDeposit',
      'kalshi',
      OPERATION_ID,
    );
    expect(getPayDepositSession(TRANSACTION_ID)).toBeUndefined();
  });

  it('keeps the deposit open when the transfer fails after its Relay route went out', async () => {
    start();
    await flushMicrotasks();
    prepareSession();
    setTransactions([
      {
        ...makeTransaction(encodeUsdcTransfer(DEPOSIT_ADDRESS, AMOUNT)),
        status: TransactionStatus.failed,
        hash: undefined,
        requiredTransactionIds: ['tx-relay-source'],
      },
      {
        id: 'tx-relay-source',
        chainId: '0xa4b1',
        networkClientId: 'arbitrum-mainnet',
        status: TransactionStatus.confirmed,
        time: Date.now(),
        type: TransactionType.relayDeposit,
        hash: `0x${'ef'.repeat(32)}`,
        txParams: { from: FROM, to: USDC, data: '0x', value: '0x0' },
      },
    ]);

    rejectResult(new Error('Polling timed out (last status: pending)'));
    await flushMicrotasks();

    expect(messengerCallMock).not.toHaveBeenCalled();
    expect(getPayDepositSession(TRANSACTION_ID)).toBeUndefined();
  });

  it('cancels the deposit when the transfer fails before its route went out', async () => {
    start();
    await flushMicrotasks();
    prepareSession();
    setTransactions([
      {
        ...makeTransaction(encodeUsdcTransfer(DEPOSIT_ADDRESS, AMOUNT)),
        status: TransactionStatus.failed,
        hash: undefined,
      },
    ]);

    rejectResult(new Error('Quote expired'));
    await flushMicrotasks();

    expect(messengerCallMock).toHaveBeenCalledWith(
      'PredictFundingService:cancelDeposit',
      'kalshi',
      OPERATION_ID,
    );
  });

  it('forgets the session without a deposit to cancel when closed before Continue', async () => {
    start();
    await flushMicrotasks();

    rejectResult(providerErrors.userRejectedRequest());
    await flushMicrotasks();

    expect(messengerCallMock).not.toHaveBeenCalled();
    expect(getPayDepositSession(TRANSACTION_ID)).toBeUndefined();
  });

  it('leaves the screen when the transfer cannot be added', async () => {
    addTransactionMock.mockRejectedValue(new Error('No network'));

    const { dismissConfirmation } = start();
    await flushMicrotasks();

    expect(dismissConfirmation).toHaveBeenCalledTimes(1);
    expect(getPayDepositSession(TRANSACTION_ID)).toBeUndefined();
  });

  it('rejects the transfer and leaves the screen when the exact output cannot be set', async () => {
    setTransactionConfigMock.mockImplementation(() => {
      throw new Error('No transaction data');
    });

    const { dismissConfirmation } = start();
    await flushMicrotasks();

    expect(rejectRequestMock).toHaveBeenCalledWith(
      TRANSACTION_ID,
      expect.objectContaining({ code: 4001 }),
    );
    expect(dismissConfirmation).toHaveBeenCalledTimes(1);
  });
});
