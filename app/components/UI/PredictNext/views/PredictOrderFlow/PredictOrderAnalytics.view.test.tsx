import '../../../../../../tests/component-view/mocks';
import React, { useMemo } from 'react';
import { Text } from 'react-native';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Button } from '@metamask/design-system-react-native';
import {
  Messenger,
  MOCK_ANY_NAMESPACE,
  type MockAnyNamespace,
} from '@metamask/messenger';

import {
  composePredictNextOrderService,
  makePredictNextEvent,
  makePredictNextPosition,
  makePredictNextSellPreview,
  makePredictNextSellReceipt,
  mockPredictNextMessenger,
  resetPredictNextCatalog,
  routeControllerMessengerEventsTo,
} from '../../../../../../tests/component-view/fixtures/predictNext';
import { renderPredictToastShell } from '../../../../../../tests/component-view/renderers/predictNext';
import Engine from '../../../../../core/Engine';
import { analytics } from '../../../../../util/analytics/analytics';
import { KALSHI_VENUE_ID } from '../../adapters/remote/KalshiRemoteAdapter';
import { resetPredictSessionForTesting } from '../../analytics/predictSession';
import { PredictVisitProvider } from '../../analytics/PredictVisitContext';
import type { PredictVisitEntry } from '../../analytics/visitEntry';
import { PredictImplementationSwitch } from '../../implementation';
import { usePredictOrderAnalyticsRegistrations } from './analytics/usePredictOrderAnalyticsRegistrations';
import type { PredictOrderService } from '../../services/PredictOrderService';
import type {
  PredictDecimal,
  PredictEntityId,
  PredictEvent,
  PredictPosition,
} from '../../types';
import { resetOrderResultReporterForTesting } from './analytics/orderResultReporter';
import { PredictOrderFlowTestIds } from './internal/PredictOrderFlow.testIds';
import {
  PredictOrderFlowProvider,
  usePredictOrderFlow,
} from './PredictOrderFlowProvider';

/**
 * The Predict Order funnel, end to end: the sheet sends its statuses, and the
 * app-level reporter (mounted as App.tsx mounts it, outside the sheet) sends
 * the result once. Read from what analytics actually receives.
 */

const BUY_BUTTON = 'order-analytics-buy';
const SELL_BUTTON = 'order-analytics-sell';
const PREVIEW_ID = 'b3c2a1d0-1111-4222-8333-444455556666';
const OPERATION_ID = 'd4e5f6a7-1111-4222-8333-444455556666';

const fetchMock = jest.fn<Promise<Response>, [string, RequestInit?]>();
let rootMessenger: Messenger<MockAnyNamespace, never, never>;
let restoreControllerEvents: (() => void) | undefined;
let latestShell: ReturnType<typeof renderPredictToastShell> | undefined;

const makeBuyPreview = () => ({
  previewId: PREVIEW_ID,
  venueId: 'kalshi',
  marketId: 'KXTEST-26-A',
  side: 'yes',
  action: 'buy',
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
  expiresAt: new Date(Date.now() + 30_000).toISOString(),
});

const makeBuyReceipt = (overrides: Record<string, unknown> = {}) => ({
  operationId: OPERATION_ID,
  previewId: PREVIEW_ID,
  venueId: 'kalshi',
  marketId: 'KXTEST-26-A',
  side: 'yes',
  status: 'filled',
  requestedMaxSpend: '20.00',
  quotedContracts: 41,
  venueOrderId: 'venue-order-1',
  filledContracts: '41',
  actualSpend: '19.89',
  averageFillPrice: '0.4651',
  fee: '0.82',
  payoutExposure: '41.00',
  ...overrides,
});

const unresolved = {
  venueOrderId: null,
  filledContracts: null,
  actualSpend: null,
  averageFillPrice: null,
  fee: null,
  payoutExposure: null,
};

const jsonResponse = (body: unknown, status = 200) =>
  ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    clone() {
      return this;
    },
  }) as unknown as Response;

const COMMIT_URL = /\/orders\/[^/]+\/commit$/u;
const OBSERVE_URL = /\/orders\/[0-9a-f-]{36}$/u;

/** Quotes at once; each commit or read gets the next reply, the last one
 * repeating. */
const stubRoutes = (
  preview: unknown,
  ...replies: { status?: number; body: unknown }[]
) => {
  let calls = 0;
  fetchMock.mockImplementation(async (url, init) => {
    const isCommit =
      COMMIT_URL.test(String(url)) ||
      (OBSERVE_URL.test(String(url)) && init?.method === 'GET');
    if (isCommit) {
      const reply = replies[Math.min(calls, replies.length - 1)];
      calls += 1;
      return jsonResponse(reply.body, reply.status);
    }
    return jsonResponse(preview);
  });
};

const probeEvent: PredictEvent = (() => {
  const base = makePredictNextEvent(
    'event-1',
    'Buffalo Bills vs. Kansas City Chiefs',
  );
  const [market] = base.markets;
  const [yesOutcome, noOutcome] = market.outcomes;
  return {
    ...base,
    venueId: KALSHI_VENUE_ID,
    markets: [
      {
        ...market,
        id: 'KXTEST-26-A' as PredictEntityId,
        outcomes: [
          {
            ...yesOutcome,
            label: 'Buffalo Bills',
            askPrice: '0.53' as PredictDecimal,
            bidPrice: '0.53' as PredictDecimal,
          },
          noOutcome,
        ],
      },
    ],
  };
})();

const heldPosition: PredictPosition = makePredictNextPosition({
  venueId: KALSHI_VENUE_ID,
  marketId: 'KXTEST-26-A',
  side: 'yes',
  shares: '100.00',
});

const OrderProbe = () => {
  const { openBuyOrder, openCashOut } = usePredictOrderFlow();
  const [market] = probeEvent.markets;
  const [outcome] = market.outcomes;
  return (
    <>
      <Button
        testID={BUY_BUTTON}
        onPress={() =>
          openBuyOrder(probeEvent, market, outcome, 'home_games_card')
        }
      >
        <Text>Buy</Text>
      </Button>
      <Button
        testID={SELL_BUTTON}
        onPress={() =>
          openCashOut(heldPosition, probeEvent, 'event_position_card')
        }
      >
        <Text>Cash out</Text>
      </Button>
    </>
  );
};

const useRegistrations = () => {
  const orderAnalytics = usePredictOrderAnalyticsRegistrations();
  return useMemo(() => [...orderAnalytics], [orderAnalytics]);
};

/** A visit whose identity changes on demand, the way the PredictNext
 * stack re-provides it when its entry or focused-route reader changes. */
let bumpVisit: () => void = () => undefined;
const ChangingVisit = ({ children }: { children: React.ReactNode }) => {
  const [generation, setGeneration] = React.useState(0);
  bumpVisit = () => setGeneration((value) => value + 1);
  const entry = React.useMemo<PredictVisitEntry>(
    () => ({ entryPoint: 'home_section', attributionSource: 'organic' }),
    // A new object per generation: a new visit identity, same values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [generation],
  );
  const getFocusedRouteName = React.useCallback(
    () => undefined,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [generation],
  );
  return (
    <PredictVisitProvider
      entry={entry}
      getFocusedRouteName={getFocusedRouteName}
    >
      {children}
    </PredictVisitProvider>
  );
};

const renderApp = ({ withVisit = false }: { withVisit?: boolean } = {}) => {
  const flow = (
    <PredictOrderFlowProvider>
      <OrderProbe />
    </PredictOrderFlowProvider>
  );
  latestShell = renderPredictToastShell({
    useRegistrations,
    screen: (
      <PredictImplementationSwitch
        legacy={null}
        next={withVisit ? <ChangingVisit>{flow}</ChangingVisit> : flow}
        resolving={null}
      />
    ),
    venue: 'kalshi',
    name: 'PredictOrderAnalyticsProbe',
  });
  return latestShell;
};

interface SentEvent {
  name: string;
  properties: Record<string, unknown>;
}

const sentEvents = (name: string): Record<string, unknown>[] =>
  jest
    .mocked(analytics.trackEvent)
    .mock.calls.map(([event]) => event as unknown as SentEvent)
    .filter((event) => event.name === name)
    .map((event) => event.properties);

const orderEvents = () => sentEvents('Predict Order');
const considered = () => sentEvents('Predict Trade Considered');
const completed = () => sentEvents('Predict Trade Completed');
const tradeContext = {
  trade_type: 'Predict',
  implementation_type: 'native',
  venue: 'kalshi',
  predict_implementation: 'next',
  account_readiness: expect.any(String),
  entry_point: 'home_section',
};
const statuses = () => orderEvents().map((event) => event.status);
const withStatus = (status: string) =>
  orderEvents().filter((event) => event.status === status);

const pressKeys = (keys: string) => {
  fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.AMOUNT_INPUT));
  for (const key of keys.split('')) {
    fireEvent.press(
      screen.getByTestId(PredictOrderFlowTestIds.KEYPAD_KEY(key)),
    );
  }
};

/** Opens a sheet, enters the amount and waits for a signable quote. */
const quote = async (button: string, keys: string) => {
  fireEvent.press(await screen.findByTestId(button));
  await screen.findByTestId(PredictOrderFlowTestIds.SHEET);
  pressKeys(keys);
  await waitFor(() =>
    expect(screen.getByTestId(PredictOrderFlowTestIds.REVIEW)).toBeEnabled(),
  );
};

describe('Predict Order analytics', () => {
  let orderService: PredictOrderService;

  beforeEach(() => {
    fetchMock.mockReset();
    resetPredictNextCatalog();
    resetOrderResultReporterForTesting();
    resetPredictSessionForTesting();
    mockPredictNextMessenger(async (action: string) =>
      action === 'PredictPortfolioService:getBalance'
        ? { venueId: 'kalshi', currency: 'USD', available: '123.12' }
        : undefined,
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    jest.spyOn(analytics, 'trackEvent').mockImplementation(() => undefined);
    rootMessenger = new Messenger({ namespace: MOCK_ANY_NAMESPACE });
    restoreControllerEvents = routeControllerMessengerEventsTo(rootMessenger);
    orderService = composePredictNextOrderService(rootMessenger);
    (Engine.context as Record<string, unknown>).PredictOrderService =
      orderService;
  });

  afterEach(() => {
    orderService.destroy();
    restoreControllerEvents?.();
    restoreControllerEvents = undefined;
    latestShell?.restoreEngineState();
    latestShell = undefined;
    jest.restoreAllMocks();
  });

  it('sends one buy funnel, joined by order_attempt_id, from sheet open to filled', async () => {
    stubRoutes(makeBuyPreview(), {
      body: makeBuyReceipt({ actualDebit: '20.30', chargedFee: '0.41' }),
    });
    renderApp({ withVisit: true });

    await quote(BUY_BUTTON, '20');
    fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.REVIEW));
    await screen.findByTestId(PredictOrderFlowTestIds.RECEIPT_FILLED);
    await waitFor(() => expect(statuses()).toContain('filled'));

    expect(statuses()).toEqual([
      'sheet_opened',
      'preview_requested',
      'preview_viewed',
      'submitted',
      'filled',
    ]);
    expect(considered()).toEqual([
      expect.objectContaining({
        ...tradeContext,
        order_action: 'buy',
        order_attempt_id: withStatus('sheet_opened')[0].order_attempt_id,
      }),
    ]);
    expect(completed()).toEqual([
      expect.objectContaining({
        ...tradeContext,
        order_action: 'buy',
        operation_id: OPERATION_ID,
        preview_id: PREVIEW_ID,
        usd_trade_value: 19.89,
        total_fee_usd: 0.41,
      }),
    ]);
    const attempts = new Set(orderEvents().map((e) => e.order_attempt_id));
    expect(attempts.size).toBe(1);
    expect(orderEvents()).toEqual(
      orderEvents().map(() =>
        expect.objectContaining({
          venue: 'kalshi',
          predict_implementation: 'next',
          order_action: 'buy',
          time_in_force: 'immediate_or_cancel',
          payment_method: 'predict_balance',
          predict_component: 'home_games_card',
          has_viewed_event_screen: false,
          event_id: 'event-1',
          market_id: 'KXTEST-26-A',
          outcome_side: 'yes',
        }),
      ),
    );
    const [viewed] = withStatus('preview_viewed');
    expect(viewed).toMatchObject({
      preview_id: PREVIEW_ID,
      share_count: 41,
      share_price: 0.4651,
      amount_usd: 20,
      total_debit_usd: 19.89,
      quoted_total_fee_usd: 0.82,
      quoted_metamask_fee_usd: 0.41,
      quoted_venue_fee_usd: 0.41,
      amount_entry_method: 'keypad',
    });
    expect(typeof viewed.client_order_id).toBe('string');
    expect(withStatus('submitted')[0]).toMatchObject({
      client_order_id: viewed.client_order_id,
      has_opened_price_details: false,
      share_count: 41,
    });
    expect(withStatus('filled')[0]).toMatchObject({
      operation_id: OPERATION_ID,
      client_order_id: viewed.client_order_id,
      filled_share_count: 41,
      average_fill_price: 0.4651,
      filled_amount_usd: 19.89,
      total_fee_usd: 0.41,
      is_observed_in_sheet: true,
    });
    expect(withStatus('filled')[0]).not.toHaveProperty(
      'quoted_metamask_fee_usd',
    );
  }, 30000);

  it('sends a dollar quick chip as preset_usd_25 on the amount it set', async () => {
    // The preview must echo the chip's $25, or the sheet reads it as invalid.
    stubRoutes({ ...makeBuyPreview(), requestedAmount: '25.00' });
    renderApp();

    fireEvent.press(await screen.findByTestId(BUY_BUTTON));
    await screen.findByTestId(PredictOrderFlowTestIds.SHEET);
    fireEvent.press(
      screen.getByTestId(PredictOrderFlowTestIds.QUICK_AMOUNT('25')),
    );
    await waitFor(() =>
      expect(screen.getByTestId(PredictOrderFlowTestIds.REVIEW)).toBeEnabled(),
    );

    await waitFor(() => expect(withStatus('preview_viewed')).toHaveLength(1));
    expect(withStatus('preview_viewed')[0]).toMatchObject({
      amount_entry_method: 'preset_usd_25',
    });
  });

  it('sends a Cash Out as order_action sell, with proceeds and the fraction sold', async () => {
    stubRoutes(makePredictNextSellPreview({ requestedContracts: 75 }), {
      body: makePredictNextSellReceipt(),
    });
    renderApp({ withVisit: true });

    await quote(SELL_BUTTON, '75');
    fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.REVIEW));
    await screen.findByTestId(PredictOrderFlowTestIds.RECEIPT_FILLED);
    await waitFor(() => expect(statuses()).toContain('filled'));

    expect(statuses()).toEqual([
      'sheet_opened',
      'preview_requested',
      'preview_viewed',
      'submitted',
      'filled',
    ]);
    expect(withStatus('preview_viewed')[0]).toMatchObject({
      order_action: 'sell',
      predict_component: 'event_position_card',
      held_share_count: 100,
      share_count: 70,
      share_price: 0.48,
      amount_usd: 33.26,
      cash_out_fraction: 0.75,
    });
    expect(withStatus('filled')[0]).toMatchObject({
      order_action: 'sell',
      filled_share_count: 70,
      filled_amount_usd: 33.26,
    });
    expect(withStatus('filled')[0]).not.toHaveProperty('total_fee_usd');
    expect(considered()).toEqual([
      expect.objectContaining({
        ...tradeContext,
        order_action: 'sell',
        order_attempt_id: withStatus('sheet_opened')[0].order_attempt_id,
      }),
    ]);
    expect(completed()).toEqual([
      expect.objectContaining({
        ...tradeContext,
        order_action: 'sell',
        operation_id: OPERATION_ID,
        preview_id: PREVIEW_ID,
        usd_trade_value: 33.6,
      }),
    ]);
    expect(completed()[0]).not.toHaveProperty('total_fee_usd');
    for (const event of orderEvents()) {
      expect(Number(event.amount_usd ?? 0)).toBeGreaterThanOrEqual(0);
    }
  }, 30000);

  it('sends submit_result_unknown when the reply is lost, then the final status once known', async () => {
    stubRoutes(
      makeBuyPreview(),
      { status: 500, body: {} },
      { status: 500, body: {} },
      {
        body: makeBuyReceipt({
          status: 'rejected',
          rejectionCode: 'insufficient_balance',
          ...unresolved,
        }),
      },
    );
    renderApp();

    await quote(BUY_BUTTON, '20');
    fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.REVIEW));
    await screen.findByTestId(PredictOrderFlowTestIds.RECEIPT_RECONCILING);
    await waitFor(() => expect(statuses()).toContain('submit_result_unknown'));
    const [unknown] = withStatus('submit_result_unknown');
    expect(unknown).not.toHaveProperty('failure_reason');
    expect(unknown).not.toHaveProperty('operation_id');

    fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.KEEP_CHECKING));
    await waitFor(() => expect(statuses()).toContain('rejected'));

    expect(statuses().filter((status) => status === 'rejected')).toHaveLength(
      1,
    );
    expect(withStatus('rejected')[0]).toHaveProperty(
      'failure_reason',
      'insufficient_balance',
    );
    expect(sentEvents('Predict Order Sheet Interacted')).toEqual([
      expect.objectContaining({
        interaction_type: 'keep_checking_clicked',
        predict_component: 'order_sheet',
        order_action: 'buy',
        order_attempt_id: unknown.order_attempt_id,
      }),
    ]);
  }, 30000);

  it('sends reconciliation_required as returned, never a fill', async () => {
    stubRoutes(makeBuyPreview(), {
      body: makeBuyReceipt({
        status: 'reconciliation_required',
        ...unresolved,
      }),
    });
    renderApp();

    await quote(BUY_BUTTON, '20');
    fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.REVIEW));
    await screen.findByTestId(PredictOrderFlowTestIds.RECEIPT_RECONCILING);

    await waitFor(() =>
      expect(statuses()).toContain('reconciliation_required'),
    );
    expect(statuses()).not.toContain('filled');
    expect(withStatus('reconciliation_required')[0]).toMatchObject({
      operation_id: OPERATION_ID,
    });
  }, 30000);

  it('names the failed attempt when the sheet reopens for the same Market and side', async () => {
    stubRoutes(makeBuyPreview(), {
      body: makeBuyReceipt({ status: 'not_filled', ...unresolved }),
    });
    renderApp();

    await quote(BUY_BUTTON, '20');
    fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.REVIEW));
    await screen.findByTestId(PredictOrderFlowTestIds.RECEIPT_NOT_FILLED);
    await waitFor(() => expect(statuses()).toContain('not_filled'));
    const failedAttempt = withStatus('not_filled')[0].order_attempt_id;
    fireEvent.press(screen.getByLabelText('Close'));
    fireEvent.press(await screen.findByTestId(BUY_BUTTON));

    await waitFor(() => expect(withStatus('sheet_opened')).toHaveLength(2));
    const reopened = withStatus('sheet_opened')[1];
    expect(reopened.order_attempt_id).not.toBe(failedAttempt);
    expect(reopened.retry_of_order_attempt_id).toBe(failedAttempt);
    expect(completed()).toHaveLength(0);
    expect(withStatus('sheet_dismissed')[0]).toMatchObject({
      dismissal_method: 'back_button',
      had_preview: true,
      had_entered_amount: true,
      had_venue_change: false,
    });
  }, 30000);

  it('sends preview_refreshed on a Requote in the same sheet, keeping the attempt', async () => {
    stubRoutes(makeBuyPreview(), {
      body: makeBuyReceipt({ status: 'not_filled', ...unresolved }),
    });
    renderApp();

    await quote(BUY_BUTTON, '20');
    fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.REVIEW));
    fireEvent.press(await screen.findByTestId(PredictOrderFlowTestIds.REQUOTE));

    await waitFor(() => expect(statuses()).toContain('preview_refreshed'));
    expect(withStatus('preview_refreshed')[0]).toMatchObject({
      refresh_trigger: 'requote_after_receipt',
      order_attempt_id: withStatus('sheet_opened')[0].order_attempt_id,
    });
    expect(withStatus('sheet_opened')).toHaveLength(1);
    expect(considered()).toHaveLength(1);
    expect(completed()).toHaveLength(0);
  }, 30000);

  it('sends sheet_dismissed with how it closed and what the user had done', async () => {
    renderApp();
    fireEvent.press(await screen.findByTestId(BUY_BUTTON));
    await screen.findByTestId(PredictOrderFlowTestIds.SHEET);

    fireEvent.press(screen.getByLabelText('Close'));

    await waitFor(() => expect(statuses()).toContain('sheet_dismissed'));
    expect(withStatus('sheet_dismissed')).toEqual([
      expect.objectContaining({
        dismissal_method: 'back_button',
        had_preview: false,
        had_entered_amount: false,
        had_venue_change: false,
        time_on_screen_ms: expect.any(Number),
      }),
    ]);
  });

  it('keeps the quote in flight when the visit context changes identity', async () => {
    let releaseQuote: () => void = () => undefined;
    fetchMock.mockImplementation(
      async (_url, init) =>
        new Promise<Response>((resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })),
          );
          releaseQuote = () => resolve(jsonResponse(makeBuyPreview()));
        }),
    );
    renderApp({ withVisit: true });
    fireEvent.press(await screen.findByTestId(BUY_BUTTON));
    await screen.findByTestId(PredictOrderFlowTestIds.SHEET);
    pressKeys('20');
    await waitFor(() => expect(statuses()).toContain('preview_requested'));

    act(() => bumpVisit());
    await act(async () => {
      releaseQuote();
    });

    await waitFor(() => expect(statuses()).toContain('preview_viewed'));
    expect(withStatus('preview_requested')).toHaveLength(1);
    expect(withStatus('preview_viewed')[0]).toMatchObject({
      entry_point: 'home_section',
    });
  });

  it('reports no preview_failed when the sheet closes while a quote is in flight', async () => {
    let releaseQuote: () => void = () => undefined;
    fetchMock.mockImplementation(
      async (_url, init) =>
        new Promise<Response>((resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })),
          );
          releaseQuote = () => resolve(jsonResponse(makeBuyPreview()));
        }),
    );
    renderApp();
    fireEvent.press(await screen.findByTestId(BUY_BUTTON));
    await screen.findByTestId(PredictOrderFlowTestIds.SHEET);
    pressKeys('20');
    await waitFor(() => expect(statuses()).toContain('preview_requested'));

    fireEvent.press(screen.getByLabelText('Close'));
    await waitFor(() => expect(statuses()).toContain('sheet_dismissed'));
    releaseQuote();
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));

    expect(statuses()).not.toContain('preview_failed');
    expect(statuses()).not.toContain('preview_viewed');
  });

  it('sends preview_failed with its reason and stage', async () => {
    fetchMock.mockImplementation(async () =>
      jsonResponse(
        {
          code: 'insufficient_balance',
          message: 'Estimated total debit exceeds the available balance.',
        },
        422,
      ),
    );
    renderApp();
    fireEvent.press(await screen.findByTestId(BUY_BUTTON));
    await screen.findByTestId(PredictOrderFlowTestIds.SHEET);

    pressKeys('20');

    await waitFor(() => expect(statuses()).toContain('preview_failed'));
    expect(withStatus('preview_failed')[0]).toMatchObject({
      failure_reason: 'insufficient_balance',
      failure_stage: 'preview',
      is_retryable: expect.any(Boolean),
    });
    expect(withStatus('preview_failed')[0]).not.toHaveProperty('share_count');
  });

  it('marks has_viewed_event_screen only for an Event opened earlier in the visit', async () => {
    const { markPredictEventViewed } = jest.requireActual<
      typeof import('../../analytics/predictSession')
    >('../../analytics/predictSession');
    markPredictEventViewed('kalshi', 'event-1');
    renderApp();

    fireEvent.press(await screen.findByTestId(BUY_BUTTON));

    await waitFor(() => expect(statuses()).toContain('sheet_opened'));
    expect(withStatus('sheet_opened')[0]).toMatchObject({
      has_viewed_event_screen: true,
    });
  });

  it('counts a partial fill once when the receipt arrives after the sheet closes', async () => {
    let releaseCommit: () => void = () => undefined;
    fetchMock.mockImplementation(async (url) => {
      if (COMMIT_URL.test(String(url))) {
        return new Promise<Response>((resolve) => {
          releaseCommit = () =>
            resolve(
              jsonResponse(
                makeBuyReceipt({
                  status: 'partially_filled',
                  filledContracts: '20',
                  actualSpend: '9.30',
                  payoutExposure: '20.00',
                }),
              ),
            );
        });
      }
      return jsonResponse(makeBuyPreview());
    });
    renderApp({ withVisit: true });

    await quote(BUY_BUTTON, '20');
    fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.REVIEW));
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(([url]) => COMMIT_URL.test(String(url))),
      ).toBe(true),
    );
    expect(completed()).toHaveLength(0);
    fireEvent.press(screen.getByLabelText('Close'));
    await waitFor(() => expect(statuses()).toContain('sheet_dismissed'));
    await act(async () => releaseCommit());

    await waitFor(() => expect(withStatus('partially_filled')).toHaveLength(1));
    expect(withStatus('partially_filled')[0].is_observed_in_sheet).toBe(false);
    expect(completed()).toEqual([
      expect.objectContaining({
        ...tradeContext,
        operation_id: OPERATION_ID,
        preview_id: PREVIEW_ID,
        usd_trade_value: 9.3,
      }),
    ]);
    expect(completed()[0]).not.toHaveProperty('total_fee_usd');
    expect(withStatus('partially_filled')[0]).not.toHaveProperty(
      'total_fee_usd',
    );
  }, 30000);

  it('reports a result only once even after a re-render', async () => {
    stubRoutes(makeBuyPreview(), { body: makeBuyReceipt() });
    renderApp();
    await quote(BUY_BUTTON, '20');
    fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.REVIEW));
    await screen.findByTestId(PredictOrderFlowTestIds.RECEIPT_FILLED);
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));

    expect(withStatus('filled')).toHaveLength(1);
    expect(completed()).toHaveLength(1);
  }, 30000);
});
