import '../../../../../tests/component-view/mocks';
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
  mockPredictNextMessenger,
  resetPredictNextCatalog,
  routeControllerMessengerEventsTo,
} from '../../../../../tests/component-view/fixtures/predictNext';
import { renderPredictToastShell } from '../../../../../tests/component-view/renderers/predictNext';
import Engine from '../../../../core/Engine';
import { usePredictToastRegistrations } from '../../Predict/hooks/usePredictToastRegistrations';
import { KALSHI_VENUE_ID } from '../adapters/remote/KalshiRemoteAdapter';
import { PredictImplementationSwitch } from '../implementation';
import type { PredictConfiguredVenue } from '../implementation/types';
import type { PredictOrderService } from '../services/PredictOrderService';
import type { PredictDecimal, PredictEntityId, PredictEvent } from '../types';
import {
  PredictOrderFlowProvider,
  usePredictOrderFlow,
} from '../views/PredictOrderFlow';
import { PredictOrderFlowTestIds } from '../views/PredictOrderFlow/internal/PredictOrderFlow.testIds';
import { analytics } from '../../../../util/analytics/analytics';
import { usePredictOrderToastRegistrations } from '.';
import { usePredictOrderAnalyticsRegistrations } from '../views/PredictOrderFlow/analytics/usePredictOrderAnalyticsRegistrations';
import { resetOrderResultReporterForTesting } from '../views/PredictOrderFlow/analytics/orderResultReporter';

/**
 * Notification continuity across Active Venue changes. The toast bridge and
 * both Predict registrations are mounted the way App.tsx mounts them: outside
 * the Predict navigator, whatever the Active Venue. The Order sheet is
 * mounted under the real implementation switch, so a Venue change unmounts it
 * the way it does in production.
 */

const PROBE_BUTTON = 'order-notification-probe-open';
const LEGACY_HOME = 'order-notification-legacy-home';
const PREVIEW_ID = 'b3c2a1d0-1111-4222-8333-444455556666';

const fetchMock = jest.fn<Promise<Response>, [string, RequestInit?]>();

/** One root for the Order service and the toast bridge, standing in for
 * Engine.controllerMessenger. */
let rootMessenger: Messenger<MockAnyNamespace, never, never>;
let restoreControllerEvents: (() => void) | undefined;
let latestShell: ReturnType<typeof renderPredictToastShell> | undefined;

/** A $20 buy the device can actually sign: 41 contracts at 0.4651 plus the
 * 2¢/contract fee ceiling is $19.89, inside the approved $20. */
const makePreview = () => ({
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
  expiresAt: new Date(Date.now() + 30_000).toISOString(),
});

const filledReceipt = {
  operationId: 'd4e5f6a7-1111-4222-8333-444455556666',
  previewId: PREVIEW_ID,
  venueId: 'kalshi',
  marketId: 'KXTEST-26-A',
  side: 'yes',
  status: 'filled',
  requestedMaxSpend: '20.00',
  quotedContracts: 43,
  venueOrderId: 'venue-order-1',
  filledContracts: '43',
  actualSpend: '20.86',
  averageFillPrice: '0.4651',
  fee: '0.86',
  payoutExposure: '43.00',
};

const jsonResponse = (body: unknown) =>
  ({ ok: true, status: 200, json: async () => body }) as Response;

/** Serves quotes at once and holds every Commit until the test answers it. */
const stubOrderRoutes = () => {
  const commits: ((body: unknown) => void)[] = [];
  fetchMock.mockImplementation(async (url) => {
    if (/\/orders\/[^/]+\/commit$/u.test(String(url))) {
      return new Promise<Response>((resolve) => {
        commits.push((body) => resolve(jsonResponse(body)));
      });
    }
    return jsonResponse(makePreview());
  });
  return {
    answerCommit: (body: unknown) => commits.shift()?.(body),
    commitCount: () =>
      fetchMock.mock.calls.filter(([url]) =>
        /\/orders\/[^/]+\/commit$/u.test(String(url)),
      ).length,
  };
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
          },
          noOutcome,
        ],
      },
    ],
  };
})();

const OrderProbe = () => {
  const { openBuyOrder } = usePredictOrderFlow();
  const [market] = probeEvent.markets;
  const [outcome] = market.outcomes;
  return (
    <Button
      testID={PROBE_BUTTON}
      onPress={() =>
        openBuyOrder(probeEvent, market, outcome, 'event_market_card')
      }
    >
      <Text>Open order flow</Text>
    </Button>
  );
};

const useRegistrations = () => {
  const legacy = usePredictToastRegistrations();
  const next = usePredictOrderToastRegistrations();
  const orderAnalytics = usePredictOrderAnalyticsRegistrations();
  return useMemo(
    () => [...legacy, ...next, ...orderAnalytics],
    [legacy, next, orderAnalytics],
  );
};

const renderApp = (venue: PredictConfiguredVenue) => {
  latestShell = renderPredictToastShell({
    useRegistrations,
    screen: (
      <PredictImplementationSwitch
        legacy={<Text testID={LEGACY_HOME}>Polymarket</Text>}
        next={
          <PredictOrderFlowProvider>
            <OrderProbe />
          </PredictOrderFlowProvider>
        }
        resolving={null}
      />
    ),
    venue,
    name: 'PredictOrderNotificationsProbe',
  });
  return latestShell;
};

/** Opens the sheet, quotes $20 and submits the buy: the Commit is on the wire. */
const submitOrder = async () => {
  fireEvent.press(await screen.findByTestId(PROBE_BUTTON));
  await screen.findByTestId(PredictOrderFlowTestIds.SHEET);
  fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.AMOUNT_INPUT));
  for (const key of ['2', '0']) {
    fireEvent.press(
      screen.getByTestId(PredictOrderFlowTestIds.KEYPAD_KEY(key)),
    );
  }
  await waitFor(() =>
    expect(screen.getByTestId(PredictOrderFlowTestIds.REVIEW)).toBeEnabled(),
  );
  fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.REVIEW));
  await screen.findByTestId(PredictOrderFlowTestIds.SUBMITTING);
};

describe('Predict order notifications across Active Venue changes', () => {
  let orderService: PredictOrderService;

  beforeEach(() => {
    fetchMock.mockReset();
    resetPredictNextCatalog();
    resetOrderResultReporterForTesting();
    mockPredictNextMessenger(() => Promise.resolve(undefined));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    rootMessenger = new Messenger({ namespace: MOCK_ANY_NAMESPACE });
    // The bridge subscribes on Engine.controllerMessenger; route it to the
    // root the services publish on.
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

  it('fires the Kalshi completion notification exactly once after a switch to Polymarket mid-commit', async () => {
    const routes = stubOrderRoutes();
    const view = renderApp('kalshi');
    await submitOrder();

    view.selectVenue('polymarket');
    // The Kalshi branch, and the sheet with it, is gone.
    expect(await screen.findByTestId(LEGACY_HOME)).toBeOnTheScreen();
    expect(
      screen.queryByTestId(PredictOrderFlowTestIds.SHEET),
    ).not.toBeOnTheScreen();

    await act(async () => {
      routes.answerCommit(filledReceipt);
    });

    await waitFor(() => expect(view.showToast).toHaveBeenCalledTimes(1));
    expect(view.toastTitles()).toEqual(['Order filled']);

    // Nothing is observed or notified again: flush the pending one-shot
    // chains (zero-delay) and assert the toast and commit counts stay put.
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(view.showToast).toHaveBeenCalledTimes(1);
    expect(routes.commitCount()).toBe(1);
  });

  it.each([
    ['needs_manual_review', "We couldn't confirm this order"],
    ['not_filled', 'Order not filled'],
  ])(
    'notifies a dismissed %s order without inventing a fill outcome',
    async (status, title) => {
      const routes = stubOrderRoutes();
      const view = renderApp('kalshi');
      await submitOrder();
      view.selectVenue('polymarket');
      expect(await screen.findByTestId(LEGACY_HOME)).toBeOnTheScreen();

      await act(async () => {
        routes.answerCommit({
          ...filledReceipt,
          status,
          venueOrderId: null,
          filledContracts: null,
          actualSpend: null,
          averageFillPrice: null,
          fee: null,
          payoutExposure: null,
        });
      });

      await waitFor(() => expect(view.showToast).toHaveBeenCalledTimes(1));
      expect(view.toastTitles()).toEqual([title]);
      if (status === 'needs_manual_review') {
        expect(view.showToast.mock.calls[0][0].description).toBe(
          'Order outcome could not be confirmed. Check your activity or contact support.',
        );
        expect(view.toastTitles()).not.toContain('Order not filled');
      }
      expect(routes.commitCount()).toBe(1);
    },
  );
  /** The Predict Order statuses sent so far, in order. */
  const orderStatuses = (trackEvent: jest.SpyInstance) =>
    trackEvent.mock.calls
      .map(
        ([event]) =>
          event as { name: string; properties: Record<string, unknown> },
      )
      .filter((event) => event.name === 'Predict Order')
      .map((event) => event.properties);

  it('reports the result of an order whose sheet closed with a Venue switch, once, as the sheet opened it', async () => {
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    const routes = stubOrderRoutes();
    const view = renderApp('kalshi');
    await submitOrder();
    view.selectVenue('polymarket');
    expect(await screen.findByTestId(LEGACY_HOME)).toBeOnTheScreen();

    await act(async () => {
      routes.answerCommit(filledReceipt);
    });

    await waitFor(() =>
      expect(orderStatuses(trackEvent).map((event) => event.status)).toContain(
        'filled',
      ),
    );
    const sent = orderStatuses(trackEvent);
    const submitted = sent.find((event) => event.status === 'submitted');
    const filled = sent.filter((event) => event.status === 'filled');
    expect(filled).toHaveLength(1);
    expect(filled[0]).toMatchObject({
      venue: 'kalshi',
      order_action: 'buy',
      order_attempt_id: submitted?.order_attempt_id,
      client_order_id: submitted?.client_order_id,
      preview_id: PREVIEW_ID,
      operation_id: filledReceipt.operationId,
      predict_component: 'event_market_card',
      share_count: submitted?.share_count,
      share_price: submitted?.share_price,
      is_observed_in_sheet: false,
    });
    expect(filled[0]).not.toHaveProperty('quoted_metamask_fee_usd');
  });

  it('does not repeat a completion the open Order sheet already shows', async () => {
    const routes = stubOrderRoutes();
    const view = renderApp('kalshi');
    await submitOrder();

    await act(async () => {
      routes.answerCommit(filledReceipt);
    });

    expect(
      await screen.findByTestId(PredictOrderFlowTestIds.RECEIPT_FILLED),
    ).toBeOnTheScreen();
    expect(view.showToast).not.toHaveBeenCalled();
  });

  it('still toasts a pending Polymarket completion after switching to Kalshi', async () => {
    stubOrderRoutes();
    const view = renderApp('polymarket');
    expect(await screen.findByTestId(LEGACY_HOME)).toBeOnTheScreen();

    view.selectVenue('kalshi');
    expect(await screen.findByTestId(PROBE_BUTTON)).toBeOnTheScreen();

    // The legacy controller reports the Order it was already working on.
    act(() => {
      (
        rootMessenger as unknown as {
          publish: (event: string, payload: unknown) => void;
        }
      ).publish('PredictController:transactionStatusChanged', {
        type: 'order',
        status: 'confirmed',
        senderAddress: '0x0000000000000000000000000000000000000001',
        marketId: 'polymarket-market-1',
      });
    });

    expect(view.showToast).toHaveBeenCalledTimes(1);
    expect(view.toastTitles()).toEqual(['Prediction placed']);
  });
});
