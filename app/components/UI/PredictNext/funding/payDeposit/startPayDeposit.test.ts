import { providerErrors } from '@metamask/rpc-errors';
import { AccessibilityInfo, Linking } from 'react-native';
import {
  TransactionStatus,
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import type { ToastRef } from '../../../../../component-library/components/Toast/Toast.types';
import Routes from '../../../../../constants/navigation/Routes';
import Engine from '../../../../../core/Engine';
import NavigationService from '../../../../../core/NavigationService';
import ToastService from '../../../../../core/ToastService';
import { selectSelectedInternalAccountAddress } from '../../../../../selectors/accountsController';
import { selectNetworkConfigurations } from '../../../../../selectors/networkController';
import {
  BASE_DEPOSIT_NETWORK,
  BASE_SEPOLIA_DEPOSIT_NETWORK as NETWORK,
} from '../../config/depositEnvironment';
import type { PredictFundingServiceDepositResolvedEvent } from '../../services/PredictFundingService';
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
  controllerMessenger: {
    call: jest.fn(),
    subscribe: jest.fn(),
    unsubscribe: jest.fn(),
  },
}));
jest.mock('../../../../../core/NavigationService', () => ({
  navigation: { navigate: jest.fn() },
}));
jest.mock('../../../../../core/redux', () => ({
  store: { getState: jest.fn() },
}));
jest.mock('../../../../../selectors/accountsController', () => ({
  selectInternalAccounts: () => [],
  selectSelectedInternalAccountAddress: jest.fn(),
}));
jest.mock('../../../../../selectors/networkController', () => ({
  selectNetworkConfigurations: jest.fn(() => ({})),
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
    overrides: Partial<
      Pick<
        Parameters<typeof startPayDeposit>[0],
        'venueId' | 'from' | 'network'
      >
    > = {},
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

  describe('deposit toast lifecycle', () => {
    const host = {
      showToast: jest.fn<void, Parameters<ToastRef['showToast']>>(),
      closeToast: jest.fn(),
    };
    const navigate = jest.mocked(NavigationService.navigation.navigate);
    const subscribe = jest.mocked(Engine.controllerMessenger.subscribe);
    const unsubscribe = jest.mocked(Engine.controllerMessenger.unsubscribe);
    const selectedAddress = jest.mocked(selectSelectedInternalAccountAddress);

    const getStateChangeListener = () =>
      subscribe.mock.calls.find(
        ([event]) => event === 'TransactionController:stateChange',
      )?.[1] as (state: { transactions: TransactionMeta[] }) => void;

    const getDepositResolvedListener = () =>
      subscribe.mock.calls.find(
        ([event]) => event === 'PredictFundingService:depositResolved',
      )?.[1] as (
        ...args: PredictFundingServiceDepositResolvedEvent['payload']
      ) => void;

    beforeEach(() => {
      ToastService.toastRef = { current: host };
      jest
        .spyOn(AccessibilityInfo, 'announceForAccessibility')
        .mockImplementation(() => undefined);
      selectedAddress.mockReturnValue(FROM);
    });

    afterEach(() => {
      ToastService.resetForTesting();
      jest.restoreAllMocks();
    });

    it('shows pending once for a direct payment and opens the deposit details by ID', async () => {
      await start();
      withPlan();
      getDepositResolvedListener()({
        venueId: VENUE,
        deposit: {
          ...PAY_DEPOSIT,
          operationId: `${operationId}-other` as typeof operationId,
          status: 'completed',
        },
      });
      expect(host.showToast).not.toHaveBeenCalled();

      await settle([tx()], paid);

      expect(host.showToast).toHaveBeenCalledTimes(1);
      const toast = host.showToast.mock.calls[0][0];
      expect(toast.labelOptions[0].label).toBe('Adding funds');
      expect(toast.closeButtonOptions).toMatchObject({ label: 'Track' });
      toast.closeButtonOptions?.onPress?.();
      expect(navigate).toHaveBeenLastCalledWith(Routes.TRANSACTION_DETAILS, {
        transactionId: ID,
      });
    });

    it('reports the transfer without showing pending when deposit completion arrives first', async () => {
      await start();
      withPlan();
      const onDepositResolved = getDepositResolvedListener();
      onDepositResolved({
        venueId: VENUE,
        deposit: { ...PAY_DEPOSIT, status: 'completed' },
      });

      await settle([tx()], paid);

      expect(host.showToast).not.toHaveBeenCalled();
      expect(callMock.mock.calls).toStrictEqual([report]);
      expect(unsubscribe).toHaveBeenCalledWith(
        'PredictFundingService:depositResolved',
        onDepositResolved,
      );
    });

    it('does not show an unknown outcome when the deposit completes before the result rejects', async () => {
      await start();
      withPlan();
      getDepositResolvedListener()({
        venueId: VENUE,
        deposit: { ...PAY_DEPOSIT, status: 'completed' },
      });

      await settle(
        [
          tx({
            status: TransactionStatus.failed,
            hash: undefined,
            metamaskPay: { sourceHash: TX_HASH },
          }),
        ],
        failed,
      );

      expect(host.showToast).not.toHaveBeenCalled();
    });

    it('cancels a submitted transfer that does not pay the plan without showing pending', async () => {
      await start();
      withPlan();

      await settle([tx({ txParams: { from: FROM, data: '0x' } })], paid);

      expect(host.showToast).not.toHaveBeenCalled();
      expect(callMock.mock.calls).toStrictEqual([cancel]);
    });

    it('shows pending on Relay source acceptance and does not repeat it at settlement', async () => {
      await start();
      withPlan();
      const onStateChange = getStateChangeListener();
      const source = tx({
        id: 'relay-source',
        status: TransactionStatus.submitted,
        type: TransactionType.relayDeposit,
      });
      const parent = tx({
        status: TransactionStatus.signed,
        hash: undefined,
        requiredTransactionIds: [source.id],
      });
      const state = { transactions: [parent, source] };

      onStateChange({ transactions: [source] });
      expect(host.showToast).not.toHaveBeenCalled();
      onStateChange(state);
      onStateChange(state);
      expect(host.showToast).toHaveBeenCalledTimes(1);
      await settle([tx()], paid);

      expect(host.showToast).toHaveBeenCalledTimes(1);
      expect(unsubscribe).toHaveBeenCalledWith(
        'TransactionController:stateChange',
        onStateChange,
      );
    });

    it('shows pending as soon as Relay records an external source hash', async () => {
      await start();
      withPlan();
      const onStateChange = getStateChangeListener();
      const parent = tx({
        status: TransactionStatus.signed,
        hash: undefined,
        metamaskPay: { chainId: '0xa4b1', sourceHash: TX_HASH },
      });

      onStateChange({ transactions: [parent] });

      expect(host.showToast).toHaveBeenCalledTimes(1);
      expect(host.showToast.mock.calls[0][0].labelOptions[0].label).toBe(
        'Adding funds',
      );
      await settle([tx()], paid);
      expect(host.showToast).toHaveBeenCalledTimes(1);
    });

    it('tracks the settlement hash in the explorer if the wallet row is gone', async () => {
      const openURL = jest
        .spyOn(Linking, 'openURL')
        .mockResolvedValue(undefined);
      await start({ network: BASE_DEPOSIT_NETWORK });
      withPlan();

      await settle([], paid);
      const action = host.showToast.mock.calls[0][0].linkButtonOptions;
      expect(action?.label).toBe('Track');
      action?.onPress?.();

      expect(openURL).toHaveBeenCalledWith(
        `https://basescan.org/tx/${TX_HASH}`,
      );
      expect(navigate).not.toHaveBeenCalled();
    });

    it('opens Activity when the source chain has a malformed explorer URL', async () => {
      const openURL = jest
        .spyOn(Linking, 'openURL')
        .mockResolvedValue(undefined);
      const chainId = '0xa4b1';
      jest.mocked(selectNetworkConfigurations).mockReturnValueOnce({
        [chainId]: {
          chainId,
          name: 'Arbitrum',
          nativeCurrency: 'ETH',
          rpcEndpoints: [],
          defaultRpcEndpointIndex: 0,
          blockExplorerUrls: ['arbiscan.io'],
        },
      });
      await start();
      withPlan();
      await settle(
        [
          tx({
            status: TransactionStatus.failed,
            hash: undefined,
            metamaskPay: { sourceHash: TX_HASH, chainId },
          }),
        ],
        failed,
      );
      setTransactions([]);
      // Jest's React Native URL shim accepts a missing scheme.
      jest.spyOn(globalThis, 'URL').mockImplementationOnce(() => {
        throw new TypeError('Invalid URL');
      });

      host.showToast.mock.calls[0][0].linkButtonOptions?.onPress?.();

      expect(openURL).not.toHaveBeenCalled();
      expect(navigate).toHaveBeenLastCalledWith(Routes.TRANSACTIONS_VIEW);
    });

    it('ignores sentinel hashes on the Pay parent and the submitted source leg', async () => {
      await start();
      withPlan();
      const [parent, source] = makePayRouteTxs(PAY_DEPOSIT, {
        parent: {
          id: ID,
          status: TransactionStatus.signed,
          metamaskPay: { sourceHash: '0x0', chainId: '0xa4b1' },
        },
        source: { status: TransactionStatus.submitted, hash: '0x0' },
      });

      const onStateChange = getStateChangeListener();
      onStateChange({ transactions: [parent, source] });
      await settle([], closed);

      expect(host.showToast).not.toHaveBeenCalled();
    });

    it('reopens Pay only when an unsent failure is safe to retry', async () => {
      await start();
      withPlan();

      await settle(
        [tx({ status: TransactionStatus.failed, hash: undefined })],
        failed,
      );
      const action = host.showToast.mock.calls[0][0].linkButtonOptions;
      expect(action?.label).toBe('Try again');
      action?.onPress?.();
      await flushMicrotasks();

      expect(presentConfirmation).toHaveBeenCalledTimes(2);
      expect(addMock).toHaveBeenCalledTimes(2);
    });

    it('does not retry after the funding account changes', async () => {
      await start();
      withPlan();
      await settle(
        [tx({ status: TransactionStatus.failed, hash: undefined })],
        failed,
      );
      // A different wallet must not reopen the original wallet's deposit.
      selectedAddress.mockReturnValue('0x123');
      host.showToast.mock.calls[0][0].linkButtonOptions?.onPress?.();
      await flushMicrotasks();

      expect(presentConfirmation).toHaveBeenCalledTimes(1);
      expect(addMock).toHaveBeenCalledTimes(1);
    });

    it.each([
      [
        'a dispatched route',
        [
          tx({
            status: TransactionStatus.failed,
            hash: undefined,
            metamaskPay: { sourceHash: TX_HASH },
          }),
        ],
      ],
      [
        'a Relay route without a source hash',
        [
          tx({
            status: TransactionStatus.failed,
            hash: undefined,
            metamaskPay: { strategy: 'relay' },
          }),
        ],
      ],
      [
        'a signed transfer whose publish failed',
        [
          tx({
            status: TransactionStatus.failed,
            hash: undefined,
            rawTx: '0x02f8',
          }),
        ],
      ],
      [
        'an externally signed transfer',
        [
          tx({
            status: TransactionStatus.failed,
            hash: undefined,
            isExternalSign: true,
          }),
        ],
      ],
      ['a missing wallet row', []],
    ] as const)(
      'offers Track but not Try again for %s',
      async (_name, transactions) => {
        await start();
        withPlan();

        await settle([...transactions], failed);

        expect(host.showToast).toHaveBeenCalledTimes(1);
        const toast = host.showToast.mock.calls[0][0];
        expect(toast.linkButtonOptions?.label).toBe('Track');
        toast.linkButtonOptions?.onPress?.();
        if (transactions.length) {
          expect(navigate).toHaveBeenLastCalledWith(
            Routes.TRANSACTION_DETAILS,
            {
              transactionId: ID,
            },
          );
        } else {
          expect(navigate).toHaveBeenLastCalledWith(Routes.TRANSACTIONS_VIEW);
        }
      },
    );

    it('offers Track, not silence, when a signer rejects after a source leg went out', async () => {
      await start();
      withPlan();
      const [parent, source] = makePayRouteTxs(PAY_DEPOSIT, {
        parent: { id: ID, status: TransactionStatus.rejected },
        source: { status: TransactionStatus.submitted },
      });

      await settle([parent, source], closed);

      expect(host.showToast).toHaveBeenCalledTimes(1);
      const toast = host.showToast.mock.calls[0][0];
      expect(toast.linkButtonOptions?.label).toBe('Track');
      expect(callMock).not.toHaveBeenCalledWith(...cancel);
    });

    it('cancels silently when only a Relay approval was broadcast', async () => {
      await start();
      withPlan();
      const [parent, source] = makePayRouteTxs(PAY_DEPOSIT, {
        parent: { id: ID, status: TransactionStatus.rejected },
        source: { status: TransactionStatus.rejected, hash: undefined },
      });
      const approve = tx({
        id: 'approval',
        type: TransactionType.tokenMethodApprove,
      });
      parent.requiredTransactionIds = [approve.id, source.id];

      await settle([parent, source, approve], closed);

      expect(host.showToast).not.toHaveBeenCalled();
      expect(callMock.mock.calls).toStrictEqual([cancel]);
    });

    it('tracks a source hash learned at rejection after the wallet row is gone', async () => {
      const openURL = jest
        .spyOn(Linking, 'openURL')
        .mockResolvedValue(undefined);
      await start();
      withPlan();
      const [parent] = makePayRouteTxs(PAY_DEPOSIT, {
        parent: {
          id: ID,
          status: TransactionStatus.rejected,
          requiredTransactionIds: undefined,
          metamaskPay: { chainId: '0x2105', sourceHash: TX_HASH },
        },
        source: { status: TransactionStatus.failed, hash: undefined },
      });

      await settle([parent], closed);
      setTransactions([]);

      expect(host.showToast).toHaveBeenCalledTimes(1);
      const toast = host.showToast.mock.calls[0][0];
      expect(toast.linkButtonOptions?.label).toBe('Track');
      toast.linkButtonOptions?.onPress?.();
      expect(openURL).toHaveBeenCalledWith(
        `https://basescan.org/tx/${TX_HASH}`,
      );
    });

    it('replaces pending with Track, not Try again, when an accepted route fails', async () => {
      await start();
      withPlan();
      const onStateChange = getStateChangeListener();
      onStateChange({
        transactions: [
          tx({
            status: TransactionStatus.signed,
            hash: undefined,
            metamaskPay: { chainId: '0xa4b1', sourceHash: TX_HASH },
          }),
        ],
      });

      await settle(
        [tx({ status: TransactionStatus.failed, hash: undefined })],
        failed,
      );

      expect(host.showToast).toHaveBeenCalledTimes(2);
      const toast = host.showToast.mock.calls[1][0];
      expect(toast.linkButtonOptions?.label).toBe('Track');
    });

    it('does not toast a wallet rejection or start Pay for Polymarket', async () => {
      await start();
      withPlan();

      await settle([], closed);
      expect(await start({ venueId: 'polymarket' as PredictVenueId })).toBe(
        false,
      );

      expect(host.showToast).not.toHaveBeenCalled();
      expect(subscribe.mock.calls.map(([event]) => event)).toEqual([
        'TransactionController:stateChange',
        'PredictFundingService:depositResolved',
      ]);
    });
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

      jest.useFakeTimers();
      try {
        begin();
        await jest.runAllTimersAsync();
      } finally {
        jest.useRealTimers();
      }

      expect(rejectMock).toHaveBeenCalledTimes(rejections);
      expect(dismissConfirmation).toHaveBeenCalledTimes(1);
      expect(rejectMock.mock.invocationCallOrder[0] ?? 0).toBeLessThan(
        dismissConfirmation.mock.invocationCallOrder[0],
      );
      expect(listPayDepositSessions()).toStrictEqual([]);
    },
  );
});
