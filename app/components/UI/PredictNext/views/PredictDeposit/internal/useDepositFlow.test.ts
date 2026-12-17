import { act } from '@testing-library/react-native';
import {
  TransactionStatus,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import Engine from '../../../../../../core/Engine';
import { renderHookWithProvider } from '../../../../../../util/test/renderWithProvider';
import { backgroundState } from '../../../../../../util/test/initial-root-state';
import { BASE_DEPOSIT_NETWORK } from '../../../config/depositEnvironment';
import {
  clearAllSessionDepositTransfers,
  recordSessionDepositTransfer,
} from '../../../funding';
import {
  makeDepositTransferTx,
  makePayRouteTxs,
} from '../../../funding/deposit/testUtils';
import {
  DEPOSIT_TEST_SUBJECT,
  depositTestFeatureFlags,
  signTestDeposit,
} from '../../../funding/deposit/depositSignature.testUtils';
import { encodeUsdcTransfer } from '../../../funding/deposit/usdcTransfer';
import type {
  PredictAmount,
  PredictDepositOperation,
  PredictEntityId,
  PredictHex,
  PredictTimestamp,
  PredictVenueId,
} from '../../../types';
import { useDepositFlow } from './useDepositFlow';

jest.mock('../../../../../../core/Engine', () => ({
  context: {
    TransactionController: {
      state: { transactions: [] },
      addTransaction: jest.fn(),
    },
    ApprovalController: {
      rejectRequest: jest.fn(),
    },
    NetworkController: {
      findNetworkClientIdByChainId: jest.fn(() => 'base-mainnet'),
    },
  },
  controllerMessenger: {
    call: jest.fn(),
    subscribe: jest.fn(),
    unsubscribe: jest.fn(),
  },
}));

const mockNavigateToConfirmation = jest.fn();

jest.mock(
  '../../../../../Views/confirmations/hooks/useConfirmNavigation',
  () => ({
    useConfirmNavigation: () => ({
      navigateToConfirmation: mockNavigateToConfirmation,
    }),
  }),
);

const VENUE_ID = 'kalshi' as PredictVenueId;
const FUNDING_WALLET: PredictHex = '0x0000000000000000000000000000000000000001';
const DEPOSIT_ADDRESS: PredictHex =
  '0x1111111111111111111111111111111111111111';
const USDC = BASE_DEPOSIT_NETWORK.usdc.address;
const TX_HASH: PredictHex = `0x${'ab'.repeat(32)}`;
const AMOUNT = '25.00' as PredictAmount;
const TRANSFER_DATA = encodeUsdcTransfer(DEPOSIT_ADDRESS, AMOUNT);

const makeDeposit = (
  overrides: Partial<PredictDepositOperation> = {},
): PredictDepositOperation => {
  const planExpiresAt = new Date(
    Date.now() + 10 * 60_000,
  ).toISOString() as PredictTimestamp;
  return {
    operationId: 'op-1' as PredictEntityId,
    status: 'awaiting_transfer',
    amount: AMOUNT,
    chainId: BASE_DEPOSIT_NETWORK.chainId,
    tokenContract: USDC,
    depositAddress: DEPOSIT_ADDRESS,
    planExpiresAt,
    txHash: null,
    createdAt: new Date().toISOString() as PredictTimestamp,
    next: {
      kind: 'wallet_transfer',
      chainId: BASE_DEPOSIT_NETWORK.chainId,
      tokenContract: USDC,
      amount: AMOUNT,
      depositAddress: DEPOSIT_ADDRESS,
      planExpiresAt,
    },
    ...overrides,
  };
};

const makeTx = (overrides: Partial<TransactionMeta> = {}): TransactionMeta =>
  makeDepositTransferTx(makeDeposit(), {
    txParams: {
      from: FUNDING_WALLET,
      to: USDC,
      data: TRANSFER_DATA,
      value: '0x0',
    },
    ...overrides,
  });

const makeDispatchedPayRoute = () =>
  makePayRouteTxs(makeDeposit(), {
    parent: { txParams: makeTx().txParams },
  });

const TEST_STATE = {
  engine: {
    backgroundState: {
      ...backgroundState,
      RemoteFeatureFlagController: {
        cacheTimestamp: 1,
        remoteFeatureFlags: depositTestFeatureFlags,
      },
    },
  },
};

describe('useDepositFlow', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest
      .spyOn(Date, 'now')
      .mockReturnValue(Date.parse('2026-11-13T12:00:00.000Z'));
    clearAllSessionDepositTransfers();
    Engine.context.TransactionController.state.transactions = [];
  });

  afterEach(() => {
    jest.restoreAllMocks();
    clearAllSessionDepositTransfers();
    Engine.context.TransactionController.state.transactions = [];
  });

  describe('cancelOpenDeposit', () => {
    it('cancels on the backend even without a Funding Wallet', async () => {
      const deposit = makeDeposit();
      jest.mocked(Engine.controllerMessenger.call).mockImplementation((async (
        action: string,
      ) => {
        if (action === 'PredictFundingService:getDeposit') {
          return deposit;
        }
        if (action === 'PredictFundingService:cancelDeposit') {
          return { ...deposit, status: 'cancelled', next: null };
        }
        return undefined;
      }) as unknown as typeof Engine.controllerMessenger.call);
      const { result } = renderHookWithProvider(
        () =>
          useDepositFlow({
            venueId: VENUE_ID,
            environment: undefined,
            fundingWallet: undefined,
            addressPollIntervalMs: 1000,
          }),
        { state: TEST_STATE },
      );

      let cancelled: boolean | undefined;
      await act(async () => {
        cancelled = await result.current.cancelOpenDeposit(deposit);
      });

      expect(cancelled).toBe(true);
      expect(Engine.controllerMessenger.call).toHaveBeenCalledWith(
        'PredictFundingService:cancelDeposit',
        VENUE_ID,
        deposit.operationId,
      );
    });
  });

  describe('hasSubmittedTransfer', () => {
    it('treats an uncertain direct failure as dispatched but not a proven direct revert', () => {
      const deposit = makeDeposit();
      const { result } = renderHookWithProvider(
        () =>
          useDepositFlow({
            venueId: VENUE_ID,
            environment: undefined,
            fundingWallet: FUNDING_WALLET,
            addressPollIntervalMs: 1000,
          }),
        { state: TEST_STATE },
      );

      expect(result.current.hasSubmittedTransfer(deposit)).toBe(false);

      Engine.context.TransactionController.state.transactions = [
        makeTx({ status: TransactionStatus.unapproved, hash: undefined }),
      ];
      expect(result.current.hasSubmittedTransfer(deposit)).toBe(false);

      Engine.context.TransactionController.state.transactions = [
        makeTx({ status: TransactionStatus.signed, hash: undefined }),
      ];
      expect(result.current.hasSubmittedTransfer(deposit)).toBe(true);

      Engine.context.TransactionController.state.transactions = [
        makeTx({ status: TransactionStatus.submitted, hash: TX_HASH }),
      ];
      expect(result.current.hasSubmittedTransfer(deposit)).toBe(true);

      Engine.context.TransactionController.state.transactions = [
        makeTx({ status: TransactionStatus.failed, hash: TX_HASH }),
      ];
      expect(result.current.hasSubmittedTransfer(deposit)).toBe(true);

      Engine.context.TransactionController.state.transactions = [
        makeTx({
          status: TransactionStatus.failed,
          hash: TX_HASH,
          error: {
            name: 'OnChainFailureError',
            message: 'Transaction failed on-chain',
          },
        }),
      ];
      expect(result.current.hasSubmittedTransfer(deposit)).toBe(false);

      Engine.context.TransactionController.state.transactions = [
        makeTx({
          status: TransactionStatus.failed,
          hash: undefined,
          rawTx: '0x02f8',
        }),
      ];
      expect(result.current.hasSubmittedTransfer(deposit)).toBe(true);

      Engine.context.TransactionController.state.transactions =
        makeDispatchedPayRoute();
      expect(result.current.hasSubmittedTransfer(deposit)).toBe(true);

      Engine.context.TransactionController.state.transactions = [];
      recordSessionDepositTransfer(
        {
          venueId: VENUE_ID,
          operationId: deposit.operationId,
          from: FUNDING_WALLET,
          plan: {
            chainId: BASE_DEPOSIT_NETWORK.chainId,
            tokenContract: USDC,
            amount: AMOUNT,
            depositAddress: DEPOSIT_ADDRESS,
            planExpiresAt: deposit.planExpiresAt as PredictTimestamp,
          },
        },
        {
          txHash: TX_HASH,
          chainId: BASE_DEPOSIT_NETWORK.chainId,
          to: USDC,
          data: TRANSFER_DATA,
        },
      );
      expect(result.current.hasSubmittedTransfer(deposit)).toBe(true);
    });
  });

  describe('without a resolved environment', () => {
    it('refuses start and payOpenDeposit when no transfer was submitted yet', async () => {
      const deposit = makeDeposit();
      const { result } = renderHookWithProvider(
        () =>
          useDepositFlow({
            venueId: VENUE_ID,
            environment: undefined,
            fundingWallet: FUNDING_WALLET,
            addressPollIntervalMs: 1000,
          }),
        { state: TEST_STATE },
      );

      let startOutcome: unknown;
      let continueOutcome: unknown;
      await act(async () => {
        startOutcome = await result.current.start(AMOUNT);
        continueOutcome = await result.current.payOpenDeposit(deposit);
      });

      expect(startOutcome).toBeUndefined();
      expect(continueOutcome).toBeUndefined();
      expect(Engine.controllerMessenger.call).not.toHaveBeenCalled();
      expect(
        Engine.context.TransactionController.addTransaction,
      ).not.toHaveBeenCalled();
    });

    it('reconciles and reports an already-submitted transfer on payOpenDeposit without environment', async () => {
      const deposit = makeDeposit();
      const reportedDeposit = makeDeposit({ status: 'processing' });
      Engine.context.TransactionController.state.transactions = [
        makeTx({ status: TransactionStatus.submitted, hash: TX_HASH }),
      ];
      jest.mocked(Engine.controllerMessenger.call).mockImplementation((async (
        action: string,
      ) => {
        if (action === 'PredictFundingService:getDeposit') {
          return deposit;
        }
        if (action === 'PredictFundingService:reportDepositTransfer') {
          return reportedDeposit;
        }
        return undefined;
      }) as never);

      const { result } = renderHookWithProvider(
        () =>
          useDepositFlow({
            venueId: VENUE_ID,
            environment: undefined,
            fundingWallet: FUNDING_WALLET,
            addressPollIntervalMs: 1000,
          }),
        { state: TEST_STATE },
      );

      let outcome: unknown;
      await act(async () => {
        outcome = await result.current.payOpenDeposit(deposit);
      });

      expect(outcome).toStrictEqual({
        kind: 'submitted',
        deposit: reportedDeposit,
        reported: true,
      });
      expect(Engine.controllerMessenger.call).toHaveBeenCalledWith(
        'PredictFundingService:reportDepositTransfer',
        VENUE_ID,
        deposit.operationId,
        {
          txHash: TX_HASH,
          chainId: BASE_DEPOSIT_NETWORK.chainId,
        },
      );
      expect(Engine.controllerMessenger.call).not.toHaveBeenCalledWith(
        'PredictFundingService:cancelDeposit',
        expect.anything(),
        expect.anything(),
      );
      expect(
        Engine.context.TransactionController.addTransaction,
      ).not.toHaveBeenCalled();
    });

    it('answers in_progress on payOpenDeposit for a deposit whose MetaMask Pay route went out, and sends or cancels nothing', async () => {
      const deposit = makeDeposit();
      Engine.context.TransactionController.state.transactions =
        makeDispatchedPayRoute();
      jest
        .mocked(Engine.controllerMessenger.call)
        .mockImplementation((async (action: string) =>
          action === 'PredictFundingService:getDeposit'
            ? deposit
            : undefined) as never);

      const { result } = renderHookWithProvider(
        () =>
          useDepositFlow({
            venueId: VENUE_ID,
            environment: undefined,
            fundingWallet: FUNDING_WALLET,
            addressPollIntervalMs: 1000,
          }),
        { state: TEST_STATE },
      );

      let outcome: unknown;
      await act(async () => {
        outcome = await result.current.payOpenDeposit(deposit);
      });

      expect(outcome).toStrictEqual({ kind: 'in_progress', deposit });
      expect(Engine.controllerMessenger.call).toHaveBeenCalledTimes(1);
      expect(
        Engine.context.TransactionController.addTransaction,
      ).not.toHaveBeenCalled();
    });

    it('prefers a submitted session hash over an unapproved wallet tx and reports without reopening confirmation', async () => {
      const deposit = makeDeposit();
      const reportedDeposit = makeDeposit({ status: 'processing' });
      Engine.context.TransactionController.state.transactions = [
        makeTx({ status: TransactionStatus.unapproved, hash: undefined }),
      ];
      recordSessionDepositTransfer(
        {
          venueId: VENUE_ID,
          operationId: deposit.operationId,
          from: FUNDING_WALLET,
          plan: {
            chainId: BASE_DEPOSIT_NETWORK.chainId,
            tokenContract: USDC,
            amount: AMOUNT,
            depositAddress: DEPOSIT_ADDRESS,
            planExpiresAt: deposit.planExpiresAt as PredictTimestamp,
          },
        },
        {
          txHash: TX_HASH,
          chainId: BASE_DEPOSIT_NETWORK.chainId,
          to: USDC,
          data: TRANSFER_DATA,
        },
      );
      jest.mocked(Engine.controllerMessenger.call).mockImplementation((async (
        action: string,
      ) => {
        if (action === 'PredictFundingService:getDeposit') {
          return deposit;
        }
        if (action === 'PredictFundingService:reportDepositTransfer') {
          return reportedDeposit;
        }
        return undefined;
      }) as never);

      const { result } = renderHookWithProvider(
        () =>
          useDepositFlow({
            venueId: VENUE_ID,
            environment: undefined,
            fundingWallet: FUNDING_WALLET,
            addressPollIntervalMs: 1000,
          }),
        { state: TEST_STATE },
      );

      expect(result.current.hasSubmittedTransfer(deposit)).toBe(true);

      let outcome: unknown;
      await act(async () => {
        outcome = await result.current.payOpenDeposit(deposit);
      });

      expect(outcome).toStrictEqual({
        kind: 'submitted',
        deposit: reportedDeposit,
        reported: true,
      });
      expect(Engine.controllerMessenger.call).toHaveBeenCalledWith(
        'PredictFundingService:reportDepositTransfer',
        VENUE_ID,
        deposit.operationId,
        {
          txHash: TX_HASH,
          chainId: BASE_DEPOSIT_NETWORK.chainId,
        },
      );
      expect(mockNavigateToConfirmation).not.toHaveBeenCalled();
      expect(
        Engine.context.TransactionController.addTransaction,
      ).not.toHaveBeenCalled();
    });
  });

  describe('retry after a lost report', () => {
    it('keeps funding identity stable across retries so runDeposit reuses its cached transfer without resending', async () => {
      const deposit = signTestDeposit(makeDeposit());
      const reportedDeposit = makeDeposit({ status: 'processing' });
      let reportAttempts = 0;
      jest.mocked(Engine.controllerMessenger.call).mockImplementation((async (
        action: string,
      ) => {
        if (action === 'PredictFundingService:getDeposit') {
          return deposit;
        }
        if (action === 'AuthenticationController:getSessionProfile') {
          return { canonicalProfileId: DEPOSIT_TEST_SUBJECT };
        }
        if (action === 'PredictFundingService:reportDepositTransfer') {
          reportAttempts += 1;
          if (reportAttempts === 1) {
            throw new Error('report timed out');
          }
          return reportedDeposit;
        }
        return undefined;
      }) as never);
      jest
        .mocked(Engine.context.TransactionController.addTransaction)
        .mockImplementation(async (txParams, options) => {
          const meta = makeTx({
            id: 'tx-retry-cache',
            status: TransactionStatus.submitted,
            hash: TX_HASH,
            requestId: options?.requestId,
            txParams,
          });
          return {
            result: Promise.resolve(TX_HASH),
            transactionMeta: meta,
          };
        });

      const { result } = renderHookWithProvider(
        () =>
          useDepositFlow({
            venueId: VENUE_ID,
            environment: {
              network: BASE_DEPOSIT_NETWORK,
              transferMode: 'wallet',
            },
            fundingWallet: FUNDING_WALLET,
            addressPollIntervalMs: 1000,
          }),
        { state: TEST_STATE },
      );

      let firstOutcome: unknown;
      await act(async () => {
        firstOutcome = await result.current.payOpenDeposit(deposit);
      });

      expect(firstOutcome).toStrictEqual({
        kind: 'submitted',
        deposit,
        reported: false,
      });

      // Clear both wallet transactions and the session store so only
      // runDeposit's WeakMap keyed by `deps.funding` retains the transfer.
      Engine.context.TransactionController.state.transactions = [];
      clearAllSessionDepositTransfers();

      let secondOutcome: unknown;
      await act(async () => {
        secondOutcome = await result.current.payOpenDeposit(deposit);
      });

      expect(secondOutcome).toStrictEqual({
        kind: 'submitted',
        deposit: reportedDeposit,
        reported: true,
      });
      expect(
        Engine.context.TransactionController.addTransaction,
      ).toHaveBeenCalledTimes(1);
      expect(reportAttempts).toBe(2);
    });
  });

  describe('double tap on confirm', () => {
    it('sends one transfer and one report when start is called twice while in flight', async () => {
      const deposit = signTestDeposit(makeDeposit());
      const reportedDeposit = makeDeposit({ status: 'processing' });
      let resolvePrepare!: (value: PredictDepositOperation) => void;
      const prepareGate = new Promise<PredictDepositOperation>((resolve) => {
        resolvePrepare = resolve;
      });
      jest.mocked(Engine.controllerMessenger.call).mockImplementation((async (
        action: string,
      ) => {
        if (action === 'PredictFundingService:prepareDeposit') {
          return await prepareGate;
        }
        if (action === 'AuthenticationController:getSessionProfile') {
          return { canonicalProfileId: DEPOSIT_TEST_SUBJECT };
        }
        if (action === 'PredictFundingService:reportDepositTransfer') {
          return reportedDeposit;
        }
        return undefined;
      }) as never);
      jest
        .mocked(Engine.context.TransactionController.addTransaction)
        .mockImplementation(async (txParams, options) => {
          const meta = makeTx({
            id: 'tx-double-tap',
            status: TransactionStatus.submitted,
            hash: TX_HASH,
            requestId: options?.requestId,
            txParams,
          });
          Engine.context.TransactionController.state.transactions = [meta];
          return {
            result: Promise.resolve(TX_HASH),
            transactionMeta: meta,
          };
        });

      const { result } = renderHookWithProvider(
        () =>
          useDepositFlow({
            venueId: VENUE_ID,
            environment: {
              network: BASE_DEPOSIT_NETWORK,
              transferMode: 'wallet',
            },
            fundingWallet: FUNDING_WALLET,
            addressPollIntervalMs: 1000,
          }),
        { state: TEST_STATE },
      );

      let firstOutcome: unknown;
      let secondOutcome: unknown;
      await act(async () => {
        const first = result.current.start(AMOUNT);
        const second = result.current.start(AMOUNT);
        resolvePrepare(deposit);
        [firstOutcome, secondOutcome] = await Promise.all([first, second]);
      });

      expect(secondOutcome).toBeUndefined();
      expect(firstOutcome).toStrictEqual({
        kind: 'submitted',
        deposit: reportedDeposit,
        reported: true,
      });
      const messengerCalls = jest.mocked(Engine.controllerMessenger.call).mock
        .calls;
      expect(
        messengerCalls.filter(
          ([action]) => action === 'PredictFundingService:prepareDeposit',
        ),
      ).toHaveLength(1);
      expect(
        Engine.context.TransactionController.addTransaction,
      ).toHaveBeenCalledTimes(1);
      expect(
        messengerCalls.filter(
          ([action]) =>
            action === 'PredictFundingService:reportDepositTransfer',
        ),
      ).toHaveLength(1);
    });
  });
});
