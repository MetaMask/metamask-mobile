import {
  buildPredictDeviceAuthIntegrationHarness,
  buildPredictNextIntegrationHarness as createPredictNextIntegrationHarness,
  buildPredictVenueIntegrationHarness,
  routePredictApi,
  type PredictFetchResult,
  type PredictNextIntegrationHarness,
  type PredictNextIntegrationHarnessOptions,
} from '../../../../../tests/integration/harnesses/predict-next';
import {
  canariesIn,
  expectNoPrivacyLeaks,
  formatPrivacyLeaks,
  installSecureKeychainStore,
  startPredictPrivacyRecorder,
  type PredictPrivacyRecorder,
} from '../../../../../tests/integration/harnesses/predict-next-privacy';
import {
  CANARY,
  PRIVACY_CANARIES,
  PRIVACY_SINKS,
} from '../../../../../tests/helpers/predict/privacyCanaries';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import { getPredictFundingServiceMessenger } from '../../../../core/Engine/messengers/predict-funding-service-messenger';
import { getPredictOrderServiceMessenger } from '../../../../core/Engine/messengers/predict-order-service-messenger';
import StorageWrapper from '../../../../store/storage-wrapper';
import Logger from '../../../../util/Logger';
import { analytics } from '../../../../util/analytics/analytics';
import { AnalyticsEventBuilder } from '../../../../util/analytics/AnalyticsEventBuilder';
import {
  endTrace,
  trace,
  TraceName,
  TraceOperation,
} from '../../../../util/trace';
import { KalshiOnboardingClient } from '../adapters/remote/KalshiOnboardingClient';
import { KALSHI_VENUE_ID } from '../adapters/remote/KalshiRemoteAdapter';
import { createP256DeviceKey } from '../auth/p256DeviceKey';
import { KALSHI_AUTHENTICATION_PROFILE } from '../auth/venueAuthProfiles';
import { VENUE_AUTHORIZATION_HEADER } from '../auth/venueSigningProfiles';
import awaitingTransfer from '../contracts/v1/fixtures/funding-contract/awaiting-transfer.json';
import signRequest from '../contracts/v1/fixtures/funding-contract/sign-request.json';
import transferReported from '../contracts/v1/fixtures/funding-contract/transfer-reported.json';
import { PredictFundingService } from '../services/PredictFundingService';
import { PredictOrderService } from '../services/PredictOrderService';
import { createDepositStatusJournal } from '../services/internal/depositStatusJournal';
import { createOrderDispatchJournal } from '../services/internal/orderDispatchJournal';
import type { PredictAmount } from '../types';

/**
 * PredictNext privacy check. Fake personal data and secrets are pushed
 * through funding, trading, venue choice, discovery, Portfolio and the
 * Predict-owned setup, and every sink the recorder watches (analytics, logs,
 * traces, crash reports, local storage) must stay free of them.
 *
 * Each flow first proves its fake values entered it, so a pass cannot come
 * from a value that was never emitted. KYC screens are the KYC team's and are
 * covered by KYC-143 and KYC-64.
 */

/** Personal data and secrets a careless backend or venue could echo back. */
const ECHOED_FIELDS = {
  fullName: CANARY.fullName,
  dateOfBirth: CANARY.dateOfBirth,
  address: CANARY.address,
  governmentId: CANARY.governmentId,
  email: CANARY.email,
  phone: CANARY.phone,
  maskedEmail: CANARY.maskedEmail,
  maskedPhone: CANARY.maskedPhone,
  oneTimeCode: CANARY.oneTimeCode,
  secondFactorCode: CANARY.secondFactorCode,
  tokenOwner: CANARY.tokenOwner,
  kalshiApiKeyId: CANARY.kalshiApiKeyId,
  kalshiPrivateKey: CANARY.kalshiPrivateKey,
  supportReference: CANARY.supportReference,
  rejectionReason: CANARY.kycRejectionReason,
};

const echoed = <Body extends object>(body: Body) => ({
  ...body,
  ...ECHOED_FIELDS,
});

/** A failure whose message and details carry the fake values. */
const echoedFailure = (status: number, code: string): PredictFetchResult => ({
  status,
  body: {
    code,
    message: `Request for ${CANARY.fullName} <${CANARY.email}>, ${CANARY.maskedPhone}, failed: ${CANARY.kycRejectionReason}. Code ${CANARY.oneTimeCode}. Reference ${CANARY.supportReference}.`,
    details: ECHOED_FIELDS,
  },
});

const ECHOED_IDS = canariesIn(ECHOED_FIELDS);

const pathOf = (url: unknown): string => new URL(String(url)).pathname;

describe('PredictNext privacy check', () => {
  let recorder: PredictPrivacyRecorder;
  const harnesses: PredictNextIntegrationHarness[] = [];
  const cleanups: (() => void)[] = [];

  const buildHarness = (
    responder: Parameters<typeof createPredictNextIntegrationHarness>[0],
    options?: PredictNextIntegrationHarnessOptions,
  ) => {
    const harness = createPredictNextIntegrationHarness(responder, {
      bearerToken: CANARY.loginToken,
      operationAuthorization: CANARY.transferApproval,
      ...options,
    });
    harnesses.push(harness);
    return harness;
  };

  const sentTo = (harness: PredictNextIntegrationHarness, path: string) =>
    harness.fetchMock.mock.calls.filter(([url]) => pathOf(url) === path);

  beforeEach(async () => {
    recorder = await startPredictPrivacyRecorder();
  });

  afterEach(() => {
    cleanups.splice(0).forEach((cleanup) => cleanup());
    harnesses.splice(0).forEach((harness) => harness.destroy());
    recorder.stop();
  });

  describe('the check itself', () => {
    it('fails on a deliberate leak into each sink and names the form', async () => {
      analytics.trackEvent(
        AnalyticsEventBuilder.createEventBuilder(
          MetaMetricsEvents.PREDICT_SEARCH_INTERACTED,
        )
          .addProperties({ contact: CANARY.maskedEmail })
          .build(),
      );
      Logger.log('PredictNext: sent a code', { phoneLastFour: '0147' });
      trace({
        name: TraceName.PredictNextGetFeed,
        op: TraceOperation.PredictDataFetch,
        id: 'privacy-self-test',
        data: { token: CANARY.accessToken },
      });
      endTrace({ name: TraceName.PredictNextGetFeed, id: 'privacy-self-test' });
      Logger.error(new Error(`Deposit failed for ${CANARY.email}`));
      await StorageWrapper.setItem(
        'predict-next:privacy-self-test',
        JSON.stringify({ dob: CANARY.dateOfBirth }),
      );
      await recorder.settle();

      const leaks = recorder.leaks();

      expect(leaks).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            sink: 'analytics',
            canary: 'masked-email',
            form: 'masked-email',
          }),
          expect.objectContaining({
            sink: 'logs',
            canary: 'phone',
            form: 'last-four-value',
          }),
          expect.objectContaining({
            sink: 'traces',
            canary: 'access-token',
            form: 'full',
          }),
          expect.objectContaining({
            sink: 'crash-reports',
            source: 'Sentry.captureException',
            canary: 'email',
            form: 'full',
          }),
          expect.objectContaining({
            sink: 'local-storage',
            canary: 'date-of-birth',
            form: 'iso',
          }),
        ]),
      );
      await expect(expectNoPrivacyLeaks(recorder)).rejects.toThrow(
        'analytics (analytics.trackEvent) received masked-email [masked-email]',
      );
    });

    it.each(
      PRIVACY_CANARIES.flatMap((canary) =>
        canary.sinks.map((sink) => [canary.id, sink] as const),
      ),
    )('detects %s in %s', async (id, sink) => {
      const { value } = PRIVACY_CANARIES.find(
        (canary) => canary.id === id,
      ) as (typeof PRIVACY_CANARIES)[number];
      recorder.recordPersistedState('self-test', { value });
      Logger.log('self-test', { value });
      trace({
        name: TraceName.PredictNextGetFeed,
        op: TraceOperation.PredictDataFetch,
        id: `self-test-${id}`,
        tags: { value },
      });
      analytics.trackView('self-test', { value });
      Logger.error(new Error(value));
      await recorder.settle();

      expect(
        recorder
          .leaks()
          .filter((leak) => leak.canary === id)
          .map((leak) => leak.sink),
      ).toContain(sink);
    });

    it('allows search text only as search_query on Predict Search events', async () => {
      analytics.trackEvent(
        AnalyticsEventBuilder.createEventBuilder(
          MetaMetricsEvents.PREDICT_SEARCH_INTERACTED,
        )
          .addProperties({ search_query: CANARY.searchText })
          .build(),
      );
      await recorder.settle();
      expect(recorder.leaks()).toEqual([]);

      analytics.trackEvent(
        AnalyticsEventBuilder.createEventBuilder(
          MetaMetricsEvents.PREDICT_SEARCH_INTERACTED,
        )
          .addProperties({ market_title: CANARY.searchText })
          .build(),
      );
      analytics.trackEvent(
        AnalyticsEventBuilder.createEventBuilder(
          MetaMetricsEvents.SETTINGS_UPDATED,
        )
          .addProperties({ search_query: CANARY.searchText })
          .build(),
      );

      expect(recorder.leaks()).toEqual([
        expect.objectContaining({
          canary: 'search-text',
          path: 'args[0].properties.market_title',
        }),
        expect.objectContaining({
          canary: 'search-text',
          path: 'args[0].properties.search_query',
        }),
      ]);
    });

    it('allows the profile ID in storage but never as an event property', async () => {
      await StorageWrapper.setItem('scope', CANARY.profileId);
      await recorder.settle();
      expect(recorder.leaks()).toEqual([]);

      analytics.trackEvent(
        AnalyticsEventBuilder.createEventBuilder(
          MetaMetricsEvents.SETTINGS_UPDATED,
        )
          .addProperties({ profile_id: CANARY.profileId })
          .build(),
      );

      expect(recorder.leaks()).toEqual([
        expect.objectContaining({ sink: 'analytics', canary: 'profile-id' }),
      ]);
    });

    it('reports leaks by sink, source, canary, form and path', () => {
      expect(
        formatPrivacyLeaks([
          {
            sink: 'logs',
            source: 'Logger.log',
            canary: 'phone',
            form: 'last-four-masked',
            path: 'args[1].hint',
            excerpt: '•••-0147',
          },
        ]),
      ).toBe(
        '1 fake value(s) reached a sink:\n- logs (Logger.log) received phone [last-four-masked] at args[1].hint: …•••-0147…',
      );
    });

    it('watches every sink the ticket names', () => {
      expect(PRIVACY_SINKS).toEqual([
        'analytics',
        'logs',
        'traces',
        'crash-reports',
        'local-storage',
      ]);
    });
  });

  describe('funding', () => {
    const PREVIEW_ID = 'b3c2a1d0-1111-4222-8333-444455556666';
    const WITHDRAW_PREVIEW_PATH = '/v1/venues/kalshi/withdrawals/preview';
    const WITHDRAW_COMMIT_PATH = `/v1/venues/kalshi/withdrawals/${PREVIEW_ID}/commit`;
    const WITHDRAW_OBSERVE_PATH = `/v1/venues/kalshi/withdrawals/${PREVIEW_ID}`;
    const DEPOSITS_PATH = '/v1/venues/kalshi/deposits';
    const OPERATION_ID = awaitingTransfer.operationId;
    const TRANSFER_PATH = `/v1/venues/kalshi/deposits/${OPERATION_ID}/transfer`;

    const destination = {
      address: CANARY.withdrawDestination,
      network: 'base',
      source: 'configured_demo',
    };

    const withdrawPreview = echoed({
      previewId: PREVIEW_ID,
      venueId: 'kalshi',
      currency: 'USD',
      mode: 'fixed',
      requestedAmount: '5.00',
      destination,
      expiresAt: '2099-03-01T12:00:30.000Z',
    });

    const withdrawReceipt = (status: string) =>
      echoed({
        operationId: '0f8a1c2b-3333-4444-8555-666677778888',
        previewId: PREVIEW_ID,
        venueId: 'kalshi',
        currency: 'USD',
        mode: 'fixed',
        status,
        needsManualReview: false,
        requestedAmount: '5.00',
        withdrawnAmount: status === 'settled' ? '5.00' : null,
        venueTransferId: status === 'settled' ? CANARY.transactionHash : null,
        destination,
        createdAt: '2026-03-01T12:00:10.000Z',
        resolvedAt: status === 'settled' ? '2026-03-01T12:01:10.000Z' : null,
      });

    const buildFundingService = (harness: PredictNextIntegrationHarness) => {
      const service = new PredictFundingService({
        messenger: getPredictFundingServiceMessenger(
          harness.messenger as unknown as Parameters<
            typeof getPredictFundingServiceMessenger
          >[0],
        ),
        funding: harness.adapter.funding,
        venueId: harness.adapter.venueId,
        journal: createDepositStatusJournal(StorageWrapper),
        getIdentityScope: async () => CANARY.profileId,
      });
      cleanups.push(() => service.destroy());
      return service;
    };

    it('withdraws to a destination without it or the transfer reaching a sink', async () => {
      let observations = 0;
      const harness = buildHarness(
        routePredictApi({
          [WITHDRAW_PREVIEW_PATH]: { body: withdrawPreview },
          [WITHDRAW_COMMIT_PATH]: { body: withdrawReceipt('processing') },
          [WITHDRAW_OBSERVE_PATH]: () => ({
            body: withdrawReceipt(
              ++observations < 2 ? 'processing' : 'settled',
            ),
          }),
        }),
      );
      const service = buildFundingService(harness);

      const preview = await service.requestWithdrawPreview(KALSHI_VENUE_ID, {
        amount: '5.00' as PredictAmount,
      });
      await service.commitWithdrawPreview(KALSHI_VENUE_ID, preview.previewId);
      await service.observeWithdraw(KALSHI_VENUE_ID, preview.previewId);
      const settled = await service.observeWithdraw(
        KALSHI_VENUE_ID,
        preview.previewId,
      );

      expect(canariesIn(settled)).toEqual(
        expect.arrayContaining(['withdraw-destination']),
      );
      expect(canariesIn(sentTo(harness, WITHDRAW_PREVIEW_PATH))).toContain(
        'login-token',
      );
      await expectNoPrivacyLeaks(recorder);
    });

    it('rejects a withdrawal whose failure echoes personal data without logging it', async () => {
      const harness = buildHarness(
        routePredictApi({
          [WITHDRAW_PREVIEW_PATH]: echoedFailure(422, 'withdraw_rejected'),
        }),
      );
      const service = buildFundingService(harness);

      await expect(
        service.requestWithdrawPreview(KALSHI_VENUE_ID, {
          amount: '5.00' as PredictAmount,
        }),
      ).rejects.toBeDefined();

      expect(sentTo(harness, WITHDRAW_PREVIEW_PATH)).toHaveLength(1);
      await expectNoPrivacyLeaks(recorder);
    });

    it('deposits from a signed address request without the address, approval or hash reaching a sink', async () => {
      const deposit = echoed({
        ...awaitingTransfer,
        depositAddress: CANARY.depositAddress,
        next: {
          ...awaitingTransfer.next,
          depositAddress: CANARY.depositAddress,
        },
      });
      const harness = buildHarness(async (url, init) => {
        const path = pathOf(url);
        const headers = (init?.headers ?? {}) as Record<string, string>;
        if (path === DEPOSITS_PATH && init?.method === 'POST') {
          return {
            body: headers[VENUE_AUTHORIZATION_HEADER]
              ? deposit
              : echoed(signRequest),
          };
        }
        if (path === TRANSFER_PATH) {
          return {
            body: echoed({
              ...transferReported,
              depositAddress: CANARY.depositAddress,
              txHash: CANARY.transactionHash,
            }),
          };
        }
        return { status: 404, body: { code: 'not_found' } };
      });
      const service = buildFundingService(harness);

      const prepared = await service.prepareDeposit(
        KALSHI_VENUE_ID,
        {
          amount: '25.50' as PredictAmount,
          clientOperationId: signRequest.next.clientOperationId,
        },
        { kind: 'user-approved' },
      );
      const reported = await service.reportDepositTransfer(
        KALSHI_VENUE_ID,
        prepared.operationId,
        { txHash: CANARY.transactionHash, chainId: 84532 },
      );

      expect(canariesIn(prepared)).toContain('deposit-address');
      expect(canariesIn(reported)).toContain('transaction-hash');
      expect(canariesIn(sentTo(harness, DEPOSITS_PATH))).toEqual(
        expect.arrayContaining(['transfer-approval', 'login-token']),
      );
      expect(canariesIn(sentTo(harness, TRANSFER_PATH))).toContain(
        'transaction-hash',
      );
      expect(recorder.entriesFor('local-storage').length).toBeGreaterThan(0);
      await expectNoPrivacyLeaks(recorder);
    });

    it('reports a failed deposit resume whose error echoes personal data without it reaching a crash report', async () => {
      const harness = buildHarness(
        routePredictApi({
          [DEPOSITS_PATH]: echoedFailure(500, 'internal_error'),
        }),
      );
      const service = buildFundingService(harness);

      await service.resumeDeposits();

      expect(sentTo(harness, DEPOSITS_PATH).length).toBeGreaterThan(0);
      await recorder.settle();
      expect(
        recorder
          .entriesFor('crash-reports')
          .filter((entry) => entry.source === 'Sentry.captureException'),
      ).not.toHaveLength(0);
      await expectNoPrivacyLeaks(recorder);
    });
  });

  describe('trading', () => {
    const PREVIEW_ID = 'b3c2a1d0-1111-4222-8333-444455556666';
    const previewBody = () =>
      echoed({
        previewId: PREVIEW_ID,
        venueId: 'kalshi',
        marketId: 'KXTEST-26-A',
        side: 'yes',
        requestedAmount: '20.00',
        orderAmount: '19.07',
        estimatedContracts: 41,
        averagePrice: '0.4651',
        limitPrice: '0.4651',
        fee: '0.82',
        feeBreakdown: [
          { source: 'venue', amount: '0.41' },
          { source: 'metamask', amount: '0.41' },
        ],
        totalDebit: '19.89',
        potentialPayout: '41.00',
        potentialProfit: '21.11',
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
      });
    const receiptBody = echoed({
      operationId: 'a1b2c3d4-3333-4444-8555-666677778888',
      previewId: PREVIEW_ID,
      venueId: 'kalshi',
      marketId: 'KXTEST-26-A',
      side: 'yes',
      action: 'buy',
      status: 'filled',
      requestedMaxSpend: '20.00',
      quotedContracts: 43,
      venueOrderId: CANARY.supportReference,
      filledContracts: '43.00',
      averageFillPrice: '0.4651',
      fee: '0.86',
      actualSpend: '20.86',
      payoutExposure: '43.00',
    });

    const tradeWith = async (commit: () => PredictFetchResult) => {
      const harness = buildHarness((url, init) => {
        const path = pathOf(url);
        if (path.endsWith('/orders/preview') && init?.method === 'POST') {
          return { body: previewBody() };
        }
        if (/\/orders\/[^/]+\/commit$/u.test(path)) {
          return commit();
        }
        if (path.endsWith('/orders')) {
          return { body: { operations: [] } };
        }
        return { status: 404, body: { code: 'not_found' } };
      });
      const service = new PredictOrderService({
        messenger: getPredictOrderServiceMessenger(
          harness.messenger as unknown as Parameters<
            typeof getPredictOrderServiceMessenger
          >[0],
        ),
        trading: harness.adapter.trading,
        venueId: harness.adapter.venueId,
        journal: createOrderDispatchJournal(StorageWrapper),
        observationDelayMs: 0,
        backgroundObservationDelaysMs: [60_000],
      });
      cleanups.push(() => service.suspendRecovery());
      await service.resumeRecovery(CANARY.profileId);
      const preview = await service.requestQuote(KALSHI_VENUE_ID, {
        marketId: 'KXTEST-26-A' as never,
        side: 'yes',
        action: 'buy',
        amount: '20.00' as never,
        idempotencyKey: PREVIEW_ID,
      });
      await service.reviewPreview(KALSHI_VENUE_ID, preview.previewId);
      const receipt = service.commitPreview(KALSHI_VENUE_ID, PREVIEW_ID, {
        kind: 'user-approved',
      });
      return { harness, preview, receipt };
    };

    const commitsSent = (harness: PredictNextIntegrationHarness) =>
      harness.fetchMock.mock.calls.filter(([url]) =>
        /\/orders\/[^/]+\/commit$/u.test(pathOf(url)),
      );

    it('places a device-approved order without the approval or venue echoes reaching a sink', async () => {
      const { harness, receipt } = await tradeWith(() => ({
        body: receiptBody,
      }));

      await expect(receipt).resolves.toMatchObject({ status: 'filled' });

      expect(canariesIn(commitsSent(harness))).toEqual(
        expect.arrayContaining(['transfer-approval', 'login-token']),
      );
      expect(recorder.entriesFor('local-storage').length).toBeGreaterThan(0);
      await expectNoPrivacyLeaks(recorder);
    });

    it('refuses an order whose failure echoes personal data without logging it', async () => {
      const { harness, receipt } = await tradeWith(() =>
        echoedFailure(422, 'order_rejected'),
      );

      await expect(receipt).rejects.toBeDefined();

      expect(commitsSent(harness)).toHaveLength(1);
      await expectNoPrivacyLeaks(recorder);
    });
  });

  describe('venue choice', () => {
    it('resolves and stores the Active Venue without geolocation echoes reaching a sink', async () => {
      const harness = buildPredictVenueIntegrationHarness({
        geolocationWaitMs: 50,
      });
      cleanups.push(() => harness.destroy());

      await harness.respondWithCountry('US', ECHOED_FIELDS);
      harness.venueController.setVenueSelectionPreference('kalshi');
      recorder.recordPersistedState(
        'PredictVenueController (persisted)',
        harness.persistedVenueState(),
      );

      expect(harness.venueController.state.sessionDefault).toEqual({
        venue: 'kalshi',
        source: 'geolocation',
      });
      expect(harness.geolocationController.state.location).toBe('US');
      await expectNoPrivacyLeaks(recorder);
    });
  });

  describe('discovery and search', () => {
    const SEARCH_PATH = '/v1/venues/kalshi/search';

    it('searches with free text without it reaching a sink', async () => {
      const harness = buildHarness(
        routePredictApi({
          [SEARCH_PATH]: { body: { venueId: 'kalshi', events: [] } },
        }),
      );

      const result = await harness.marketDataService.searchEvents(
        KALSHI_VENUE_ID,
        { q: CANARY.searchText, limit: 10 },
      );

      expect(result.events).toEqual([]);
      expect(canariesIn(sentTo(harness, SEARCH_PATH))).toContain('search-text');
      await expectNoPrivacyLeaks(recorder);
    });

    it('fails a search whose error echoes the text without tracing it', async () => {
      const harness = buildHarness(
        routePredictApi({
          [SEARCH_PATH]: {
            status: 400,
            body: {
              code: 'invalid_query',
              message: `No results for "${CANARY.searchText}" (${CANARY.email})`,
            },
          },
        }),
      );

      await expect(
        harness.marketDataService.searchEvents(KALSHI_VENUE_ID, {
          q: CANARY.searchText,
          limit: 10,
        }),
      ).rejects.toBeDefined();

      expect(recorder.entriesFor('traces').length).toBeGreaterThan(0);
      await expectNoPrivacyLeaks(recorder);
    });
  });

  describe('Portfolio', () => {
    const POSITIONS_PATH = '/v1/venues/kalshi/positions';
    const ACTIVITY_PATH = '/v1/venues/kalshi/activity';

    const context = echoed({
      eventId: 'KXNBAGAME-26MAY12-LALBOS',
      eventTitle: 'Lakers vs Celtics',
      marketQuestion: 'Will the Lakers win?',
      outcomeLabel: 'Lakers',
    });

    it('reads Positions and Activity without venue echoes reaching a sink', async () => {
      const harness = buildHarness(
        routePredictApi({
          [POSITIONS_PATH]: {
            body: echoed({
              venueId: 'kalshi',
              positions: [
                echoed({
                  venueId: 'kalshi',
                  marketId: 'KXNBAGAME-26MAY12-LALBOS-LAL',
                  side: 'yes',
                  status: 'open',
                  shares: '75.00',
                  averagePrice: '0.55',
                  costBasis: '41.25',
                  currentValue: '45.00',
                  unrealizedPnl: '3.75',
                  unrealizedPnlPercent: '9.09',
                  context,
                }),
              ],
            }),
          },
          [ACTIVITY_PATH]: {
            body: echoed({
              venueId: 'kalshi',
              activity: [
                echoed({
                  type: 'trade',
                  venueId: 'kalshi',
                  id: CANARY.supportReference,
                  marketId: 'KXNBAGAME-26MAY12-LALBOS-LAL',
                  side: 'yes',
                  action: 'buy',
                  shares: '10',
                  price: '0.61',
                  amount: '6.10',
                  fee: '0.17',
                  timestamp: '2026-10-22T18:04:11.532Z',
                  txHash: CANARY.transactionHash,
                  context,
                }),
              ],
            }),
          },
        }),
      );

      const positions = await harness.portfolioService.getPositions(
        KALSHI_VENUE_ID,
        { limit: 20 },
      );
      const activity = await harness.portfolioService.getActivity(
        KALSHI_VENUE_ID,
        { limit: 20 },
      );

      expect(positions.positions).toHaveLength(1);
      expect(canariesIn(activity)).toContain('support-reference');
      await expectNoPrivacyLeaks(recorder);
    });

    it('fails a Portfolio read whose error echoes personal data without logging it', async () => {
      const harness = buildHarness(
        routePredictApi({
          [POSITIONS_PATH]: echoedFailure(403, 'venue_account_restricted'),
        }),
      );

      await expect(
        harness.portfolioService.getPositions(KALSHI_VENUE_ID, { limit: 20 }),
      ).rejects.toBeDefined();

      expect(sentTo(harness, POSITIONS_PATH).length).toBeGreaterThan(0);
      await expectNoPrivacyLeaks(recorder);
    });
  });

  describe('Predict-owned setup', () => {
    const originalFetch = global.fetch;
    const originalIssuerUrl = process.env.MM_PREDICT_A2T_URL;

    const jsonResponse = (status: number, body: unknown): Response =>
      ({
        ok: status >= 200 && status < 300,
        status,
        json: async () => body,
        text: async () => JSON.stringify(body),
        headers: { get: () => null },
      }) as unknown as Response;

    beforeEach(() => {
      process.env.MM_PREDICT_A2T_URL = 'https://issuer.example';
      cleanups.push(() => {
        global.fetch = originalFetch;
        process.env.MM_PREDICT_A2T_URL = originalIssuerUrl;
      });
    });

    const pairDevice = async () => {
      installSecureKeychainStore(recorder);
      const issuer = jest.fn(async () =>
        jsonResponse(
          200,
          echoed({
            access_token: CANARY.accessToken,
            expires_in: 900,
            token_type: 'bearer',
          }),
        ),
      );
      global.fetch = issuer;
      const deviceAuth = buildPredictDeviceAuthIntegrationHarness({
        accessToken: CANARY.loginToken,
        canonicalProfileId: CANARY.profileId,
      });
      const deviceKey = await deviceAuth.messenger.call(
        'PredictDeviceAuthService:ensureDeviceKey',
      );
      const a2t = await deviceAuth.messenger.call(
        'PredictDeviceAuthService:getA2t',
      );
      return { deviceAuth, deviceKey, a2t, issuer };
    };

    const onboardingClient = (
      deviceAuth: Awaited<ReturnType<typeof pairDevice>>['deviceAuth'],
      onboarding: jest.Mock,
    ) =>
      new KalshiOnboardingClient({
        baseUrl: 'https://predict.example',
        clientVersion: 'test',
        clientPlatform: 'ios',
        fetch: onboarding,
        getBearerToken: async () => CANARY.loginToken,
        getA2t: async () =>
          deviceAuth.messenger.call('PredictDeviceAuthService:getA2t'),
        getDeviceKey: async () =>
          deviceAuth.messenger.call('PredictDeviceAuthService:ensureDeviceKey'),
        signDeviceProof: async (message) =>
          createP256DeviceKey(KALSHI_AUTHENTICATION_PROFILE.deviceKey).sign(
            message,
          ),
        invalidateA2t: () =>
          deviceAuth.messenger.call('PredictDeviceAuthService:clear'),
      });

    it('pairs the device and issues an access token without the token, key or owner reaching a sink', async () => {
      const { deviceKey, a2t, issuer } = await pairDevice();

      expect(a2t).toBe(CANARY.accessToken);
      expect(deviceKey).not.toBeNull();
      expect(canariesIn(issuer.mock.calls)).toContain('login-token');
      expect(recorder.canaries().map((canary) => canary.id)).toContain(
        'device-key',
      );
      await expectNoPrivacyLeaks(recorder);
    });

    it('reads Kalshi onboarding and activates a wallet without personal data, KYC reasons or credentials reaching a sink', async () => {
      const { deviceAuth } = await pairDevice();
      const onboarding = jest
        .fn()
        .mockResolvedValueOnce(
          jsonResponse(
            200,
            echoed({ state: 'kyc_review', intentStatus: 'pending_review' }),
          ),
        )
        .mockResolvedValueOnce(
          jsonResponse(
            200,
            echoed({
              intentStatus: 'wallet_registered',
              payoutMethodId: 'pm-1',
            }),
          ),
        );
      const client = onboardingClient(deviceAuth, onboarding);

      const status = await client.getStatus();
      const activated = await client.activate(
        CANARY.selectedWallet,
        'base',
        'a1b2c3d4-1111-4222-8333-444455556666',
      );

      expect(status.state).toBe('kyc_review');
      expect(activated.intentStatus).toBe('wallet_registered');
      expect(canariesIn(onboarding.mock.calls)).toEqual(
        expect.arrayContaining([
          'selected-wallet',
          'login-token',
          'access-token',
        ]),
      );
      await expectNoPrivacyLeaks(recorder);
    });

    it('rejects onboarding whose failure echoes personal data without logging it', async () => {
      const { deviceAuth } = await pairDevice();
      const onboarding = jest
        .fn()
        .mockResolvedValue(
          jsonResponse(
            echoedFailure(403, 'venue_authorization_invalid').status as number,
            echoedFailure(403, 'venue_authorization_invalid').body,
          ),
        );
      const client = onboardingClient(deviceAuth, onboarding);

      await expect(client.getStatus()).rejects.toMatchObject({ status: 403 });

      expect(onboarding).toHaveBeenCalledTimes(2);
      expect(recorder.entriesFor('logs').length).toBeGreaterThan(0);
      await expectNoPrivacyLeaks(recorder);
    });
  });

  it('pushes every personal, secret and KYC canary through the flows', () => {
    expect(ECHOED_IDS).toEqual(
      expect.arrayContaining(
        PRIVACY_CANARIES.filter((canary) =>
          ['personal', 'kyc'].includes(canary.kind),
        ).map((canary) => canary.id),
      ),
    );
  });
});
