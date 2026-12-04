import { providerErrors } from '@metamask/rpc-errors';
import {
  TransactionStatus,
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import Engine from '../../../../../core/Engine';
import { BASE_SEPOLIA_DEPOSIT_NETWORK as NETWORK } from '../../config/depositEnvironment';
import type { PredictAmount, PredictHex, PredictVenueId } from '../../types';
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
  makePayDepositTx as tx,
  PAY_DEPOSIT,
  PAY_TRANSACTION_ID as ID,
  preparePayDepositTestPlan as withPlan,
} from './payDeposit.testUtils';
import {
  clearPayDepositSessions,
  getPayDepositSession,
  listPayDepositSessions,
  updatePayDepositSession,
} from './payDepositSessions';
import { startPayDeposit } from './startPayDeposit';

jest.mock('../../../../../core/Engine', () => ({
  context: {
    TransactionController: { state: {}, addTransaction: jest.fn() },
    TransactionPayController: { setTransactionConfig: jest.fn() },
    ApprovalController: { hasRequest: jest.fn(), rejectRequest: jest.fn() },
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
const report = [
  'PredictFundingService:reportDepositTransfer',
  'kalshi',
  operationId,
  { txHash: TX_HASH, chainId: 84532 },
];
const VENUE = 'kalshi' as PredictVenueId;
const SECOND_ID = `${ID}-2`;
const transferKey = { venueId: VENUE, operationId, from: FROM };
const placeholderData = encodeUsdcTransfer(FROM, '0.00' as PredictAmount);
const flushTasks = async () => {
  for (let task = 0; task < 6; task += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    await flushMicrotasks();
  }
};

describe('startPayDeposit', () => {
  const { TransactionController, TransactionPayController } = Engine.context;
  const addMock = jest.mocked(TransactionController.addTransaction);
  const configMock = jest.mocked(TransactionPayController.setTransactionConfig);
  const findMock = jest.mocked(
    Engine.context.NetworkController.findNetworkClientIdByChainId,
  );
  const callMock = jest.mocked(Engine.controllerMessenger.call);
  const { hasRequest: hasRequestMock, rejectRequest: rejectMock } = jest.mocked(
    Engine.context.ApprovalController,
  );
  const presentConfirmation = jest.fn();
  const dismissConfirmation = jest.fn();
  let results: Result[];

  const begin = (
    overrides: { venueId?: PredictVenueId; from?: PredictHex } = {},
  ): boolean =>
    startPayDeposit({
      venueId: VENUE,
      from: FROM,
      network: NETWORK,
      presentConfirmation,
      dismissConfirmation,
      ...overrides,
    });

  const start = async (
    overrides?: Parameters<typeof begin>[0],
  ): Promise<boolean> => {
    const started = begin(overrides);
    await flushMicrotasks();
    return started;
  };

  const setTransactions = (transactions: TransactionMeta[]) =>
    Object.assign(TransactionController, { state: { transactions } });

  const settle = async (
    transactions: TransactionMeta[],
    outcome: (settled: Result) => void,
  ) => {
    setTransactions(transactions);
    outcome(results[0]);
    await flushMicrotasks();
  };

  beforeEach(() => {
    jest.clearAllMocks();
    clearPayDepositSessions();
    clearAllSessionDepositTransfers();
    setTransactions([]);
    results = [];
    findMock.mockReturnValue('base-sepolia');
    configMock.mockImplementation(() => undefined);
    hasRequestMock.mockReturnValue(true);
    addMock.mockImplementation(async () => {
      const id = results.length === 0 ? ID : `${ID}-${results.length + 1}`;
      return {
        transactionMeta: { id } as TransactionMeta,
        result: new Promise<string>((resolve, reject) => {
          results.push({ resolve, reject });
        }),
      };
    });
    callMock.mockImplementation(async () => PAY_DEPOSIT);
  });

  it('opens the screen, then adds a transfer of nothing to the Funding Wallet with an exact output', async () => {
    expect(await start()).toBe(true);

    expect(presentConfirmation.mock.invocationCallOrder[0]).toBeLessThan(
      addMock.mock.invocationCallOrder[0],
    );
    expect(addMock.mock.calls[0]).toMatchObject([
      { from: FROM, data: placeholderData },
      { isInternal: true, type: TransactionType.predictKalshiDeposit },
    ]);
    const config = { isTrueExactOutput: false };
    configMock.mock.calls[0][1](config);
    expect(config.isTrueExactOutput).toBe(true);
    expect(listPayDepositSessions()).toMatchObject([{ transactionId: ID }]);
  });

  it.each`
    title                                       | arrange                               | venueId
    ${'without a network client for the chain'} | ${() => findMock.mockReturnValue('')} | ${VENUE}
    ${'for a Venue with no Pay deposits'}       | ${jest.fn()}                          | ${'polymarket' as PredictVenueId}
  `('answers false and opens nothing $title', async ({ arrange, venueId }) => {
    arrange();

    expect(await start({ venueId })).toBe(false);

    expect(presentConfirmation).not.toHaveBeenCalled();
    expect(addMock).not.toHaveBeenCalled();
    expect(listPayDepositSessions()).toStrictEqual([]);
  });

  it('ignores a second start while the first transfer is still being added', async () => {
    expect(begin()).toBe(true);
    expect(begin()).toBe(true);
    await flushMicrotasks();

    expect(presentConfirmation).toHaveBeenCalledTimes(1);
    expect(addMock).toHaveBeenCalledTimes(1);
    expect(listPayDepositSessions()).toMatchObject([{ transactionId: ID }]);
  });

  it('rejects an earlier transfer still waiting for approval before adding the next', async () => {
    await start();
    withDeposit();
    setTransactions([tx({ status: TransactionStatus.unapproved })]);
    rejectMock.mockImplementation((_id, error) => results[0].reject(error));

    await start();

    expect(rejectMock).toHaveBeenCalledWith(ID, expect.anything());
    expect(rejectMock.mock.invocationCallOrder[0]).toBeLessThan(
      addMock.mock.invocationCallOrder[1],
    );
    expect(callMock.mock.calls).toStrictEqual([cancel]);
    expect(listPayDepositSessions()).toMatchObject([
      { transactionId: SECOND_ID },
    ]);
    expect(dismissConfirmation).not.toHaveBeenCalled();
  });

  it('leaves an earlier transfer that is already going out', async () => {
    await start();
    setTransactions([tx({ status: TransactionStatus.approved })]);

    await start();

    expect(rejectMock).not.toHaveBeenCalled();
    expect(listPayDepositSessions()).toHaveLength(2);
  });

  it('reports the submitted transfer, and clears its record once reported', async () => {
    await start();
    withPlan();
    const plan = getPayDepositSession(ID)?.plan as never;

    await settle([tx()], paid);

    expect(callMock.mock.calls).toStrictEqual([report]);
    expect(getSessionDepositTransfer({ ...transferKey, plan })).toBeUndefined();
    expect(listPayDepositSessions()).toStrictEqual([]);
  });

  it('keeps the submitted transfer for the resume path when the report is lost', async () => {
    callMock.mockRejectedValue(new Error('Network request failed'));
    await start();
    withPlan();
    const plan = getPayDepositSession(ID)?.plan as never;

    await settle([tx()], paid);

    expect(callMock.mock.calls).toStrictEqual([report]);
    expect(getSessionDepositTransfer({ ...transferKey, plan })?.txHash).toBe(
      TX_HASH,
    );
    expect(listPayDepositSessions()).toStrictEqual([]);
  });

  const unpaying = [tx({ txParams: { from: FROM, data: '0x' } })];
  const placeholder = [
    tx({
      txParams: { from: FROM, to: NETWORK.usdc.address, data: placeholderData },
    }),
  ];
  const failedTx = [tx({ status: TransactionStatus.failed, hash: undefined })];
  const relayed = makePayRouteTxs(PAY_DEPOSIT, { parent: { id: ID } });
  const untagged = [tx({ requestId: undefined })];
  it.each`
    title                                                                          | press          | transactions   | outcome   | calls
    ${'cancels the deposit when the submitted transfer does not pay the plan'}     | ${withPlan}    | ${unpaying}    | ${paid}   | ${[cancel]}
    ${'cancels the deposit when the user closes the screen'}                       | ${withPlan}    | ${[]}          | ${closed} | ${[cancel]}
    ${'cancels the deposit when the transfer fails before its route went out'}     | ${withPlan}    | ${failedTx}    | ${failed} | ${[cancel]}
    ${'keeps the deposit when the transfer fails after its route went out'}        | ${withPlan}    | ${relayed}     | ${failed} | ${[]}
    ${'keeps the deposit when the submitted transfer left the wallet'}             | ${withPlan}    | ${[]}          | ${paid}   | ${[]}
    ${'cancels a deposit with no plan the transfer does not tag'}                  | ${withDeposit} | ${untagged}    | ${paid}   | ${[cancel]}
    ${'cancels a deposit with no plan the tagged placeholder transfer never pays'} | ${withDeposit} | ${placeholder} | ${paid}   | ${[cancel]}
    ${'reports a deposit with no plan the tagged transfer pays'}                   | ${withDeposit} | ${[tx()]}      | ${paid}   | ${[report]}
    ${'cancels nothing when closed before Continue'}                               | ${jest.fn()}   | ${[]}          | ${closed} | ${[]}
    ${'cancels nothing when submitted before Continue'}                            | ${jest.fn()}   | ${placeholder} | ${paid}   | ${[]}
  `('$title', async ({ press, transactions, outcome, calls }) => {
    await start();
    press();

    await settle(transactions, outcome);

    expect(callMock.mock.calls).toStrictEqual(calls);
    expect(listPayDepositSessions()).toStrictEqual([]);
  });

  const unaddable = () => addMock.mockRejectedValue(new Error('No network'));
  const noExactOutput = () =>
    configMock.mockImplementation(() => {
      throw new Error('No transaction data');
    });
  it.each`
    title                                  | arrange          | from                  | rejections
    ${'the transfer cannot be added'}      | ${unaddable}     | ${FROM}               | ${0}
    ${'the placeholder cannot be encoded'} | ${jest.fn()}     | ${'0xnot-an-address'} | ${0}
    ${'the exact output cannot be set'}    | ${noExactOutput} | ${FROM}               | ${1}
  `('leaves the screen when $title', async ({ arrange, from, rejections }) => {
    arrange();

    await start({ from });

    expect(dismissConfirmation).toHaveBeenCalledTimes(1);
    expect(rejectMock).toHaveBeenCalledTimes(rejections);
    expect(listPayDepositSessions()).toStrictEqual([]);
    expect(await start()).toBe(true);
    expect(addMock).toHaveBeenCalledTimes(from === FROM ? 2 : 1);
  });

  it.each`
    title                                            | requests                | rejections
    ${'waits for an approval request not added yet'} | ${[false, false, true]} | ${1}
    ${'gives up on an approval request never added'} | ${[]}                   | ${0}
  `(
    '$title before leaving the screen when the exact output cannot be set',
    async ({ requests, rejections }) => {
      noExactOutput();
      hasRequestMock.mockReturnValue(false);
      for (const request of requests) {
        hasRequestMock.mockReturnValueOnce(request);
      }

      begin();
      await flushTasks();

      expect(rejectMock).toHaveBeenCalledTimes(rejections);
      expect(dismissConfirmation).toHaveBeenCalledTimes(1);
      expect(rejectMock.mock.invocationCallOrder[0] ?? 0).toBeLessThan(
        dismissConfirmation.mock.invocationCallOrder[0],
      );
      expect(listPayDepositSessions()).toStrictEqual([]);
    },
  );
});
