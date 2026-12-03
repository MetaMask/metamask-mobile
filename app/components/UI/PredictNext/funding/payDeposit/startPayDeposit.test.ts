import { providerErrors } from '@metamask/rpc-errors';
import {
  TransactionStatus,
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import Engine from '../../../../../core/Engine';
import { BASE_SEPOLIA_DEPOSIT_NETWORK as NETWORK } from '../../config/depositEnvironment';
import type {
  PredictAmount,
  PredictFundingPlan,
  PredictVenueId,
} from '../../types';
import {
  clearAllSessionDepositTransfers,
  getSessionDepositTransfer,
} from '../deposit/reconcileDepositTransfer';
import {
  DEFAULT_DEPOSIT_SENDER as FROM,
  DEFAULT_DEPOSIT_TX_HASH as TX_HASH,
  flushMicrotasks,
  makePayRouteTxs,
} from '../deposit/testUtils';
import { encodeUsdcTransfer } from '../deposit/usdcTransfer';
import {
  clearPayDepositSessions,
  getPayDepositSession,
} from './payDepositSessions';
import { startPayDeposit } from './startPayDeposit';
import {
  makePayDepositTx,
  PAY_DEPOSIT,
  PAY_TRANSACTION_ID as ID,
  preparePayDepositTestPlan,
} from './testUtils';

jest.mock('../../../../../core/Engine', () => ({
  context: {
    TransactionController: { state: {}, addTransaction: jest.fn() },
    TransactionPayController: { setTransactionConfig: jest.fn() },
    ApprovalController: { rejectRequest: jest.fn() },
    NetworkController: { findNetworkClientIdByChainId: jest.fn() },
  },
  controllerMessenger: { call: jest.fn() },
}));
jest.mock('../../../../../core/redux', () => ({
  store: { getState: jest.fn() },
}));
jest.mock('../../../../../selectors/accountsController', () => ({
  selectInternalAccounts: () => [],
}));
jest.mock('../../../../../util/Logger', () => ({ error: jest.fn() }));

interface Result {
  resolve: (hash: string) => void;
  reject: (error: unknown) => void;
}
const paid = ({ resolve }: Result) => resolve(TX_HASH);
const closed = ({ reject }: Result) =>
  reject(providerErrors.userRejectedRequest());
const failed = ({ reject }: Result) => reject(new Error('Quote expired'));
const cancel = [
  'PredictFundingService:cancelDeposit',
  'kalshi',
  PAY_DEPOSIT.operationId,
];

describe('startPayDeposit', () => {
  const { TransactionController, TransactionPayController } = Engine.context;
  const addMock = jest.mocked(TransactionController.addTransaction);
  const configMock = jest.mocked(TransactionPayController.setTransactionConfig);
  const findMock = jest.mocked(
    Engine.context.NetworkController.findNetworkClientIdByChainId,
  );
  const callMock = jest.mocked(Engine.controllerMessenger.call);
  const presentConfirmation = jest.fn();
  const dismissConfirmation = jest.fn();
  let result: Result;

  const start = async (): Promise<boolean> => {
    const started = startPayDeposit({
      venueId: 'kalshi' as PredictVenueId,
      from: FROM,
      network: NETWORK,
      presentConfirmation,
      dismissConfirmation,
    });
    await flushMicrotasks();
    return started;
  };

  const settle = async (
    transactions: TransactionMeta[],
    outcome: (settled: Result) => void,
  ) => {
    Object.assign(TransactionController, { state: { transactions } });
    outcome(result);
    await flushMicrotasks();
  };

  beforeEach(() => {
    jest.clearAllMocks();
    clearPayDepositSessions();
    clearAllSessionDepositTransfers();
    findMock.mockReturnValue('base-sepolia');
    configMock.mockImplementation(() => undefined);
    addMock.mockImplementation(async () => ({
      transactionMeta: { id: ID } as TransactionMeta,
      result: new Promise<string>((resolve, reject) => {
        result = { resolve, reject };
      }),
    }));
    callMock.mockImplementation(async () => PAY_DEPOSIT);
  });

  it('opens nothing when the wallet has no network client for the deposit chain', async () => {
    findMock.mockReturnValue('');

    expect(await start()).toBe(false);
    expect(presentConfirmation).not.toHaveBeenCalled();
    expect(addMock).not.toHaveBeenCalled();
  });

  it('opens the screen, then adds a transfer of nothing to the Funding Wallet with an exact output', async () => {
    expect(await start()).toBe(true);

    expect(presentConfirmation.mock.invocationCallOrder[0]).toBeLessThan(
      addMock.mock.invocationCallOrder[0],
    );
    expect(addMock).toHaveBeenCalledWith(
      {
        from: FROM,
        to: NETWORK.usdc.address,
        data: encodeUsdcTransfer(FROM, '0.00' as PredictAmount),
        value: '0x0',
      },
      {
        networkClientId: 'base-sepolia',
        origin: 'metamask',
        isInternal: true,
        type: TransactionType.predictKalshiDeposit,
      },
    );
    const config = { isTrueExactOutput: false };
    configMock.mock.calls[0][1](config);
    expect(config.isTrueExactOutput).toBe(true);
    expect(getPayDepositSession(ID)).toMatchObject({ from: FROM });
  });

  it('reports the submitted transfer and forgets the session', async () => {
    await start();
    preparePayDepositTestPlan();

    await settle([makePayDepositTx()], paid);

    expect(callMock).toHaveBeenCalledWith(
      'PredictFundingService:reportDepositTransfer',
      'kalshi',
      PAY_DEPOSIT.operationId,
      { txHash: TX_HASH, chainId: 84532 },
    );
    expect(getPayDepositSession(ID)).toBeUndefined();
  });

  it('keeps the transfer for the resume path when the report is lost', async () => {
    callMock.mockRejectedValue(new Error('Network request failed'));
    await start();
    preparePayDepositTestPlan();
    const plan = getPayDepositSession(ID)?.plan as PredictFundingPlan;

    await settle([makePayDepositTx()], paid);

    expect(
      getSessionDepositTransfer({
        venueId: 'kalshi' as PredictVenueId,
        operationId: PAY_DEPOSIT.operationId,
        from: FROM,
        plan,
      }),
    ).toMatchObject({ txHash: TX_HASH, chainId: 84532 });
  });

  it.each([
    [
      'cancels the deposit when the submitted transfer does not pay the plan',
      preparePayDepositTestPlan,
      [makePayDepositTx({ txParams: { from: FROM, data: '0x' } })],
      paid,
      [cancel],
    ],
    [
      'cancels the deposit when the user closes the screen',
      preparePayDepositTestPlan,
      [],
      closed,
      [cancel],
    ],
    [
      'cancels the deposit when the transfer fails before its route went out',
      preparePayDepositTestPlan,
      [makePayDepositTx({ status: TransactionStatus.failed, hash: undefined })],
      failed,
      [cancel],
    ],
    [
      'keeps the deposit open when the transfer fails after its Relay route went out',
      preparePayDepositTestPlan,
      makePayRouteTxs(PAY_DEPOSIT, { parent: { id: ID } }),
      failed,
      [],
    ],
    ['cancels nothing when closed before Continue', jest.fn(), [], closed, []],
  ])('%s', async (_, continuePress, transactions, outcome, calls) => {
    await start();
    continuePress();

    await settle(transactions, outcome);

    expect(callMock.mock.calls).toStrictEqual(calls);
    expect(getPayDepositSession(ID)).toBeUndefined();
  });

  it.each([
    [
      'the transfer cannot be added',
      () => addMock.mockRejectedValue(new Error('No network')),
      0,
    ],
    [
      'the exact output cannot be set',
      () =>
        configMock.mockImplementation(() => {
          throw new Error('No transaction data');
        }),
      1,
    ],
  ])('leaves the screen when %s', async (_, arrange, rejections) => {
    arrange();

    await start();

    expect(dismissConfirmation).toHaveBeenCalledTimes(1);
    expect(
      Engine.context.ApprovalController.rejectRequest,
    ).toHaveBeenCalledTimes(rejections);
  });
});
