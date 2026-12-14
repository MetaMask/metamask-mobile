import { toast, type ToastOptions } from '@metamask/design-system-react-native';
import { providerErrors } from '@metamask/rpc-errors';
import { AccessibilityInfo, Linking } from 'react-native';
import InAppBrowser from 'react-native-inappbrowser-reborn';
import {
  TransactionStatus,
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import Routes from '../../../../../constants/navigation/Routes';
import Engine from '../../../../../core/Engine';
import NavigationService from '../../../../../core/NavigationService';
import { selectSelectedInternalAccountAddress } from '../../../../../selectors/accountsController';
import { getBlockExplorerTxUrl } from '../../../../../util/networks';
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
  selectNetworkConfigurations: () => ({}),
}));
jest.mock('../../../../../util/networks', () => {
  const actual = jest.requireActual<
    typeof import('../../../../../util/networks')
  >('../../../../../util/networks');
  return {
    ...actual,
    getBlockExplorerTxUrl: jest.fn(actual.getBlockExplorerTxUrl),
  };
});
jest.mock('../../../../../util/Logger', () => ({ error: jest.fn() }));

jest.mock('react-native-inappbrowser-reborn', () => ({
  __esModule: true,
  default: {
    isAvailable: jest.fn(),
    open: jest.fn(),
  },
}));

interface Result {
  resolve: (hash: string) => void;
  reject: (error: unknown) => void;
}
const paid = ({ resolve }: Result) => resolve(TX_HASH);
const closed = ({ reject }: Result) =>
  reject(providerErrors.userRejectedRequest());
const failed = ({ reject }: Result) => reject(new Error('Quote expired'));
const withDeposit = (ownsDeposit = true) =>
  updatePayDepositSession(ID, { deposit: PAY_DEPOSIT, ownsDeposit });
const { operationId } = PAY_DEPOSIT;
const cancel = ['PredictFundingService:cancelDeposit', 'kalshi', operationId];
const read = ['PredictFundingService:getDeposit', 'kalshi', operationId];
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
  const retry = jest.fn();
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
      retry,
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
    presentConfirmation.mockResolvedValue({
      isOpen: () => true,
      dismiss: dismissConfirmation,
    });
    retry.mockImplementation(() => begin());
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
    callMock.mockImplementation(async (...[action]: [string, ...unknown[]]) =>
      action === 'PredictFundingService:cancelDeposit'
        ? { ...PAY_DEPOSIT, status: 'cancelled', next: null }
        : PAY_DEPOSIT,
    );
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
    setTransactions([
      tx({ status: TransactionStatus.unapproved, hash: undefined }),
    ]);
    rejectMock.mockImplementation((_id, error) => results[0].reject(error));

    await start();

    expect(rejectMock).toHaveBeenCalledWith(ID, expect.anything());
    expect(rejectMock.mock.invocationCallOrder[0]).toBeLessThan(
      addMock.mock.invocationCallOrder[1],
    );
    expect(callMock.mock.calls).toStrictEqual([read, cancel]);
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
    const mockToast = jest.mocked(toast);
    const pressToastAction = (shownToast: ToastOptions): void => {
      shownToast.actionButtonOnPress?.(
        {} as Parameters<NonNullable<ToastOptions['actionButtonOnPress']>>[0],
      );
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
      mockToast.mockClear();
      jest
        .spyOn(AccessibilityInfo, 'announceForAccessibility')
        .mockImplementation(() => undefined);
      selectedAddress.mockReturnValue(FROM);
    });

    afterEach(() => {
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
      expect(mockToast).not.toHaveBeenCalled();

      await settle([tx()], paid);

      expect(mockToast).toHaveBeenCalledTimes(1);
      const shownToast = mockToast.mock.calls[0][0];
      expect(shownToast.title).toBe('Adding funds');
      expect(shownToast.actionButtonLabel).toBe('Track');
      pressToastAction(shownToast);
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

      expect(mockToast).not.toHaveBeenCalled();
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

      expect(mockToast).not.toHaveBeenCalled();
    });

    it('does not cancel a submitted transfer that does not pay the plan', async () => {
      await start();
      withPlan();

      await settle([tx({ txParams: { from: FROM, data: '0x' } })], paid);

      expect(mockToast).not.toHaveBeenCalled();
      expect(callMock).not.toHaveBeenCalled();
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
      expect(mockToast).not.toHaveBeenCalled();
      onStateChange(state);
      onStateChange(state);
      expect(mockToast).toHaveBeenCalledTimes(1);
      await settle([tx()], paid);

      expect(mockToast).toHaveBeenCalledTimes(1);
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

      expect(mockToast).toHaveBeenCalledTimes(1);
      expect(mockToast.mock.calls[0][0].title).toBe('Adding funds');
      await settle([tx()], paid);
      expect(mockToast).toHaveBeenCalledTimes(1);
    });

    it('tracks the settlement hash in the explorer if the wallet row is gone', async () => {
      jest.mocked(InAppBrowser.isAvailable).mockResolvedValue(true);
      const open = jest
        .mocked(InAppBrowser.open)
        .mockResolvedValue({ type: 'cancel' });
      const openURL = jest
        .spyOn(Linking, 'openURL')
        .mockResolvedValue(undefined);
      await start({ network: BASE_DEPOSIT_NETWORK });
      withPlan();

      await settle([], paid);
      const shownToast = mockToast.mock.calls[0][0];
      expect(shownToast.actionButtonLabel).toBe('Track');
      pressToastAction(shownToast);
      await flushMicrotasks();

      expect(open).toHaveBeenCalledWith(`https://basescan.org/tx/${TX_HASH}`);
      expect(openURL).not.toHaveBeenCalled();
      expect(navigate).not.toHaveBeenCalled();
    });

    it('falls back to the external browser when the in-app browser fails', async () => {
      jest.mocked(InAppBrowser.isAvailable).mockResolvedValue(true);
      jest
        .mocked(InAppBrowser.open)
        .mockRejectedValue(new Error('browser unavailable'));
      const openURL = jest
        .spyOn(Linking, 'openURL')
        .mockResolvedValue(undefined);
      await start({ network: BASE_DEPOSIT_NETWORK });
      withPlan();

      await settle([], paid);
      pressToastAction(mockToast.mock.calls[0][0]);
      await flushMicrotasks();

      expect(openURL).toHaveBeenCalledWith(
        `https://basescan.org/tx/${TX_HASH}`,
      );
      expect(navigate).not.toHaveBeenCalled();
    });

    it('opens Activity when both the in-app and external browsers fail', async () => {
      jest.mocked(InAppBrowser.isAvailable).mockResolvedValue(true);
      jest
        .mocked(InAppBrowser.open)
        .mockRejectedValue(new Error('browser unavailable'));
      const openURL = jest
        .spyOn(Linking, 'openURL')
        .mockRejectedValue(new Error('no handler'));
      await start({ network: BASE_DEPOSIT_NETWORK });
      withPlan();

      await settle([], paid);
      pressToastAction(mockToast.mock.calls[0][0]);
      await flushMicrotasks();

      expect(openURL).toHaveBeenCalledWith(
        `https://basescan.org/tx/${TX_HASH}`,
      );
      expect(navigate).toHaveBeenLastCalledWith(Routes.TRANSACTIONS_VIEW);
    });

    it('opens Activity when building an explorer URL throws', async () => {
      const openURL = jest
        .spyOn(Linking, 'openURL')
        .mockResolvedValue(undefined);
      jest.mocked(getBlockExplorerTxUrl).mockImplementationOnce(() => {
        throw new TypeError('Invalid URL');
      });
      await start({ network: BASE_DEPOSIT_NETWORK });
      withPlan();
      await settle([], paid);

      pressToastAction(mockToast.mock.calls[0][0]);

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

      expect(mockToast).not.toHaveBeenCalled();
    });

    it('reopens Pay only when an unsent failure is safe to retry', async () => {
      await start();
      withPlan();

      await settle(
        [tx({ status: TransactionStatus.failed, hash: undefined })],
        failed,
      );
      const shownToast = mockToast.mock.calls[0][0];
      expect(shownToast.actionButtonLabel).toBe('Try again');
      pressToastAction(shownToast);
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
      pressToastAction(mockToast.mock.calls[0][0]);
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

        expect(callMock).not.toHaveBeenCalledWith(...cancel);
        expect(mockToast).toHaveBeenCalledTimes(1);
        const shownToast = mockToast.mock.calls[0][0];
        expect(shownToast.actionButtonLabel).toBe('Track');
        pressToastAction(shownToast);
        expect(addMock).toHaveBeenCalledTimes(1);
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

      expect(mockToast).toHaveBeenCalledTimes(1);
      const shownToast = mockToast.mock.calls[0][0];
      expect(shownToast.actionButtonLabel).toBe('Track');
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

      expect(mockToast).not.toHaveBeenCalled();
      expect(callMock.mock.calls).toStrictEqual([read, cancel]);
    });

    it('tracks a source hash learned at rejection after the wallet row is gone', async () => {
      jest.mocked(InAppBrowser.isAvailable).mockResolvedValue(true);
      const open = jest
        .mocked(InAppBrowser.open)
        .mockResolvedValue({ type: 'cancel' });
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

      expect(mockToast).toHaveBeenCalledTimes(1);
      const shownToast = mockToast.mock.calls[0][0];
      expect(shownToast.actionButtonLabel).toBe('Track');
      pressToastAction(shownToast);
      await flushMicrotasks();
      expect(open).toHaveBeenCalledWith(`https://basescan.org/tx/${TX_HASH}`);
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

      expect(mockToast).toHaveBeenCalledTimes(2);
      const shownToast = mockToast.mock.calls[1][0];
      expect(shownToast.actionButtonLabel).toBe('Track');
    });

    it('does not toast a wallet rejection or start Pay for Polymarket', async () => {
      await start();
      withPlan();

      await settle([], closed);
      expect(await start({ venueId: 'polymarket' as PredictVenueId })).toBe(
        false,
      );

      expect(mockToast).not.toHaveBeenCalled();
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
  const withAdoptedPlan = () => {
    withPlan();
    updatePayDepositSession(ID, { ownsDeposit: false });
  };
  it.each`
    title                                                                        | press              | transactions   | outcome   | calls
    ${'keeps the deposit when the submitted transfer does not pay the plan'}     | ${withPlan}        | ${unpaying}    | ${paid}   | ${[]}
    ${'cancels the deposit when the user closes the screen'}                     | ${withPlan}        | ${[]}          | ${closed} | ${[read, cancel]}
    ${'keeps a deposit adopted from a conflict when the user closes the screen'} | ${withAdoptedPlan} | ${[]}          | ${closed} | ${[]}
    ${'cancels the deposit when the transfer fails before its route went out'}   | ${withPlan}        | ${failedTx}    | ${failed} | ${[read, cancel]}
    ${'keeps the deposit when the transfer fails after its route went out'}      | ${withPlan}        | ${relayed}     | ${failed} | ${[]}
    ${'keeps the deposit when the submitted transfer left the wallet'}           | ${withPlan}        | ${[]}          | ${paid}   | ${[]}
    ${'keeps a deposit with no plan when a submitted transfer lacks a tag'}      | ${withDeposit}     | ${untagged}    | ${paid}   | ${[]}
    ${'keeps a deposit with no plan when a tagged placeholder was submitted'}    | ${withDeposit}     | ${placeholder} | ${paid}   | ${[]}
    ${'reports a deposit with no plan the tagged transfer pays'}                 | ${withDeposit}     | ${[tx()]}      | ${paid}   | ${[report]}
    ${'cancels nothing when closed before Continue'}                             | ${jest.fn()}       | ${[]}          | ${closed} | ${[]}
    ${'cancels nothing when submitted before Continue'}                          | ${jest.fn()}       | ${placeholder} | ${paid}   | ${[]}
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
