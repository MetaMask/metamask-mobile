import {
  Messenger,
  MOCK_ANY_NAMESPACE,
  type MockAnyNamespace,
} from '@metamask/messenger';
import {
  TransactionStatus,
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import {
  buildPredictNextIntegrationHarness as createPredictNextIntegrationHarness,
  routePredictApi,
  type PredictFetchResponder,
  type PredictNextIntegrationHarness,
} from '../../../../../tests/integration/harnesses/predict-next';
import { getPredictFundingServiceMessenger } from '../../../../core/Engine/messengers/predict-funding-service-messenger';
import {
  KALSHI_VENUE_ID,
  KalshiRemoteAdapter,
} from '../adapters/remote/KalshiRemoteAdapter';
import { PredictApiReadClient } from '../adapters/remote/PredictApiReadClient';
import { BASE_SEPOLIA_DEPOSIT_NETWORK } from '../config/depositEnvironment';
import awaitingTransfer from '../contracts/v1/fixtures/funding-contract/awaiting-transfer.json';
import cancelled from '../contracts/v1/fixtures/funding-contract/cancelled.json';
import credited from '../contracts/v1/fixtures/funding-contract/credited.json';
import transferReported from '../contracts/v1/fixtures/funding-contract/transfer-reported.json';
import { PredictErrorCode } from '../errors';
import { findMatchingDepositTransaction } from '../funding/deposit/reconcileDepositTransfer';
import {
  continueDeposit,
  payDeposit,
  type DepositWorkflowDeps,
} from '../funding/deposit/runDeposit';
import {
  DEFAULT_DEPOSIT_SENDER,
  flushMicrotasks,
  makeDepositTransferTx,
} from '../funding/deposit/testUtils';
import { encodeUsdcTransfer } from '../funding/deposit/usdcTransfer';
import type {
  PredictAmount,
  PredictDepositOperation,
  PredictHex,
} from '../types';
import {
  PredictFundingService,
  type PredictFundingServiceActions,
  type PredictFundingServiceEvents,
} from './PredictFundingService';

const OPERATION_ID = awaitingTransfer.operationId;
const DEPOSITS_PATH = '/v1/venues/kalshi/deposits';
const DEPOSIT_PATH = `/v1/venues/kalshi/deposits/${OPERATION_ID}`;
const TRANSFER_PATH = `/v1/venues/kalshi/deposits/${OPERATION_ID}/transfer`;
const CANCEL_PATH = `/v1/venues/kalshi/deposits/${OPERATION_ID}/cancel`;
const BALANCE_PATH = '/v1/venues/kalshi/balance';
const SUMMARY_PATH = '/v1/venues/kalshi/portfolio/summary';
const POSITIONS_PATH = '/v1/venues/kalshi/positions';
const ACTIVITY_PATH = '/v1/venues/kalshi/activity';

const TX_HASH = transferReported.txHash as PredictHex;

describe('PredictFundingService deposit resume across service restart', () => {
  const harnesses: PredictNextIntegrationHarness[] = [];
  const services: PredictFundingService[] = [];

  const callsTo = (harness: PredictNextIntegrationHarness, path: string) =>
    harness.fetchMock.mock.calls.filter(([url]) => {
      const urlString =
        typeof url === 'string' ? url : url instanceof URL ? url.href : url.url;
      return new URL(urlString).pathname === path;
    });

  afterEach(() => {
    services.splice(0).forEach((service) => service.destroy());
    harnesses.splice(0).forEach((harness) => harness.destroy());
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('reports a broadcast transfer exactly once across a service kill/restart and refreshes only Balance and Summary', async () => {
    jest.useFakeTimers();
    let nowMs = Date.parse(awaitingTransfer.createdAt) + 5_000;
    let depositState: unknown = awaitingTransfer;
    let availableBalance = '10.00';
    let detailReadsAfterReport = 0;

    const makeApiHandler = () =>
      routePredictApi({
        [DEPOSITS_PATH]: () => ({
          body: {
            deposits:
              depositState === awaitingTransfer ||
              depositState === transferReported
                ? [depositState]
                : [],
          },
        }),
        [TRANSFER_PATH]: () => {
          depositState = transferReported;
          return { body: transferReported };
        },
        [DEPOSIT_PATH]: () => {
          detailReadsAfterReport += 1;
          if (detailReadsAfterReport >= 2) {
            depositState = credited;
            availableBalance = '35.50';
          }
          return { body: depositState };
        },
        [BALANCE_PATH]: () => ({
          body: {
            venueId: 'kalshi',
            currency: 'USD',
            available: availableBalance,
          },
        }),
        [SUMMARY_PATH]: () => ({
          body: {
            venueId: 'kalshi',
            currency: 'USD',
            availableBalance,
            positionsValue: '0.00',
            totalValue: availableBalance,
            unrealizedPnl: '0.00',
            unrealizedPnlPercent: '0.00',
          },
        }),
      });

    // Wallet TransactionController state persists across a service kill/restart.
    const transactions: TransactionMeta[] = [];

    const startAppSession = () => {
      const harness = createPredictNextIntegrationHarness(makeApiHandler());
      harnesses.push(harness);
      const messenger = getPredictFundingServiceMessenger(
        harness.messenger as unknown as Parameters<
          typeof getPredictFundingServiceMessenger
        >[0],
      );
      const invalidateSpy = jest.spyOn(messenger, 'call');
      const publishSpy = jest.spyOn(messenger, 'publish');
      const service = new PredictFundingService({
        messenger,
        funding: harness.adapter.funding,
        venueId: harness.adapter.venueId,
        getTransactions: () => transactions,
        now: () => nowMs,
      });
      services.push(service);
      return { harness, service, invalidateSpy, publishSpy };
    };

    // 1. Session A: seed Balance, list open deposit, then user broadcasts transfer on-chain.
    const sessionA = startAppSession();
    const initialBalance =
      await sessionA.harness.portfolioService.getBalance(KALSHI_VENUE_ID);
    expect(initialBalance.available).toBe('10.00');

    const openBeforeBroadcast =
      await sessionA.service.listOpenDeposits(KALSHI_VENUE_ID);
    expect(openBeforeBroadcast).toHaveLength(1);
    expect(sessionA.service.getDepositStatus(KALSHI_VENUE_ID)?.status).toBe(
      'awaiting_transfer',
    );

    transactions.push(
      makeDepositTransferTx(awaitingTransfer, {
        id: 'tx-broadcast-1',
        time: nowMs,
        hash: TX_HASH,
      }),
    );

    // 2. Kill session A BEFORE reportDepositTransfer ever happens.
    sessionA.service.destroy();
    services.pop();
    sessionA.harness.destroy();
    harnesses.pop();
    expect(callsTo(sessionA.harness, TRANSFER_PATH)).toHaveLength(0);

    // 3. Restart service in session B and resume on start.
    const sessionB = startAppSession();
    await Promise.all([
      sessionB.service.resumeDeposits(),
      sessionB.service.resumeDeposits(),
    ]);

    // Exactly one transfer report went over the wire.
    expect(callsTo(sessionB.harness, TRANSFER_PATH)).toHaveLength(1);
    const transferBody = callsTo(sessionB.harness, TRANSFER_PATH)[0][1]?.body;
    expect(typeof transferBody).toBe('string');
    expect(JSON.parse(transferBody as string)).toEqual({
      txHash: TX_HASH,
      chainId: awaitingTransfer.chainId,
    });
    expect(sessionB.service.getDepositStatus(KALSHI_VENUE_ID)?.status).toBe(
      'processing',
    );

    // Pending deposit amount is never added to the authoritative balance.
    const balanceWhileProcessing =
      await sessionB.harness.portfolioService.getBalance(KALSHI_VENUE_ID);
    expect(balanceWhileProcessing.available).toBe('10.00');

    // 4. First poll (2s) stays processing; second poll (+4s) reaches completed.
    nowMs += 2_000;
    jest.advanceTimersByTime(2_000);
    await flushMicrotasks();
    expect(sessionB.service.getDepositStatus(KALSHI_VENUE_ID)?.status).toBe(
      'processing',
    );

    nowMs += 4_000;
    jest.advanceTimersByTime(4_000);
    await flushMicrotasks();

    // Still only one transfer report total.
    expect(callsTo(sessionB.harness, TRANSFER_PATH)).toHaveLength(1);
    expect(sessionB.service.getDepositStatus(KALSHI_VENUE_ID)).toBeNull();

    // depositResolved published exactly once with status completed.
    const resolvedEvents = sessionB.publishSpy.mock.calls.filter(
      ([event]) => event === 'PredictFundingService:depositResolved',
    );
    expect(resolvedEvents).toHaveLength(1);
    expect(resolvedEvents[0][1]).toMatchObject({
      venueId: KALSHI_VENUE_ID,
      deposit: expect.objectContaining({
        operationId: OPERATION_ID,
        status: 'completed',
      }),
    });

    // Only Balance and Portfolio Summary query families were invalidated.
    const invalidatedKeys = sessionB.invalidateSpy.mock.calls
      .filter(
        ([action]) => action === 'PredictPortfolioService:invalidateQueries',
      )
      .map(([, request]) => (request as { queryKey: unknown }).queryKey);
    expect(invalidatedKeys).toEqual([
      ['PredictPortfolioService:getBalance', KALSHI_VENUE_ID],
      ['PredictPortfolioService:getPortfolioSummary', KALSHI_VENUE_ID],
    ]);

    // Positions and Activity were never touched.
    expect(callsTo(sessionB.harness, POSITIONS_PATH)).toHaveLength(0);
    expect(callsTo(sessionB.harness, ACTIVITY_PATH)).toHaveLength(0);

    // Authoritative balance now reflects the credited amount.
    const finalBalance =
      await sessionB.harness.portfolioService.getBalance(KALSHI_VENUE_ID);
    expect(finalBalance.available).toBe('35.50');
  });

  it('produces one server-side credit when the transfer report response is lost before restart', async () => {
    jest.useFakeTimers();
    let nowMs = Date.parse(awaitingTransfer.createdAt) + 5_000;
    let depositState: unknown = awaitingTransfer;
    let availableBalance = '10.00';
    let creditCount = 0;
    let dropFirstTransferResponse = true;
    let detailReadsAfterResume = 0;

    const baseRoutes = routePredictApi({
      [DEPOSITS_PATH]: () => ({
        body: {
          deposits:
            depositState === awaitingTransfer ||
            depositState === transferReported
              ? [depositState]
              : [],
        },
      }),
      [DEPOSIT_PATH]: () => {
        detailReadsAfterResume += 1;
        if (creditCount === 1 && detailReadsAfterResume >= 1) {
          depositState = credited;
          availableBalance = '35.50';
        }
        return { body: depositState };
      },
      [BALANCE_PATH]: () => ({
        body: {
          venueId: 'kalshi',
          currency: 'USD',
          available: availableBalance,
        },
      }),
      [SUMMARY_PATH]: () => ({
        body: {
          venueId: 'kalshi',
          currency: 'USD',
          availableBalance,
          positionsValue: '0.00',
          totalValue: availableBalance,
          unrealizedPnl: '0.00',
          unrealizedPnlPercent: '0.00',
        },
      }),
    });

    const makeApiHandler =
      (): PredictFetchResponder =>
      async (
        input,
        init,
      ): Promise<Awaited<ReturnType<PredictFetchResponder>>> => {
        const url = new URL(input);
        if (url.pathname === TRANSFER_PATH) {
          // Server idempotently records the transfer once even if the HTTP
          // response is lost on the first attempt.
          if (creditCount === 0) {
            creditCount = 1;
            depositState = transferReported;
          }
          if (dropFirstTransferResponse) {
            dropFirstTransferResponse = false;
            throw new TypeError('Network request failed');
          }
          return { body: depositState };
        }
        return baseRoutes(input, init);
      };

    const persistedTransactions = JSON.stringify([
      makeDepositTransferTx(awaitingTransfer, {
        id: 'tx-broadcast-lost-response',
        time: nowMs,
        hash: TX_HASH,
      }),
    ]);

    const startAppSession = (transactions: TransactionMeta[]) => {
      const harness = createPredictNextIntegrationHarness(makeApiHandler());
      harnesses.push(harness);
      const messenger = getPredictFundingServiceMessenger(
        harness.messenger as unknown as Parameters<
          typeof getPredictFundingServiceMessenger
        >[0],
      );
      const invalidateSpy = jest.spyOn(messenger, 'call');
      const publishSpy = jest.spyOn(messenger, 'publish');
      const service = new PredictFundingService({
        messenger,
        funding: harness.adapter.funding,
        venueId: harness.adapter.venueId,
        getTransactions: () => transactions,
        now: () => nowMs,
      });
      services.push(service);
      return { harness, service, invalidateSpy, publishSpy };
    };

    // Session A: server records the transfer report, then the HTTP response drops.
    const sessionA = startAppSession(
      JSON.parse(persistedTransactions) as TransactionMeta[],
    );
    await sessionA.service.resumeDeposits();
    expect(creditCount).toBe(1);
    expect(callsTo(sessionA.harness, TRANSFER_PATH)).toHaveLength(1);

    // Kill session A before it ever receives a response or polls completion.
    sessionA.service.destroy();
    services.pop();
    sessionA.harness.destroy();
    harnesses.pop();

    // Session B: cold restart restores wallet transactions and resumes.
    const sessionB = startAppSession(
      JSON.parse(persistedTransactions) as TransactionMeta[],
    );
    await sessionB.service.resumeDeposits();

    // Poll picks up completion from the server-recorded transfer.
    nowMs += 2_000;
    jest.advanceTimersByTime(2_000);
    await flushMicrotasks();

    expect(creditCount).toBe(1);
    expect(sessionB.service.getDepositStatus(KALSHI_VENUE_ID)).toBeNull();

    const resolvedEvents = sessionB.publishSpy.mock.calls.filter(
      ([event]) => event === 'PredictFundingService:depositResolved',
    );
    expect(resolvedEvents).toHaveLength(1);
    expect(resolvedEvents[0][1]).toMatchObject({
      venueId: KALSHI_VENUE_ID,
      deposit: expect.objectContaining({
        operationId: OPERATION_ID,
        status: 'completed',
      }),
    });

    const invalidatedKeys = sessionB.invalidateSpy.mock.calls
      .filter(
        ([action]) => action === 'PredictPortfolioService:invalidateQueries',
      )
      .map(([, request]) => (request as { queryKey: unknown }).queryKey);
    expect(invalidatedKeys).toEqual([
      ['PredictPortfolioService:getBalance', KALSHI_VENUE_ID],
      ['PredictPortfolioService:getPortfolioSummary', KALSHI_VENUE_ID],
    ]);

    const finalBalance =
      await sessionB.harness.portfolioService.getBalance(KALSHI_VENUE_ID);
    expect(finalBalance.available).toBe('35.50');
  });

  it('sends no HTTP request when changeIdentity aborts while getBearerToken is held', async () => {
    let resolveToken: ((token: string) => void) | undefined;
    const fetchMock = jest.fn();
    const client = new PredictApiReadClient({
      baseUrl: 'https://api.predict.test',
      clientVersion: '1.0.0',
      getBearerToken: async () =>
        await new Promise<string>((resolve) => {
          resolveToken = resolve;
        }),
      fetch: fetchMock,
    });
    const adapter = new KalshiRemoteAdapter(client);
    const rootMessenger = new Messenger<
      MockAnyNamespace,
      PredictFundingServiceActions,
      PredictFundingServiceEvents
    >({ namespace: MOCK_ANY_NAMESPACE });
    const messenger = getPredictFundingServiceMessenger(rootMessenger);
    const service = new PredictFundingService({
      messenger,
      funding: adapter.funding,
      venueId: adapter.venueId,
    });
    services.push(service);

    const resumePromise = service.resumeDeposits();
    await flushMicrotasks();
    expect(resolveToken).toBeDefined();

    // Logout or profile change occurs before getBearerToken resolves.
    service.changeIdentity();
    resolveToken?.('stale-or-replacement-token');
    await resumePromise;

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('keeps an awaiting_transfer deposit across a service kill/restart before broadcast and Continue reopens the same plan while more than 2 minutes remain', async () => {
    let nowMs = Date.parse(awaitingTransfer.createdAt) + 5_000;
    let depositState: unknown = awaitingTransfer;

    const makeApiHandler = () =>
      routePredictApi({
        [DEPOSITS_PATH]: () => ({
          body: {
            deposits:
              depositState === awaitingTransfer ||
              depositState === transferReported
                ? [depositState]
                : [],
          },
        }),
        [DEPOSIT_PATH]: () => ({ body: depositState }),
        [TRANSFER_PATH]: () => {
          depositState = transferReported;
          return { body: transferReported };
        },
        [CANCEL_PATH]: () => {
          depositState = cancelled;
          return { body: cancelled };
        },
      });

    const transactions: TransactionMeta[] = [];

    const startAppSession = () => {
      const harness = createPredictNextIntegrationHarness(makeApiHandler());
      harnesses.push(harness);
      const messenger = getPredictFundingServiceMessenger(
        harness.messenger as unknown as Parameters<
          typeof getPredictFundingServiceMessenger
        >[0],
      );
      const service = new PredictFundingService({
        messenger,
        funding: harness.adapter.funding,
        venueId: harness.adapter.venueId,
        getTransactions: () => transactions,
        now: () => nowMs,
      });
      services.push(service);
      return { harness, service };
    };

    // 1. Session A sees the open awaiting_transfer deposit and dies BEFORE broadcast.
    const sessionA = startAppSession();
    await sessionA.service.listOpenDeposits(KALSHI_VENUE_ID);
    expect(sessionA.service.getDepositStatus(KALSHI_VENUE_ID)?.status).toBe(
      'awaiting_transfer',
    );
    sessionA.service.destroy();
    services.pop();
    sessionA.harness.destroy();
    harnesses.pop();
    expect(callsTo(sessionA.harness, TRANSFER_PATH)).toHaveLength(0);
    expect(callsTo(sessionA.harness, CANCEL_PATH)).toHaveLength(0);

    // 2. Session B restarts: operation remains waiting for transfer with its original plan.
    const sessionB = startAppSession();
    await sessionB.service.resumeDeposits();

    const resumed = sessionB.service.getDepositStatus(KALSHI_VENUE_ID);
    expect(resumed).toMatchObject({
      operationId: OPERATION_ID,
      status: 'awaiting_transfer',
      depositAddress: awaitingTransfer.depositAddress,
      amount: awaitingTransfer.amount,
    });
    expect(callsTo(sessionB.harness, TRANSFER_PATH)).toHaveLength(0);
    expect(callsTo(sessionB.harness, CANCEL_PATH)).toHaveLength(0);

    // 3. Continue with more than 2 minutes remaining reopens the exact same plan and submits it.
    nowMs = Date.parse(awaitingTransfer.planExpiresAt) - 121_000;
    const send = jest.fn(async () => ({
      txHash: TX_HASH,
      chainId: awaitingTransfer.chainId,
      to: awaitingTransfer.tokenContract as PredictHex,
      data: encodeUsdcTransfer(
        awaitingTransfer.depositAddress as PredictHex,
        awaitingTransfer.amount as PredictAmount,
      ),
    }));
    const deps: DepositWorkflowDeps = {
      funding: {
        prepareDeposit: async (params) =>
          sessionB.service.prepareDeposit(KALSHI_VENUE_ID, params, {
            kind: 'user-approved',
          }),
        getDeposit: async (id) =>
          sessionB.service.getDeposit(KALSHI_VENUE_ID, id),
        listOpenDeposits: async () =>
          sessionB.service.listOpenDeposits(KALSHI_VENUE_ID),
        reportDepositTransfer: async (id, params) =>
          sessionB.service.reportDepositTransfer(KALSHI_VENUE_ID, id, params),
        cancelDeposit: async (id) =>
          sessionB.service.cancelDeposit(KALSHI_VENUE_ID, id),
      },
      executor: { mode: 'wallet', send },
      network: BASE_SEPOLIA_DEPOSIT_NETWORK,
      from: DEFAULT_DEPOSIT_SENDER,
      walletAddresses: [DEFAULT_DEPOSIT_SENDER],
      now: () => nowMs,
      wait: jest.fn(async () => undefined),
      addressPoll: { intervalMs: 2_000, attempts: 3 },
      isUserRejection: (error) => (error as { code?: number })?.code === 4001,
      logError: jest.fn(),
    };

    const outcome = await continueDeposit(
      deps,
      resumed as PredictDepositOperation,
    );

    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith({
      operationId: OPERATION_ID,
      from: DEFAULT_DEPOSIT_SENDER,
      chainId: awaitingTransfer.chainId,
      tokenContract: awaitingTransfer.tokenContract,
      recipient: awaitingTransfer.depositAddress,
      amount: awaitingTransfer.amount,
    });
    expect(outcome).toMatchObject({
      kind: 'submitted',
      reported: true,
      deposit: expect.objectContaining({
        operationId: OPERATION_ID,
        status: 'processing',
      }),
    });
    expect(callsTo(sessionB.harness, TRANSFER_PATH)).toHaveLength(1);
    expect(callsTo(sessionB.harness, CANCEL_PATH)).toHaveLength(0);
    expect(sessionB.service.getDepositStatus(KALSHI_VENUE_ID)?.status).toBe(
      'processing',
    );
  });

  it('cancels a restarted awaiting_transfer deposit on Cancel without reporting a transfer', async () => {
    let depositState: unknown = awaitingTransfer;
    const makeApiHandler = () =>
      routePredictApi({
        [DEPOSITS_PATH]: () => ({
          body: {
            deposits: depositState === awaitingTransfer ? [depositState] : [],
          },
        }),
        [CANCEL_PATH]: () => {
          depositState = cancelled;
          return { body: cancelled };
        },
        [TRANSFER_PATH]: () => ({ body: transferReported }),
      });

    const startAppSession = () => {
      const harness = createPredictNextIntegrationHarness(makeApiHandler());
      harnesses.push(harness);
      const messenger = getPredictFundingServiceMessenger(
        harness.messenger as unknown as Parameters<
          typeof getPredictFundingServiceMessenger
        >[0],
      );
      const publishSpy = jest.spyOn(messenger, 'publish');
      const service = new PredictFundingService({
        messenger,
        funding: harness.adapter.funding,
        venueId: harness.adapter.venueId,
        getTransactions: () => [],
      });
      services.push(service);
      return { harness, service, publishSpy };
    };

    const sessionA = startAppSession();
    await sessionA.service.listOpenDeposits(KALSHI_VENUE_ID);
    sessionA.service.destroy();
    services.pop();
    sessionA.harness.destroy();
    harnesses.pop();

    const sessionB = startAppSession();
    await sessionB.service.resumeDeposits();
    expect(sessionB.service.getDepositStatus(KALSHI_VENUE_ID)?.status).toBe(
      'awaiting_transfer',
    );

    const cancelledDeposit = await sessionB.service.cancelDeposit(
      KALSHI_VENUE_ID,
      OPERATION_ID,
    );

    expect(cancelledDeposit.status).toBe('cancelled');
    expect(callsTo(sessionB.harness, CANCEL_PATH)).toHaveLength(1);
    expect(callsTo(sessionB.harness, TRANSFER_PATH)).toHaveLength(0);
    expect(sessionB.service.getDepositStatus(KALSHI_VENUE_ID)?.status).toBe(
      'cancelled',
    );
    expect(
      sessionB.publishSpy.mock.calls.filter(
        ([event]) => event === 'PredictFundingService:depositResolved',
      ),
    ).toEqual([
      [
        'PredictFundingService:depositResolved',
        {
          venueId: KALSHI_VENUE_ID,
          deposit: expect.objectContaining({
            operationId: OPERATION_ID,
            status: 'cancelled',
          }),
        },
      ],
    ]);
  });

  it.each([
    [
      'user rejection',
      Object.assign(new Error('User rejected'), { code: 4001 }),
    ],
    ['transfer failure', new Error('nonce too low')],
  ] as const)(
    'cancels the deposit and reports no transfer when live payment ends in %s',
    async (label, transferError) => {
      let depositState: unknown = awaitingTransfer;
      const harness = createPredictNextIntegrationHarness(
        routePredictApi({
          [DEPOSITS_PATH]: () => ({
            body: {
              deposits: depositState === awaitingTransfer ? [depositState] : [],
            },
          }),
          [CANCEL_PATH]: () => {
            depositState = cancelled;
            return { body: cancelled };
          },
          [TRANSFER_PATH]: () => ({ body: transferReported }),
        }),
      );
      harnesses.push(harness);
      const messenger = getPredictFundingServiceMessenger(
        harness.messenger as unknown as Parameters<
          typeof getPredictFundingServiceMessenger
        >[0],
      );
      const publishSpy = jest.spyOn(messenger, 'publish');
      const service = new PredictFundingService({
        messenger,
        funding: harness.adapter.funding,
        venueId: harness.adapter.venueId,
        getTransactions: () => [],
      });
      services.push(service);

      await service.listOpenDeposits(KALSHI_VENUE_ID);
      const deps: DepositWorkflowDeps = {
        funding: {
          prepareDeposit: async (params) =>
            service.prepareDeposit(KALSHI_VENUE_ID, params, {
              kind: 'user-approved',
            }),
          getDeposit: async (id) => service.getDeposit(KALSHI_VENUE_ID, id),
          listOpenDeposits: async () =>
            service.listOpenDeposits(KALSHI_VENUE_ID),
          reportDepositTransfer: async (id, params) =>
            service.reportDepositTransfer(KALSHI_VENUE_ID, id, params),
          cancelDeposit: async (id) =>
            service.cancelDeposit(KALSHI_VENUE_ID, id),
        },
        executor: {
          mode: 'wallet',
          send: jest.fn(async () => {
            throw transferError;
          }),
        },
        network: BASE_SEPOLIA_DEPOSIT_NETWORK,
        from: DEFAULT_DEPOSIT_SENDER,
        walletAddresses: [DEFAULT_DEPOSIT_SENDER],
        now: () => Date.parse(awaitingTransfer.createdAt) + 5_000,
        wait: jest.fn(async () => undefined),
        addressPoll: { intervalMs: 2_000, attempts: 3 },
        isUserRejection: (error) => (error as { code?: number })?.code === 4001,
        logError: jest.fn(),
      };

      const outcome = await payDeposit(
        deps,
        awaitingTransfer as PredictDepositOperation,
        awaitingTransfer.amount as PredictAmount,
      );

      if (label === 'user rejection') {
        expect(outcome).toStrictEqual({ kind: 'rejected' });
      } else {
        expect(outcome).toMatchObject({
          kind: 'failed',
          stage: 'transfer',
          error: expect.objectContaining({
            code: PredictErrorCode.DEPOSIT_FAILED,
          }),
        });
      }
      expect(callsTo(harness, CANCEL_PATH)).toHaveLength(1);
      expect(callsTo(harness, TRANSFER_PATH)).toHaveLength(0);
      expect(service.getDepositStatus(KALSHI_VENUE_ID)?.status).toBe(
        'cancelled',
      );
      expect(
        publishSpy.mock.calls.filter(
          ([event]) => event === 'PredictFundingService:depositResolved',
        ),
      ).toHaveLength(1);
    },
  );

  it.each([TransactionStatus.rejected, TransactionStatus.failed] as const)(
    'cancels the deposit on restart without reporting a transfer when the wallet transaction is %s',
    async (txStatus) => {
      let depositState: unknown = awaitingTransfer;
      const nowMs = Date.parse(awaitingTransfer.createdAt) + 5_000;
      const harness = createPredictNextIntegrationHarness(
        routePredictApi({
          [DEPOSITS_PATH]: () => ({
            body: {
              deposits: depositState === awaitingTransfer ? [depositState] : [],
            },
          }),
          [CANCEL_PATH]: () => {
            depositState = cancelled;
            return { body: cancelled };
          },
          [TRANSFER_PATH]: () => ({ body: transferReported }),
        }),
      );
      harnesses.push(harness);
      const messenger = getPredictFundingServiceMessenger(
        harness.messenger as unknown as Parameters<
          typeof getPredictFundingServiceMessenger
        >[0],
      );
      const publishSpy = jest.spyOn(messenger, 'publish');
      const service = new PredictFundingService({
        messenger,
        funding: harness.adapter.funding,
        venueId: harness.adapter.venueId,
        getTransactions: () => [
          makeDepositTransferTx(awaitingTransfer, {
            id: `tx-${txStatus}`,
            status: txStatus,
            time: nowMs,
            hash: undefined,
          }),
        ],
        now: () => nowMs,
      });
      services.push(service);

      await service.resumeDeposits();

      expect(callsTo(harness, CANCEL_PATH)).toHaveLength(1);
      expect(callsTo(harness, TRANSFER_PATH)).toHaveLength(0);
      expect(service.getDepositStatus(KALSHI_VENUE_ID)?.status).toBe(
        'cancelled',
      );
      expect(
        publishSpy.mock.calls.filter(
          ([event]) => event === 'PredictFundingService:depositResolved',
        ),
      ).toHaveLength(1);
    },
  );

  describe('MetaMask Pay transfer paid through a Relay route', () => {
    const SOURCE_LEG_ID = 'tx-relay-source';
    const SOURCE_LEG_HASH: PredictHex = `0x${'cd'.repeat(32)}`;

    const makePayParent = (overrides: Partial<TransactionMeta> = {}) =>
      makeDepositTransferTx(awaitingTransfer, {
        id: 'tx-pay-parent',
        type: TransactionType.predictKalshiDeposit,
        requiredTransactionIds: [SOURCE_LEG_ID],
        ...overrides,
      });

    const makeSourceLeg = (
      overrides: Partial<TransactionMeta> = {},
    ): TransactionMeta => ({
      id: SOURCE_LEG_ID,
      chainId: '0xa4b1',
      networkClientId: 'arbitrum-mainnet',
      status: TransactionStatus.submitted,
      time: Date.parse(awaitingTransfer.createdAt) + 2_000,
      type: TransactionType.relayDeposit,
      hash: SOURCE_LEG_HASH,
      txParams: {
        from: DEFAULT_DEPOSIT_SENDER,
        to: '0x2222222222222222222222222222222222222222',
        data: '0x',
        value: '0x0',
      },
      ...overrides,
    });

    // TransactionController's startup cleanup for a transfer MetaMask Pay
    // cannot resume (Relay has no resume): the transfer and every source
    // transaction that has not finished fail, and keep their hashes.
    const restartWallet = (
      transactions: readonly TransactionMeta[],
    ): TransactionMeta[] => {
      const incomplete = transactions.filter(
        (tx) =>
          tx.status === TransactionStatus.approved ||
          tx.status === TransactionStatus.signed,
      );
      const failedIds = new Set(
        incomplete.flatMap((tx) => [
          tx.id,
          ...(tx.requiredTransactionIds ?? []),
        ]),
      );
      return transactions.map((tx) =>
        failedIds.has(tx.id) &&
        tx.status !== TransactionStatus.confirmed &&
        tx.status !== TransactionStatus.rejected &&
        tx.status !== TransactionStatus.dropped
          ? { ...tx, status: TransactionStatus.failed }
          : tx,
      );
    };

    const startAppSession = (
      handler: PredictFetchResponder,
      getTransactions: () => TransactionMeta[],
      now: () => number,
    ) => {
      const harness = createPredictNextIntegrationHarness(handler);
      harnesses.push(harness);
      const messenger = getPredictFundingServiceMessenger(
        harness.messenger as unknown as Parameters<
          typeof getPredictFundingServiceMessenger
        >[0],
      );
      const publishSpy = jest.spyOn(messenger, 'publish');
      const service = new PredictFundingService({
        messenger,
        funding: harness.adapter.funding,
        venueId: harness.adapter.venueId,
        getTransactions,
        now,
      });
      services.push(service);
      return { harness, service, publishSpy };
    };

    const stopAppSession = (session: ReturnType<typeof startAppSession>) => {
      session.service.destroy();
      services.splice(services.indexOf(session.service), 1);
      session.harness.destroy();
      harnesses.splice(harnesses.indexOf(session.harness), 1);
    };

    /** The deposit screen's workflow: it finds the wallet's transfer for the
     * deposit before it sends one. */
    const makeWorkflowDeps = (
      service: PredictFundingService,
      getTransactions: () => TransactionMeta[],
      now: () => number,
    ): DepositWorkflowDeps => ({
      funding: {
        prepareDeposit: async (params) =>
          service.prepareDeposit(KALSHI_VENUE_ID, params, {
            kind: 'user-approved',
          }),
        getDeposit: async (id) => service.getDeposit(KALSHI_VENUE_ID, id),
        listOpenDeposits: async () => service.listOpenDeposits(KALSHI_VENUE_ID),
        reportDepositTransfer: async (id, params) =>
          service.reportDepositTransfer(KALSHI_VENUE_ID, id, params),
        cancelDeposit: async (id) => service.cancelDeposit(KALSHI_VENUE_ID, id),
      },
      executor: {
        mode: 'wallet',
        send: jest.fn(async () => {
          throw new Error('A second wallet transfer was sent');
        }),
      },
      network: BASE_SEPOLIA_DEPOSIT_NETWORK,
      from: DEFAULT_DEPOSIT_SENDER,
      walletAddresses: [DEFAULT_DEPOSIT_SENDER],
      now,
      wait: jest.fn(async () => undefined),
      addressPoll: { intervalMs: 2_000, attempts: 3 },
      isUserRejection: () => false,
      logError: jest.fn(),
      findExistingTransfer: ({ operationId, from, plan, createdAt }) => {
        const matched = findMatchingDepositTransaction({
          transactions: getTransactions(),
          from,
          plan,
          createdAt,
          operationId,
        });
        return matched?.kind === 'submitted' || matched?.kind === 'dispatched'
          ? matched
          : undefined;
      },
    });

    it('keeps the deposit open after a restart between the Relay source broadcast and the settlement hash, sends nothing more, and resolves once the payment lands', async () => {
      jest.useFakeTimers();
      let nowMs = Date.parse(awaitingTransfer.createdAt) + 5_000;
      const now = () => nowMs;
      let depositState: unknown = awaitingTransfer;
      const handler = routePredictApi({
        [DEPOSITS_PATH]: () => ({
          body: {
            deposits: depositState === awaitingTransfer ? [depositState] : [],
          },
        }),
        [DEPOSIT_PATH]: () => ({ body: depositState }),
        [TRANSFER_PATH]: () => ({ body: transferReported }),
        [CANCEL_PATH]: () => {
          depositState = cancelled;
          return { body: cancelled };
        },
      });

      // Session A: Relay broadcast the source transaction; the transfer still
      // waits for the settlement hash.
      let transactions: TransactionMeta[] = [
        makePayParent({ status: TransactionStatus.signed, hash: undefined }),
        makeSourceLeg(),
      ];
      const sessionA = startAppSession(handler, () => transactions, now);
      await sessionA.service.listOpenDeposits(KALSHI_VENUE_ID);
      stopAppSession(sessionA);

      // Session B: the wallet failed both at startup.
      transactions = restartWallet(transactions);
      expect(transactions.map((tx) => [tx.id, tx.status, tx.hash])).toEqual([
        ['tx-pay-parent', TransactionStatus.failed, undefined],
        [SOURCE_LEG_ID, TransactionStatus.failed, SOURCE_LEG_HASH],
      ]);
      const sessionB = startAppSession(handler, () => transactions, now);
      await sessionB.service.resumeDeposits();
      await sessionB.service.resumeDeposits();

      expect(callsTo(sessionB.harness, CANCEL_PATH)).toHaveLength(0);
      expect(callsTo(sessionB.harness, TRANSFER_PATH)).toHaveLength(0);
      expect(sessionB.service.getDepositStatus(KALSHI_VENUE_ID)?.status).toBe(
        'awaiting_transfer',
      );

      // Continue on the open deposit recovers the original payment.
      const deps = makeWorkflowDeps(sessionB.service, () => transactions, now);
      const outcome = await continueDeposit(
        deps,
        awaitingTransfer as PredictDepositOperation,
      );

      expect(outcome).toStrictEqual({
        kind: 'in_progress',
        deposit: expect.objectContaining({
          operationId: OPERATION_ID,
          status: 'awaiting_transfer',
        }),
      });
      expect(deps.executor?.send).not.toHaveBeenCalled();
      expect(callsTo(sessionB.harness, CANCEL_PATH)).toHaveLength(0);

      // Relay delivers; the Predict API sees the payment and credits it.
      depositState = credited;
      nowMs += 2_000;
      jest.advanceTimersByTime(2_000);
      await flushMicrotasks();

      expect(sessionB.service.getDepositStatus(KALSHI_VENUE_ID)).toBeNull();
      expect(
        sessionB.publishSpy.mock.calls.filter(
          ([event]) => event === 'PredictFundingService:depositResolved',
        ),
      ).toEqual([
        [
          'PredictFundingService:depositResolved',
          {
            venueId: KALSHI_VENUE_ID,
            deposit: expect.objectContaining({
              operationId: OPERATION_ID,
              status: 'completed',
            }),
          },
        ],
      ]);
      expect(callsTo(sessionB.harness, CANCEL_PATH)).toHaveLength(0);
      expect(callsTo(sessionB.harness, TRANSFER_PATH)).toHaveLength(0);
      expect(deps.executor?.send).not.toHaveBeenCalled();
    });

    it('credits the settlement hash once when its report is lost and retried after a restart', async () => {
      jest.useFakeTimers();
      let nowMs = Date.parse(awaitingTransfer.createdAt) + 5_000;
      const now = () => nowMs;
      let depositState: unknown = awaitingTransfer;
      let creditCount = 0;
      let dropTransferResponse = true;
      const baseRoutes = routePredictApi({
        [DEPOSITS_PATH]: () => ({
          body: {
            deposits:
              depositState === awaitingTransfer ||
              depositState === transferReported
                ? [depositState]
                : [],
          },
        }),
        [DEPOSIT_PATH]: () => ({ body: depositState }),
        [CANCEL_PATH]: () => {
          depositState = cancelled;
          return { body: cancelled };
        },
      });
      const handler: PredictFetchResponder = async (input, init) => {
        if (new URL(input).pathname === TRANSFER_PATH) {
          if (creditCount === 0) {
            creditCount = 1;
            depositState = transferReported;
          }
          if (dropTransferResponse) {
            dropTransferResponse = false;
            throw new TypeError('Network request failed');
          }
          return { body: depositState };
        }
        return baseRoutes(input, init);
      };

      // Relay settled before the restart: the transfer carries the
      // settlement hash, and its source transaction is confirmed.
      const transactions = restartWallet([
        makePayParent({ status: TransactionStatus.submitted, hash: TX_HASH }),
        makeSourceLeg({ status: TransactionStatus.confirmed }),
      ]);

      // Session A reports the settlement hash; the response is lost.
      const sessionA = startAppSession(handler, () => transactions, now);
      await sessionA.service.resumeDeposits();
      expect(creditCount).toBe(1);
      expect(callsTo(sessionA.harness, TRANSFER_PATH)).toHaveLength(1);
      stopAppSession(sessionA);

      // Session B retries the report for the same payment.
      const sessionB = startAppSession(handler, () => transactions, now);
      await sessionB.service.resumeDeposits();
      const deps = makeWorkflowDeps(sessionB.service, () => transactions, now);
      const outcome = await payDeposit(
        deps,
        awaitingTransfer as PredictDepositOperation,
        awaitingTransfer.amount as PredictAmount,
      );

      expect(outcome).toMatchObject({ kind: 'submitted', reported: true });
      const reports = [
        ...callsTo(sessionA.harness, TRANSFER_PATH),
        ...callsTo(sessionB.harness, TRANSFER_PATH),
      ].map(([, init]) => JSON.parse(init?.body as string));
      expect(reports).toEqual([
        { txHash: TX_HASH, chainId: awaitingTransfer.chainId },
        { txHash: TX_HASH, chainId: awaitingTransfer.chainId },
      ]);
      expect(creditCount).toBe(1);
      expect(deps.executor?.send).not.toHaveBeenCalled();

      depositState = credited;
      nowMs += 2_000;
      jest.advanceTimersByTime(2_000);
      await flushMicrotasks();

      expect(sessionB.service.getDepositStatus(KALSHI_VENUE_ID)).toBeNull();
      expect(
        sessionB.publishSpy.mock.calls.filter(
          ([event]) => event === 'PredictFundingService:depositResolved',
        ),
      ).toHaveLength(1);
      expect(callsTo(sessionB.harness, CANCEL_PATH)).toHaveLength(0);
    });
  });
});
