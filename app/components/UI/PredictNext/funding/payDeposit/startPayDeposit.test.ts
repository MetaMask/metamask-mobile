import { providerErrors } from '@metamask/rpc-errors';
import {
  TransactionStatus,
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import Engine from '../../../../../core/Engine';
import { BASE_SEPOLIA_DEPOSIT_NETWORK as NETWORK } from '../../config/depositEnvironment';
import type { PredictAmount, PredictVenueId } from '../../types';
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
  updatePayDepositSession,
} from './payDepositSessions';
import { startPayDeposit } from './startPayDeposit';
import {
  makePayDepositTx as tx,
  PAY_DEPOSIT,
  PAY_TRANSACTION_ID as ID,
  preparePayDepositTestPlan as withPlan,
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
const withDeposit = () => updatePayDepositSession(ID, { deposit: PAY_DEPOSIT });
const { operationId } = PAY_DEPOSIT;
const cancel = ['PredictFundingService:cancelDeposit', 'kalshi', operationId];
const VENUE = 'kalshi' as PredictVenueId;
const transferKey = { venueId: VENUE, operationId, from: FROM };

describe('startPayDeposit', () => {
  const { TransactionController, TransactionPayController } = Engine.context;
  const addMock = jest.mocked(TransactionController.addTransaction);
  const configMock = jest.mocked(TransactionPayController.setTransactionConfig);
  const findMock = jest.mocked(
    Engine.context.NetworkController.findNetworkClientIdByChainId,
  );
  const callMock = jest.mocked(Engine.controllerMessenger.call);
  const { rejectRequest: rejectMock } = Engine.context.ApprovalController;
  const presentConfirmation = jest.fn();
  const dismissConfirmation = jest.fn();
  let result: Result;

  const start = async (): Promise<boolean> => {
    const started = startPayDeposit({
      venueId: VENUE,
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

  it('opens the screen, then adds a transfer of nothing to the Funding Wallet with an exact output', async () => {
    expect(await start()).toBe(true);

    expect(presentConfirmation.mock.invocationCallOrder[0]).toBeLessThan(
      addMock.mock.invocationCallOrder[0],
    );
    expect(addMock.mock.calls[0]).toMatchObject([
      { from: FROM, data: encodeUsdcTransfer(FROM, '0.00' as PredictAmount) },
      { isInternal: true, type: TransactionType.predictKalshiDeposit },
    ]);
    const config = { isTrueExactOutput: false };
    configMock.mock.calls[0][1](config);
    expect(config.isTrueExactOutput).toBe(true);
    expect(getPayDepositSession(ID)).toMatchObject({ from: FROM });
  });

  it('reports the submitted transfer, and keeps it for the resume path when the report is lost', async () => {
    callMock.mockRejectedValue(new Error('Network request failed'));
    await start();
    withPlan();
    const plan = getPayDepositSession(ID)?.plan as never;

    await settle([tx()], paid);

    expect(callMock).toHaveBeenCalledWith(
      'PredictFundingService:reportDepositTransfer',
      'kalshi',
      operationId,
      { txHash: TX_HASH, chainId: 84532 },
    );
    expect(getSessionDepositTransfer({ ...transferKey, plan })?.txHash).toBe(
      TX_HASH,
    );
    expect(getPayDepositSession(ID)).toBeUndefined();
  });

  const unpaying = [tx({ txParams: { from: FROM, data: '0x' } })];
  const failedTx = [tx({ status: TransactionStatus.failed, hash: undefined })];
  const relayed = makePayRouteTxs(PAY_DEPOSIT, { parent: { id: ID } });
  const untagged = [tx({ requestId: undefined })];
  it.each`
    title                                                                      | press          | transactions | outcome   | calls
    ${'cancels the deposit when the submitted transfer does not pay the plan'} | ${withPlan}    | ${unpaying}  | ${paid}   | ${[cancel]}
    ${'cancels the deposit when the user closes the screen'}                   | ${withPlan}    | ${[]}        | ${closed} | ${[cancel]}
    ${'cancels the deposit when the transfer fails before its route went out'} | ${withPlan}    | ${failedTx}  | ${failed} | ${[cancel]}
    ${'keeps the deposit when the transfer fails after its route went out'}    | ${withPlan}    | ${relayed}   | ${failed} | ${[]}
    ${'keeps the deposit when the submitted transfer left the wallet'}         | ${withPlan}    | ${[]}        | ${paid}   | ${[]}
    ${'cancels a deposit with no plan the transfer does not pay'}              | ${withDeposit} | ${untagged}  | ${paid}   | ${[cancel]}
    ${'keeps a deposit with no plan the transfer may pay'}                     | ${withDeposit} | ${[tx()]}    | ${paid}   | ${[]}
    ${'cancels nothing when closed before Continue'}                           | ${jest.fn()}   | ${[]}        | ${closed} | ${[]}
  `('$title', async ({ press, transactions, outcome, calls }) => {
    await start();
    press();

    await settle(transactions, outcome);

    expect(callMock.mock.calls).toStrictEqual(calls);
    expect(getPayDepositSession(ID)).toBeUndefined();
  });

  const unaddable = () => addMock.mockRejectedValue(new Error('No network'));
  const noExactOutput = () =>
    configMock.mockImplementation(() => {
      throw new Error('No transaction data');
    });
  it.each`
    title                               | arrange          | rejections
    ${'the transfer cannot be added'}   | ${unaddable}     | ${0}
    ${'the exact output cannot be set'} | ${noExactOutput} | ${1}
  `('leaves the screen when $title', async ({ arrange, rejections }) => {
    arrange();

    await start();

    expect(dismissConfirmation).toHaveBeenCalledTimes(1);
    expect(rejectMock).toHaveBeenCalledTimes(rejections);
    expect(getPayDepositSession(ID)).toBeUndefined();
  });
});
