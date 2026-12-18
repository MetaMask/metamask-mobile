import '../../../../../../tests/component-view/mocks';
import React from 'react';
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react-native';
import { AccessibilityInfo, Linking, StyleSheet } from 'react-native';
import InAppBrowser from 'react-native-inappbrowser-reborn';
import NetInfo from '@react-native-community/netinfo';
import { Text, Button } from '@metamask/design-system-react-native';
import {
  Messenger,
  MOCK_ANY_NAMESPACE,
  type MockAnyNamespace,
} from '@metamask/messenger';
import type NetInfoMock from '../../../../../__mocks__/@react-native-community/netinfo';

import { strings } from '../../../../../../locales/i18n';
import { DesignSystemBottomSheetMockSelectorsIDs } from '../../../../../../tests/component-view/designSystemBottomSheetMock.testIds';
import {
  createComponentViewQueryClient,
  getRouteParamsProbeTestId,
} from '../../../../../../tests/component-view/render';
import {
  renderPredictOrderFlow,
  withOrderAccount,
  PREDICT_KALSHI_KEYRING_ID,
  mockPayDepositLaunch,
  renderPredictRoot,
} from '../../../../../../tests/component-view/renderers/predictNext';
import Routes from '../../../../../constants/navigation/Routes';
import { BASE_DEPOSIT_NETWORK } from '../../config/depositEnvironment';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { analytics } from '../../../../../util/analytics/analytics';
import {
  parsePredictLink,
  resolvePredictLink,
} from '../../navigation/entry/link';
import {
  recordKalshiOnboardingRead,
  recordKalshiOnboardingStatus,
} from '../../accountReadiness';
import { KalshiOnboardingTestIds } from '../../../KYC/Kalshi/KalshiOnboarding.testIds';
import { initialStatePredict } from '../../../../../../tests/component-view/presets/predict';
import { KalshiWalletActivationTestIds } from '../../walletActivation/KalshiWalletActivation.testIds';
import { KalshiOnboardingClient } from '../../adapters/remote/KalshiOnboardingClient';
import { MarketStandardCardTestIds } from '../../events/markets/MarketStandardCard.testIds';
import { PredictNextRoutes } from '../../navigation/routes';
import { PredictVenueSelectorTestIds } from '../../venueSelection/PredictVenueSelector.testIds';
import { PredictDepositScreenTestIds } from '../PredictDeposit/PredictDepositScreen.testIds';
import { PredictEventScreenTestIds } from '../PredictEvent/PredictEventScreen.testIds';
import { PredictHomeTestIds } from '../PredictHome/PredictHome.testIds';
import cryptoUpDownLiveFeed from '../../contracts/v1/fixtures/crypto-up-down-live-feed.json';
import { marketDataQueries } from '../../queries/marketDataQueries';
import { KALSHI_STATIC_VENUE_CATALOG } from '../../contracts/v1/fixtures/kalshiVenueCatalog';
import { parsePredictFeed } from '../../contracts/v1/marketData';
import {
  BOTH_VENUES_PREDICT_CONFIG,
  composePredictNextOrderService,
  configurePredictNextCatalog,
  configurePredictNextFeeds,
  installPredictNextVenueProfile,
  makePredictNextEvent,
  makePredictNextPlayerPropsEvent,
  makePredictNextPosition,
  makePredictNextSellPreview,
  makePredictNextSellReceipt,
  messengerCall,
  mockPredictNextMessenger,
  predictVenueState,
  resetPredictNextCatalog,
} from '../../../../../../tests/component-view/fixtures/predictNext';

/** An unresolved sell receipt: the venue has not reported fills yet. */
const makeUnresolvedSellReceipt = (status: string) =>
  makePredictNextSellReceipt({
    status,
    venueOrderId: null,
    filledContracts: null,
    averageFillPrice: null,
    fee: null,
    actualProceeds: null,
    netProceeds: null,
  });
import Engine from '../../../../../core/Engine';
import { updateBgState } from '../../../../../core/redux/slices/engine';
import type {
  PredictOrderService,
  PredictOrderServiceOrderResolvedEvent,
} from '../../services/PredictOrderService';
import { PredictOrderFlowTestIds } from './internal/PredictOrderFlow.testIds';
import { usePredictOrderFlow } from './PredictOrderFlowProvider';
import type {
  PredictAmount,
  PredictDecimal,
  PredictEntityId,
  PredictEvent,
  PredictHttpsUrl,
  PredictMarket,
  PredictOutcome,
  PredictPosition,
} from '../../types';
import { KALSHI_VENUE_ID } from '../../adapters/remote/KalshiRemoteAdapter';
import { TEST_VENUE_PROFILE_V2_RAW } from '../../../../../../tests/fixtures/predict/venueProfiles';
import { VenueUnavailableSheetTestIds } from '../../venueRestrictions';

// The provider resolves the Order workflow service from Engine.context, the
// way the real Engine init composes it: the shared composer binds the
// concrete trading adapter to the stubbed globalThis.fetch below. Composition
// happens per-test (not at module scope) because the read client binds the
// fetch implementation at construction time.
const composeOrderService = composePredictNextOrderService;

const PROBE_BUTTON = 'order-flow-probe-open';

// The sheet and its balance-gated chips settle in tens of milliseconds, but the
// CV worker can stall for several seconds mid-test, past waitFor's 1s default.
const SHEET_LOAD = { timeout: 10000 };

const fetchMock = jest.fn<Promise<Response>, [string, RequestInit?]>();
const netInfoMock = NetInfo as unknown as typeof NetInfoMock;

/** How many preview requests have reached the stub. */
let quotesRequested = 0;

/** How many preview responses the app has consumed (read through the
 * stub's `json()`), not merely served onto the wire. */
let quotesServed = 0;

/** Counts a preview request a test's own stub parked instead of answering
 * through `stubFetch`; the counters stay the one source of truth. */
const noteQuoteRequested = () => {
  quotesRequested += 1;
};

interface FetchReply {
  status?: number;
  body: unknown;
}

const makeReceipt = (overrides: Record<string, unknown> = {}) => ({
  operationId: 'd4e5f6a7-1111-4222-8333-444455556666',
  previewId: 'b3c2a1d0-1111-4222-8333-444455556666',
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
  ...overrides,
});

/** An unresolved receipt: the venue has not reported fills yet, so every
 * fill and spend field arrives as an explicit null. */
const makeUnresolvedReceipt = (status: string) =>
  makeReceipt({
    status,
    venueOrderId: null,
    filledContracts: null,
    actualSpend: null,
    averageFillPrice: null,
    fee: null,
    payoutExposure: null,
  });

const pressKeypadKey = (key: string) => {
  fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.KEYPAD_KEY(key)));
};

/** `POST /v1/venues/:venueId/orders/:previewId/commit`. */
const COMMIT_URL = /\/orders\/[^/]+\/commit$/u;
/** `GET /v1/venues/:venueId/orders/:previewId`: observing the operation. */
const OBSERVE_URL = /\/orders\/[0-9a-f-]{36}$/u;
/** `POST /v1/venues/:venueId/orders/preview`, query string or trailing
 * slash tolerated. */
const PREVIEW_URL = /\/orders\/preview(?:$|[/?#])/u;

const quotedBuyContracts = (
  body: unknown,
): { previewId: string; estimatedContracts: number } | undefined => {
  const quote = body as Record<string, unknown> | undefined;
  return typeof quote?.previewId === 'string' &&
    quote.action === 'buy' &&
    typeof quote.estimatedContracts === 'number'
    ? {
        previewId: quote.previewId,
        estimatedContracts: quote.estimatedContracts,
      }
    : undefined;
};

/** The predict-api commit route (va-mmcx-predict-api#120): a buy's signed
 * `count` must equal its quote's `estimatedContracts`, or it is refused with
 * 403 `venue_preview_mismatch`. */
const commitAgainstQuote = (
  quotedContracts: number | undefined,
  init?: RequestInit,
): FetchReply => {
  const count =
    typeof init?.body === 'string'
      ? (JSON.parse(init.body) as { count?: unknown }).count
      : undefined;
  if (quotedContracts === undefined || Number(count) === quotedContracts) {
    return { status: 200, body: makeReceipt() };
  }
  return {
    status: 403,
    body: {
      code: 'venue_preview_mismatch',
      message: 'The signed order does not match the quote.',
      outcome: 'not_placed',
    },
  };
};

const stubFetch = (
  reply: (url: string, init?: RequestInit) => FetchReply,
  {
    commitDelayMs = 0,
    commitGate,
    commit,
  }: {
    commitDelayMs?: number;
    commitGate?: Promise<void>;
    commit?: () => FetchReply;
  } = {},
) => {
  const quotes = new Map<string, number>();
  fetchMock.mockImplementation(async (url, init) => {
    // The commit route returns the canonical Order Receipt, and so does the
    // observation read of the same operation; previews are quoted by the
    // preview route only.
    const isCommitPost = COMMIT_URL.test(String(url));
    const isCommit =
      isCommitPost || (OBSERVE_URL.test(String(url)) && init?.method === 'GET');
    const isPreview = !isCommit && PREVIEW_URL.test(String(url));
    if (isPreview) {
      // The debounced request reached the transport, before any answer.
      quotesRequested += 1;
    }
    if (isCommit && commitGate) {
      await commitGate;
    } else if (isCommit && commitDelayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, commitDelayMs));
    }
    const previewId = String(url).match(/\/orders\/([^/]+)\/commit$/u)?.[1];
    const { status = 200, body } = isCommit
      ? (commit?.() ??
        (isCommitPost
          ? commitAgainstQuote(
              previewId === undefined ? undefined : quotes.get(previewId),
              init,
            )
          : { status: 200, body: makeReceipt() }))
      : reply(String(url), init);
    const quoted = isCommit ? undefined : quotedBuyContracts(body);
    if (quoted) {
      quotes.set(quoted.previewId, quoted.estimatedContracts);
    }
    // The served response is counted where the app consumes it: json() is
    // the client's single body read for both the success and the error
    // path, so the count marks the moment the quote is in the app's hands,
    // not merely on the wire. The guard keeps any repeat read (the clone
    // aliasing below) from counting one response twice.
    let servedCounted = false;
    const response = {
      ok: status >= 200 && status < 300,
      status,
      json: async () => {
        if (isPreview && !servedCounted) {
          servedCounted = true;
          quotesServed += 1;
        }
        return body;
      },
    } as Response;
    // The signed exchange inspects an error response and then may still
    // return it, so it reads the body twice; a real Response supports that.
    response.clone = () => response;
    return response;
  });
};

const commitCalls = (): { url: string; body: unknown }[] =>
  fetchMock.mock.calls
    .filter(([url]) => COMMIT_URL.test(String(url)))
    .map(([url, init]) => ({
      url: String(url),
      body: init?.body ? (JSON.parse(String(init.body)) as unknown) : undefined,
    }));

/** Reads of the operation's receipt: observation never signs a Commit. */
const observeCalls = (): string[] =>
  fetchMock.mock.calls
    .filter(
      ([url, init]) => OBSERVE_URL.test(String(url)) && init?.method === 'GET',
    )
    .map(([url]) => String(url));

const previewCalls = (): { url: string; body: unknown }[] =>
  fetchMock.mock.calls
    .filter(([url]) => PREVIEW_URL.test(String(url)))
    .map(([url, init]) => ({
      url: String(url),
      body: init?.body ? (JSON.parse(String(init.body)) as unknown) : undefined,
    }));

const stubBalance = (
  venueStatus?: { termsUrl?: string },
  available = '123.12',
  positions?: (cursor?: string) => unknown,
) =>
  mockPredictNextMessenger(async (action: string, ...params: unknown[]) => {
    if (action === 'PredictPortfolioService:getBalance') {
      return Promise.resolve({
        venueId: 'kalshi',
        currency: 'USD',
        available,
      });
    }
    if (action === 'PredictPortfolioService:getPositions') {
      return Promise.resolve(
        positions
          ? positions(params[2] as string | undefined)
          : { venueId: KALSHI_VENUE_ID, positions: [] },
      );
    }
    if (action === 'PredictMarketDataService:getVenueStatus') {
      return Promise.resolve({
        venueId: 'kalshi',
        status: 'available',
        checkedAt: new Date().toISOString(),
        ...(venueStatus === undefined
          ? {}
          : { termsUrl: venueStatus.termsUrl }),
      });
    }
    return Promise.resolve(undefined);
  });

const orderEvent: PredictEvent = (() => {
  const base = makePredictNextEvent(
    'event-1',
    'Buffalo Bills vs. Kansas City Chiefs',
  );
  const [market] = base.markets;
  const [yesOutcome, noOutcome] = market.outcomes;
  return {
    ...base,
    venueId: KALSHI_VENUE_ID,
    imageUrl: 'https://predict.example/bills.png',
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

const [orderMarket] = orderEvent.markets;
const [orderOutcome] = orderMarket.outcomes;

const sellPosition: PredictPosition = makePredictNextPosition({
  venueId: KALSHI_VENUE_ID,
  marketId: 'KXTEST-26-A',
  side: 'yes',
  shares: '75.00',
  context: {
    eventId: 'event-1',
    eventTitle: 'Buffalo Bills vs. Kansas City Chiefs',
    marketQuestion: orderMarket.question,
    outcomeId: orderOutcome.id,
    outcomeLabel: 'Buffalo Bills',
    imageUrl: 'https://predict.example/bills.png',
  },
});

const BuyOrderProbe = ({
  event = orderEvent,
  market = orderMarket,
  outcome = orderOutcome,
}: {
  event?: PredictEvent;
  market?: PredictMarket;
  outcome?: PredictOutcome;
}) => {
  const { openBuyOrder } = usePredictOrderFlow();
  return (
    <Button
      testID={PROBE_BUTTON}
      onPress={() => openBuyOrder(event, market, outcome, 'event_market_card')}
    >
      <Text>Open order flow</Text>
    </Button>
  );
};

const CashOutProbe = ({
  position = sellPosition,
  event = orderEvent,
}: {
  position?: PredictPosition;
  event?: PredictEvent;
}) => {
  const { openCashOut } = usePredictOrderFlow();
  return (
    <Button
      testID={PROBE_BUTTON}
      onPress={() => openCashOut(position, event, 'event_position_card')}
    >
      <Text>Open order flow</Text>
    </Button>
  );
};

const BuyProbe = () => <BuyOrderProbe />;
const SellProbe = () => <CashOutProbe />;

/** A sell probe bounded by a specific whole-contract position size. */
const sellProbeWithMax =
  (maxContracts: number): React.ComponentType =>
  () => (
    <CashOutProbe
      position={{
        ...sellPosition,
        shares: `${maxContracts}.00` as PredictAmount,
      }}
    />
  );

const renderProbe = (Component: React.ComponentType = BuyProbe) =>
  renderPredictOrderFlow(Component);

/** A $20 buy whose total debit fits the entered amount: 41 contracts for
 * $19.07 plus a $0.82 fee is a $19.89 debit, so it is quoted in one pass. */
const makePreview = (overrides: Record<string, unknown> = {}) => ({
  previewId: 'b3c2a1d0-1111-4222-8333-444455556666',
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
  ...overrides,
});

const centsToUsd = (cents: number) => (cents / 100).toFixed(2);

/**
 * The predict-api buy quote against a flat order book, with the amount as a
 * maximum spend fees included (va-mmcx-predict-api#82): whole contracts at
 * `priceCents`, a fee of one venue cent and one MetaMask cent per contract
 * (fee-schedule.ts), and when that debit exceeds the request, one more walk
 * at the request minus that fee. A debit above the balance is rejected the
 * way order-preview.service.ts rejects it: HTTP 422 `insufficient_balance`,
 * with no quoted fee.
 */
const quoteFlatBook = (
  amount: string,
  { priceCents, balance }: { priceCents: number; balance: string },
): FetchReply => {
  const requestedCents = Math.round(Number(amount) * 100);
  const walk = (spendCents: number) => Math.floor(spendCents / priceCents);
  const firstContracts = walk(requestedCents);
  const contracts =
    firstContracts * (priceCents + 2) > requestedCents
      ? walk(requestedCents - firstContracts * 2)
      : firstContracts;
  const costCents = contracts * priceCents;
  const feeCents = contracts * 2;
  const debitCents = costCents + feeCents;
  if (debitCents > Math.round(Number(balance) * 100)) {
    return {
      status: 422,
      body: {
        code: 'insufficient_balance',
        message: 'Estimated total debit exceeds the available balance.',
      },
    };
  }
  return {
    body: makePreview({
      requestedAmount: centsToUsd(requestedCents),
      orderAmount: centsToUsd(costCents),
      estimatedContracts: contracts,
      averagePrice: (priceCents / 100).toFixed(2),
      // The walk's worst per-contract price bounds the signed cost; a flat
      // book's is the same as its average.
      limitPrice: (priceCents / 100).toFixed(2),
      fee: centsToUsd(feeCents),
      feeBreakdown: [
        { source: 'venue', amount: centsToUsd(contracts) },
        { source: 'metamask', amount: centsToUsd(contracts) },
      ],
      totalDebit: centsToUsd(debitCents),
      potentialPayout: centsToUsd(contracts * 100),
      potentialProfit: centsToUsd(contracts * 100 - debitCents),
    }),
  };
};

/** Serves every preview from the flat-book quote, with the balance the
 * sheet reads. */
const stubFlatBook = ({
  priceCents,
  balance = '123.12',
}: {
  priceCents: number;
  balance?: string;
}) => {
  stubBalance(undefined, balance);
  stubFetch((_url, init) => {
    const { amount } = JSON.parse(String(init?.body)) as { amount: string };
    return quoteFlatBook(amount, { priceCents, balance });
  });
};

/** The amounts the preview route was asked to quote, in order. */
const requestedAmounts = () =>
  previewCalls().map((call) => (call.body as { amount: string }).amount);

const typeAmount = (amount: string) => {
  fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.AMOUNT_INPUT));
  for (const key of amount.split('')) {
    pressKeypadKey(key);
  }
};

const replaceAmount = (previous: string, next: string) => {
  fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.AMOUNT_INPUT));
  Array.from({ length: previous.length }).forEach(() =>
    pressKeypadKey('delete'),
  );
  for (const key of next.split('')) {
    pressKeypadKey(key);
  }
};

/** Deadline for one quote-event wait: far above the 500ms debounce and its
 * observed loaded-worker pushes, and below the suite's 30s test timeout, so
 * a flow that never quotes is diagnosed here instead of hanging to Jest. */
const QUOTE_EVENT_TIMEOUT_MS = 15000;

/** Resolves once the stub's counter passes the value captured at arming,
 * and rejects with a diagnostic when no such event arrives. Capturing the
 * count at arming leaves nothing for a single slot to drop: concurrent
 * waiters each watch their own baseline, and an event that fired before
 * arming is not mistaken for the awaited one — that wait then fails fast
 * with the reason instead of hanging to the test's timeout. */
const awaitQuoteEvent = async (count: () => number, event: string) => {
  const baseline = count();
  const deadline = Date.now() + QUOTE_EVENT_TIMEOUT_MS;
  while (count() <= baseline && Date.now() < deadline) {
    // A zero-delay flush yields the event loop between reads, so the real
    // debounce timer fires within one of them; a stalled worker slows the
    // yield and delays the deadline's check, never firing it early.
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  if (count() <= baseline) {
    throw new Error(
      `Timed out after ${QUOTE_EVENT_TIMEOUT_MS}ms waiting for a ${event}: the sheet's QUOTE_DEBOUNCE_MS debounce produced no further quote. Check that the action before this wait re-quotes and that no await lands between it and this wait.`,
    );
  }
};

/** Resolves when the next preview response is consumed after arming —
 * outside any waitFor budget the same way, for waits on the response's
 * arrival itself. */
const awaitNextQuoteServed = async () =>
  awaitQuoteEvent(() => quotesServed, 'served preview response');

/** Resolves when the next preview request reaches the stub after arming —
 * the same wait for the request itself, such as a quote held in flight. */
const awaitNextQuoteRequested = async () =>
  awaitQuoteEvent(() => quotesRequested, 'preview request');

/** Settles the pending quote inside act. The wait fires once the app has
 * consumed the served body; from there only microtasks separate it from
 * setPreview, so the macrotask yield below lets the quote's state change
 * land inside act and the exit flush renders it, passive effects included.
 * Reads of the quote chain that follow see settled state. */
const awaitQuote = async () => {
  await act(async () => {
    await awaitNextQuoteServed();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
};

/** The Buy or Cash out a settled quote enables, re-queried on each poll. */
const expectQuoteEnabled = async () => {
  await waitFor(() =>
    expect(screen.getByTestId(PredictOrderFlowTestIds.REVIEW)).toBeEnabled(),
  );
};

/** Types (or replaces) the amount and settles its quote deterministically. */
const enterAmountAndQuote =
  (enter: (...amounts: string[]) => void) =>
  async (...amounts: string[]) => {
    enter(...amounts);
    await awaitQuote();
    await expectQuoteEnabled();
  };

const typeAndQuote = enterAmountAndQuote(typeAmount);

const stubEchoingPreview = () => {
  let quoteNumber = 0;
  stubFetch((_url, init) => {
    const body = JSON.parse(String(init?.body)) as { amount: string };
    quoteNumber += 1;
    return {
      body: makePreview({
        previewId: `${String(quoteNumber).padStart(8, '0')}-1111-4222-8333-444455556666`,
        requestedAmount: Number(body.amount).toFixed(2),
      }),
    };
  });
};

describe('PredictOrderFlow', () => {
  let launchFixture: ReturnType<typeof mockPayDepositLaunch> | undefined;
  beforeEach(() => {
    fetchMock.mockClear();
    // Each test baselines its quote-event waits off fresh counters, so no
    // test inherits another's settle events.
    quotesRequested = 0;
    quotesServed = 0;
    resetPredictNextCatalog();
    stubBalance();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    (Engine.context as Record<string, unknown>).PredictOrderService =
      composeOrderService();
  });

  afterEach(() => {
    launchFixture?.restore();
    launchFixture = undefined;
    // Background observation must not outlive its test.
    (
      Engine.context as unknown as { PredictOrderService: PredictOrderService }
    ).PredictOrderService.destroy();
    jest.restoreAllMocks();
  });

  /** Opens the sheet and waits for the Venue's capabilities to admit it. */
  const openSheet = async (
    Component: React.ComponentType = BuyProbe,
    options?: Parameters<typeof renderPredictOrderFlow>[1],
  ) => {
    renderPredictOrderFlow(Component, options);
    fireEvent.press(screen.getByTestId(PROBE_BUTTON));
    await screen.findByTestId(PredictOrderFlowTestIds.SHEET, {}, SHEET_LOAD);
  };

  it.each([
    { step: 'mfa', status: 'none' },
    { step: 'kalshi_email_link', status: 'pending' },
    { step: 'sumsub', status: 'pending' },
    { step: 'decision', status: 'pending' },
    { step: 'decision', status: 'rejected' },
    { step: 'decision', status: 'approved', onboardingStatus: 'approved' },
  ] as const)(
    'hands a buy to onboarding at $step / $status without opening the sheet',
    async (kalshiAccount) => {
      renderPredictOrderFlow(BuyProbe, { kalshiAccount });
      fireEvent.press(screen.getByTestId(PROBE_BUTTON));

      const route = await screen.findByTestId(
        getRouteParamsProbeTestId(Routes.PREDICT.ROOT),
      );
      expect(JSON.parse(route.props.children)).toMatchObject({
        screen: PredictNextRoutes.KALSHI_ONBOARDING,
        params: {
          returnTo: {
            eventId: orderEvent.id,
            marketId: orderMarket.id,
            side: orderOutcome.side,
          },
        },
      });
      expect(
        screen.queryByTestId(PredictOrderFlowTestIds.SHEET, {
          includeHiddenElements: true,
        }),
      ).toBeNull();
    },
  );

  it('waits for an in-flight activation check and opens the buy in place when active', async () => {
    const queryClient = createComponentViewQueryClient();
    queryClient.setQueryData(
      marketDataQueries.getVenueCatalog(KALSHI_VENUE_ID).queryKey,
      KALSHI_STATIC_VENUE_CATALOG,
    );
    renderPredictOrderFlow(BuyProbe, {
      queryClient,
      kalshiAccount: { step: 'decision', status: 'approved' },
    });
    act(() => recordKalshiOnboardingRead(PREDICT_KALSHI_KEYRING_ID, 'reading'));
    fireEvent.press(screen.getByTestId(PROBE_BUTTON));

    const destination = getRouteParamsProbeTestId(Routes.PREDICT.ROOT);
    expect(screen.queryByTestId(destination)).not.toBeOnTheScreen();
    expect(
      screen.queryByTestId(PredictOrderFlowTestIds.SHEET),
    ).not.toBeOnTheScreen();

    act(() =>
      recordKalshiOnboardingStatus(PREDICT_KALSHI_KEYRING_ID, 'active'),
    );

    await screen.findByTestId(PredictOrderFlowTestIds.SHEET);
    expect(screen.queryByTestId(destination)).not.toBeOnTheScreen();
  });

  it('allows Cash Out before setup', async () => {
    await openSheet(SellProbe, {
      kalshiAccount: { step: 'mfa', status: 'none' },
    });
  });

  /** Presses the probe and lets the Venue catalog read settle. */
  const pressProbeAndSettle = async (Component: React.ComponentType) => {
    renderProbe(Component);
    fireEvent.press(screen.getByTestId(PROBE_BUTTON));
    await waitFor(() =>
      expect(messengerCall).toHaveBeenCalledWith(
        'PredictMarketDataService:getVenueCatalog',
        'kalshi',
      ),
    );
    await act(async () => undefined);
  };

  describe('Venue capability gate', () => {
    it('opens a buy only when the Venue supports buy', async () => {
      configurePredictNextCatalog({
        ...KALSHI_STATIC_VENUE_CATALOG,
        actions: ['sell'],
      });

      await pressProbeAndSettle(BuyProbe);

      expect(
        screen.queryByTestId(PredictOrderFlowTestIds.SHEET),
      ).not.toBeOnTheScreen();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('opens a Cash Out only when the Venue supports sell', async () => {
      configurePredictNextCatalog({
        ...KALSHI_STATIC_VENUE_CATALOG,
        actions: ['buy'],
      });

      await pressProbeAndSettle(SellProbe);

      expect(
        screen.queryByTestId(PredictOrderFlowTestIds.SHEET),
      ).not.toBeOnTheScreen();
    });

    it.each([
      ['malformed', { venueId: 'kalshi', actions: ['buy'] }],
      ['failing', new Error('Catalog unavailable')],
    ])('opens nothing when the catalog is %s', async (_name, catalog) => {
      configurePredictNextCatalog(catalog);

      await pressProbeAndSettle(BuyProbe);

      expect(
        screen.queryByTestId(PredictOrderFlowTestIds.SHEET),
      ).not.toBeOnTheScreen();
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe('Venue location rules', () => {
    const PORTUGAL = { country: 'PT' };

    const openIn = (
      Component: React.ComponentType,
      geolocation?: { country: string; region?: string },
      options?: Parameters<typeof renderPredictOrderFlow>[1],
    ) => {
      renderPredictOrderFlow(Component, { geolocation, ...options });
      fireEvent.press(screen.getByTestId(PROBE_BUTTON));
    };

    const blockedEvents = (trackEvent: jest.SpyInstance) =>
      trackEvent.mock.calls.filter(
        ([event]) => event.name === MetaMetricsEvents.PREDICT_BLOCKED.category,
      );

    it('opens the unavailable sheet instead of a buy outside the allowed countries, and reports it once', async () => {
      const trackEvent = jest.spyOn(analytics, 'trackEvent');
      openIn(BuyProbe, PORTUGAL);

      expect(
        await screen.findByTestId(
          VenueUnavailableSheetTestIds.SHEET,
          {},
          SHEET_LOAD,
        ),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(PredictOrderFlowTestIds.SHEET),
      ).not.toBeOnTheScreen();
      expect(fetchMock).not.toHaveBeenCalled();
      expect(blockedEvents(trackEvent)).toEqual([
        [
          expect.objectContaining({
            // Through the seam, so the shared properties ride along; assert
            // the blocked-action ones, not the whole bag.
            properties: expect.objectContaining({
              venue: 'kalshi',
              predict_implementation: 'next',
              block_reason: 'geo_blocked',
              error_code: 'GEO_BLOCKED',
              attempted_action: 'buy',
              resolution_offered: 'none',
            }),
          }),
        ],
      ]);

      await act(async () => {
        fireEvent.press(screen.getByTestId(VenueUnavailableSheetTestIds.CLOSE));
      });
      await waitFor(() =>
        expect(
          screen.queryByTestId(VenueUnavailableSheetTestIds.SHEET),
        ).not.toBeOnTheScreen(),
      );
      expect(blockedEvents(trackEvent)).toHaveLength(1);
    });

    it('still opens a Cash Out there', async () => {
      const trackEvent = jest.spyOn(analytics, 'trackEvent');
      openIn(SellProbe, PORTUGAL);

      expect(
        await screen.findByTestId(
          PredictOrderFlowTestIds.SHEET,
          {},
          SHEET_LOAD,
        ),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(VenueUnavailableSheetTestIds.SHEET),
      ).not.toBeOnTheScreen();
      expect(blockedEvents(trackEvent)).toEqual([]);
    });

    it.each([
      ['a user in the US', { country: 'US', region: 'CA' }],
      ['an unknown location', undefined],
    ])('opens the buy for %s', async (_, geolocation) => {
      openIn(BuyProbe, geolocation);

      expect(
        await screen.findByTestId(
          PredictOrderFlowTestIds.SHEET,
          {},
          SHEET_LOAD,
        ),
      ).toBeOnTheScreen();
    });

    describe('a Category rule', () => {
      const MICHIGAN = { country: 'US', region: 'MI' };
      const CryptoBuyProbe = () => (
        <BuyOrderProbe event={{ ...orderEvent, category: 'crypto' }} />
      );
      const SportsBuyProbe = () => (
        <BuyOrderProbe event={{ ...orderEvent, category: 'sports' }} />
      );
      const TechBuyProbe = () => (
        <BuyOrderProbe
          event={{ ...orderEvent, category: 'science-and-technology' }}
        />
      );

      beforeEach(() => {
        configurePredictNextCatalog({
          ...KALSHI_STATIC_VENUE_CATALOG,
          restrictions: [
            { effect: 'allow', country: 'US' },
            {
              effect: 'deny',
              country: 'US',
              region: 'US-MI',
              categories: ['crypto', 'science-and-technology'],
            },
          ],
        });
      });

      it('opens the unavailable sheet, naming the Category, for a buy in that Category', async () => {
        const trackEvent = jest.spyOn(analytics, 'trackEvent');
        openIn(CryptoBuyProbe, MICHIGAN);

        expect(
          await screen.findByTestId(
            VenueUnavailableSheetTestIds.DESCRIPTION,
            {},
            SHEET_LOAD,
          ),
        ).toHaveTextContent(
          "Crypto markets on Kalshi aren't available in your region. You can still cash out your positions and withdraw your funds.",
        );
        expect(
          screen.queryByTestId(PredictOrderFlowTestIds.SHEET),
        ).not.toBeOnTheScreen();
        expect(blockedEvents(trackEvent)).toHaveLength(1);
      });

      it('formats kebab-case Event Categories without hyphens in the unavailable sheet', async () => {
        openIn(TechBuyProbe, MICHIGAN);

        expect(
          await screen.findByTestId(
            VenueUnavailableSheetTestIds.DESCRIPTION,
            {},
            SHEET_LOAD,
          ),
        ).toHaveTextContent(
          "Science and technology markets on Kalshi aren't available in your region. You can still cash out your positions and withdraw your funds.",
        );
      });

      it('opens the buy for another Category', async () => {
        openIn(SportsBuyProbe, MICHIGAN);

        expect(
          await screen.findByTestId(
            PredictOrderFlowTestIds.SHEET,
            {},
            SHEET_LOAD,
          ),
        ).toBeOnTheScreen();
      });

      it('keeps the category sheet unchanged without a switch or terms link', async () => {
        stubBalance({ termsUrl: 'https://kalshi.com/regulatory/agreement' });
        openIn(CryptoBuyProbe, MICHIGAN, {
          predictConfig: BOTH_VENUES_PREDICT_CONFIG,
          venueState: predictVenueState('kalshi'),
        });

        await waitFor(() => {
          expect(
            screen.getByTestId(VenueUnavailableSheetTestIds.DESCRIPTION),
          ).toHaveTextContent(
            "Crypto markets on Kalshi aren't available in your region. You can still cash out your positions and withdraw your funds.",
          );
          expect(
            screen.getByTestId(VenueUnavailableSheetTestIds.CLOSE),
          ).toHaveTextContent(strings('predict_next.venue_unavailable.button'));
          expect(
            screen.queryByTestId(VenueUnavailableSheetTestIds.SWITCH),
          ).not.toBeOnTheScreen();
          expect(
            screen.queryByTestId(VenueUnavailableSheetTestIds.TERMS_LINK),
          ).not.toBeOnTheScreen();
        }, SHEET_LOAD);
      });
    });

    it('does not offer a switch when the blocked Venue is not the Active Venue', async () => {
      const trackEvent = jest.spyOn(analytics, 'trackEvent');
      openIn(BuyProbe, PORTUGAL, {
        predictConfig: BOTH_VENUES_PREDICT_CONFIG,
        venueState: predictVenueState('polymarket'),
      });

      await waitFor(() => {
        expect(
          screen.getByTestId(VenueUnavailableSheetTestIds.DESCRIPTION),
        ).toHaveTextContent(
          "Kalshi isn't available in your region. You can still cash out your positions and withdraw your funds.",
        );
        expect(
          screen.getByTestId(VenueUnavailableSheetTestIds.CLOSE),
        ).toHaveTextContent(strings('predict_next.venue_unavailable.button'));
        expect(
          screen.queryByTestId(VenueUnavailableSheetTestIds.SWITCH),
        ).not.toBeOnTheScreen();
      }, SHEET_LOAD);
      expect(blockedEvents(trackEvent)).toEqual([
        [
          expect.objectContaining({
            properties: expect.objectContaining({
              block_reason: 'geo_blocked',
              attempted_action: 'buy',
              resolution_offered: 'none',
            }),
          }),
        ],
      ]);
    });

    it('reports switch_venue when another Venue is selectable', async () => {
      const trackEvent = jest.spyOn(analytics, 'trackEvent');
      openIn(BuyProbe, PORTUGAL, {
        predictConfig: BOTH_VENUES_PREDICT_CONFIG,
        venueState: predictVenueState('kalshi'),
      });

      await waitFor(
        () =>
          expect(
            screen.getByTestId(VenueUnavailableSheetTestIds.SHEET),
          ).toBeOnTheScreen(),
        SHEET_LOAD,
      );
      expect(blockedEvents(trackEvent)).toEqual([
        [
          expect.objectContaining({
            properties: expect.objectContaining({
              block_reason: 'geo_blocked',
              attempted_action: 'buy',
              resolution_offered: 'switch_venue',
            }),
          }),
        ],
      ]);
    });

    it('opens the buy when the catalog has no restrictions', async () => {
      configurePredictNextCatalog({
        ...KALSHI_STATIC_VENUE_CATALOG,
        restrictions: [],
      });
      openIn(BuyProbe, PORTUGAL);

      expect(
        await screen.findByTestId(
          PredictOrderFlowTestIds.SHEET,
          {},
          SHEET_LOAD,
        ),
      ).toBeOnTheScreen();
    });

    it('opens the unavailable sheet from Add funds if the Venue becomes blocked while the sheet is open', async () => {
      const trackEvent = jest.spyOn(analytics, 'trackEvent');
      stubFetch(() => ({
        status: 422,
        body: {
          code: 'insufficient_balance',
          message: 'Estimated total debit exceeds the available balance.',
        },
      }));
      const view = renderPredictOrderFlow(BuyProbe, {
        geolocation: { country: 'US', region: 'CA' },
      });
      fireEvent.press(screen.getByTestId(PROBE_BUTTON));
      await screen.findByTestId(PredictOrderFlowTestIds.SHEET, {}, SHEET_LOAD);
      typeAmount('20');
      await awaitQuote();
      const addFunds = screen.getByTestId(PredictOrderFlowTestIds.ADD_FUNDS);

      const engine = Engine as unknown as { state: Record<string, unknown> };
      const originalEngineState = engine.state;
      try {
        act(() => {
          engine.state = {
            ...engine.state,
            GeolocationController: {
              location: 'PT',
              country: 'PT',
              region: null,
              status: 'complete',
            },
          };
          view.store.dispatch(updateBgState({ key: 'GeolocationController' }));
        });

        fireEvent.press(addFunds);

        expect(
          await screen.findByTestId(VenueUnavailableSheetTestIds.SHEET),
        ).toBeOnTheScreen();
        expect(
          screen.queryByTestId(`route-${Routes.PREDICT.ROOT}-params`),
        ).not.toBeOnTheScreen();
        expect(blockedEvents(trackEvent)).toEqual([
          [
            expect.objectContaining({
              properties: expect.objectContaining({
                block_reason: 'insufficient_balance',
                attempted_action: 'buy',
                resolution_offered: 'deposit',
              }),
            }),
          ],
          [
            expect.objectContaining({
              properties: expect.objectContaining({
                block_reason: 'geo_blocked',
                attempted_action: 'deposit',
                resolution_offered: 'none',
              }),
            }),
          ],
        ]);
      } finally {
        engine.state = originalEngineState;
      }
    });

    it('stops the Buy at the tap when the Venue becomes blocked after the sheet opened', async () => {
      const trackEvent = jest.spyOn(analytics, 'trackEvent');
      stubFetch(() => ({ body: makePreview() }));
      const commit = jest.spyOn(
        Engine.context.PredictOrderService,
        'commitPreview',
      );
      const view = renderPredictOrderFlow(BuyProbe, {
        geolocation: { country: 'US', region: 'CA' },
      });
      fireEvent.press(screen.getByTestId(PROBE_BUTTON));
      await screen.findByTestId(PredictOrderFlowTestIds.SHEET, {}, SHEET_LOAD);
      await typeAndQuote('20');

      const engine = Engine as unknown as { state: Record<string, unknown> };
      const originalEngineState = engine.state;
      try {
        act(() => {
          engine.state = {
            ...engine.state,
            GeolocationController: {
              location: 'PT',
              country: 'PT',
              region: null,
              status: 'complete',
            },
          };
          view.store.dispatch(updateBgState({ key: 'GeolocationController' }));
        });

        fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.REVIEW));

        expect(
          await screen.findByTestId(VenueUnavailableSheetTestIds.SHEET),
        ).toBeOnTheScreen();
        expect(commit).not.toHaveBeenCalled();
        expect(commitCalls()).toHaveLength(0);
        expect(blockedEvents(trackEvent)).toEqual([
          [
            expect.objectContaining({
              properties: expect.objectContaining({ attempted_action: 'buy' }),
            }),
          ],
        ]);
      } finally {
        engine.state = originalEngineState;
      }
    }, 30000);
  });

  /** Drives a buy to a Buy the user can tap: type the amount and wait for
   * the quote and the phone's check of what it would sign. */
  const quoteOrder = async () => {
    await openSheet();
    await typeAndQuote('20');
  };

  /** A USD figure as rendered, in cents: '$1,234.56' or '$19.00 (50¢ avg)'. */
  const shownCents = (node: { props: { children?: unknown } }) => {
    const text = [node.props.children].flat().join('');
    const match = /\$([\d,]+\.\d{2})/u.exec(text);
    if (!match) {
      throw new Error(`No USD amount in '${text}'`);
    }
    return Math.round(Number(match[1].replace(/,/gu, '')) * 100);
  };

  /**
   * Opens the details sheet for the current quote and checks the money
   * story: Fees plus You'll receive is the Total debit, that debit is
   * within the entered amount, and the signed maximum cost the Buy tap
   * approves is exactly it. Returns the details figures in cents.
   */
  const expectBreakdownReconciles = async (entered: string) => {
    await awaitQuote();
    await expectQuoteEnabled();
    fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.TO_WIN));
    const details = within(
      screen.getByTestId(PredictOrderFlowTestIds.BREAKDOWN),
    );
    const metamaskFee = shownCents(
      details.getByTestId(PredictOrderFlowTestIds.DETAILS_METAMASK_FEE),
    );
    const exchangeFee = shownCents(
      details.getByTestId(PredictOrderFlowTestIds.DETAILS_EXCHANGE_FEE),
    );
    const fee = metamaskFee + exchangeFee;
    const contracts = shownCents(
      details.getByTestId(PredictOrderFlowTestIds.DETAILS_ORDER_AMOUNT),
    );
    const total = shownCents(
      details.getByTestId(PredictOrderFlowTestIds.DETAILS_TOTAL),
    );
    expect(fee + contracts).toBe(total);
    expect(total).toBeLessThanOrEqual(Math.round(Number(entered) * 100));

    expect(
      shownCents(details.getByTestId(PredictOrderFlowTestIds.MAX_COST)),
    ).toBe(total);
    return { fee, contracts, total };
  };

  describe('the entered amount is the maximum spend, fees included', () => {
    it('keeps a typed $20 within $20: contracts plus fee is the signed maximum cost', async () => {
      // 40 contracts at 50 cents and their fee would be $20.80, so the API
      // quotes 38: $19.00 plus a $0.76 fee.
      stubFlatBook({ priceCents: 50 });

      await openSheet();
      typeAmount('20');
      const breakdown = await expectBreakdownReconciles('20');

      expect(breakdown).toEqual({ fee: 76, contracts: 1900, total: 1976 });
      expect(requestedAmounts()).toEqual(['20']);
    });

    it('reconciles the $1 minimum', async () => {
      // Two contracts at 50 cents and their fee would be $1.04, so the API
      // quotes one: $0.50 plus a $0.02 fee.
      stubFlatBook({ priceCents: 50 });

      await openSheet();
      typeAmount('1');
      const breakdown = await expectBreakdownReconciles('1');

      expect(breakdown).toEqual({ fee: 2, contracts: 50, total: 52 });
      expect(requestedAmounts()).toEqual(['1']);
    });

    it('reconciles a cent-sized fee to the cent', async () => {
      // $1.50 at 47 cents: three contracts for $1.41 and a $0.06 fee fit
      // the amount, so nothing is taken back.
      stubFlatBook({ priceCents: 47 });

      await openSheet();
      typeAmount('1.5');
      const breakdown = await expectBreakdownReconciles('1.5');

      expect(breakdown).toEqual({ fee: 6, contracts: 141, total: 147 });
    });
  });

  /** Drives a buy into its Commit: the Buy tap is the approval. */
  const buyOrder = async () => {
    await quoteOrder();
    fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.REVIEW));
  };

  it('renders the buy header outcome with askPrice odds and omits the swap icon', async () => {
    stubFetch(() => ({ body: makePreview() }));

    await openSheet();

    expect(
      screen.getByText('Buffalo Bills vs. Kansas City Chiefs'),
    ).toBeOnTheScreen();
    const outcomeLabel = screen.getByTestId(
      PredictOrderFlowTestIds.OUTCOME_LABEL,
    );
    expect(outcomeLabel).toHaveTextContent('Buffalo Bills at 53%', {
      exact: true,
    });
    expect(
      screen.queryByTestId('predict-order-flow-outcome-swap-icon'),
    ).not.toBeOnTheScreen();
    expect(StyleSheet.flatten(outcomeLabel.props.style)).toMatchObject({
      fontSize: 14,
      lineHeight: 22,
      fontFamily: 'Inter-SemiBold',
    });
  });

  it('updates the buy header odds from preview averagePrice to match Price details', async () => {
    stubFetch(() => ({ body: makePreview() }));

    await openSheet();
    await typeAndQuote('20');

    expect(
      screen.getByTestId(PredictOrderFlowTestIds.OUTCOME_LABEL),
    ).toHaveTextContent('Buffalo Bills at 46.5%', { exact: true });

    fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.TO_WIN));

    const details = within(
      screen.getByTestId(PredictOrderFlowTestIds.BREAKDOWN),
    );
    expect(
      details.getByText(
        '~41 shares at 46.5¢ each. Final amount may vary based on order book availability.',
      ),
    ).toBeOnTheScreen();
  });

  it('falls back to askPrice odds while re-quoting a changed amount', async () => {
    stubEchoingPreview();

    await openSheet();
    await typeAndQuote('20');
    expect(
      screen.getByTestId(PredictOrderFlowTestIds.OUTCOME_LABEL),
    ).toHaveTextContent('Buffalo Bills at 46.5%', { exact: true });

    replaceAmount('20', '50');

    expect(
      screen.getByTestId(PredictOrderFlowTestIds.OUTCOME_LABEL),
    ).toHaveTextContent('Buffalo Bills at 53%', { exact: true });
  });

  it('renders only the outcome label when askPrice and preview are absent', async () => {
    stubFetch(() => ({ body: makePreview() }));
    const BuyWithoutAskProbe = () => (
      <BuyOrderProbe outcome={{ ...orderOutcome, askPrice: undefined }} />
    );

    await openSheet(BuyWithoutAskProbe);

    expect(
      screen.getByTestId(PredictOrderFlowTestIds.OUTCOME_LABEL),
    ).toHaveTextContent('Buffalo Bills', { exact: true });
  });

  it('includes the threshold line in the buy outcome label for any caller', async () => {
    stubFetch(() => ({ body: makePreview() }));
    const thresholdEvent = makePredictNextPlayerPropsEvent();
    const thresholdMarket = thresholdEvent.markets.find(
      (market) => market.question === 'Rhamondre Stevenson: 40+',
    );
    if (!thresholdMarket) {
      throw new Error('Expected a threshold market in player-props fixture');
    }
    const thresholdOutcome = thresholdMarket.outcomes[0];
    const ThresholdBuyProbe = () => (
      <BuyOrderProbe
        event={thresholdEvent}
        market={thresholdMarket}
        outcome={thresholdOutcome}
      />
    );

    await openSheet(ThresholdBuyProbe);

    expect(
      screen.getByTestId(PredictOrderFlowTestIds.OUTCOME_LABEL),
    ).toHaveTextContent(/^Yes · Rhamondre Stevenson · 40\+/);
  });

  it('keeps the sign-in prompt visible instead of starting a quote when signed out', async () => {
    await openSheet(BuyProbe, { isSignedIn: false });

    expect(
      screen.queryByTestId(PredictOrderFlowTestIds.PAY_WITH),
    ).not.toBeOnTheScreen();
    expect(
      screen.queryByTestId(PredictOrderFlowTestIds.REVIEW),
    ).not.toBeOnTheScreen();

    typeAmount('20');

    await waitFor(() =>
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.AMOUNT_INPUT),
      ).toHaveTextContent('$20'),
    );
    // A pending quote replaces this prompt with a skeleton immediately,
    // before the debounced preview request reaches the network.
    expect(screen.getByText('Sign in to get a quote.')).toBeOnTheScreen();
    expect(
      screen.queryByTestId(PredictOrderFlowTestIds.PAY_WITH),
    ).not.toBeOnTheScreen();
    expect(
      screen.queryByTestId(PredictOrderFlowTestIds.REVIEW),
    ).not.toBeOnTheScreen();
    expect(
      screen.queryByTestId(PredictOrderFlowTestIds.REFRESH),
    ).not.toBeOnTheScreen();
  });

  it('shows the Predict balance and enables Buy after a quote when signed in', async () => {
    stubFetch(() => ({ body: makePreview() }));

    await openSheet();
    await typeAndQuote('20');
    expect(
      screen.getByTestId(PredictOrderFlowTestIds.REVIEW),
    ).toHaveTextContent('Buy');
    await waitFor(() =>
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.PAY_WITH),
      ).toHaveTextContent('Predict balance ($123.12)'),
    );
  });

  it('formats the Pay with balance with a thousands separator', async () => {
    stubBalance(undefined, '1000');
    stubFetch(() => ({ body: makePreview() }));

    await openSheet();

    await waitFor(() =>
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.PAY_WITH),
      ).toHaveTextContent('Predict balance ($1,000.00)'),
    );
  });

  it('lets the Pay with label truncate before clipping a wide balance amount', async () => {
    stubBalance(undefined, '123456789.12');
    stubFetch(() => ({ body: makePreview() }));

    await openSheet();

    await waitFor(() =>
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.PAY_WITH),
      ).toHaveTextContent('Predict balance ($123,456,789.12)'),
    );

    const payWith = within(
      screen.getByTestId(PredictOrderFlowTestIds.PAY_WITH),
    );
    const label = payWith.getByText(
      strings('predict_next.order_preview.predictions_balance'),
    );
    const amount = payWith.getByText(/\(\$123,456,789\.12\)/u);

    expect(label).toHaveProp('numberOfLines', 1);
    expect(StyleSheet.flatten(label.props.style)).toMatchObject({
      flexShrink: 1,
    });
    expect(StyleSheet.flatten(amount.props.style)).toMatchObject({
      flexShrink: 0,
    });
  });

  it('shows loading while the balance is pending', async () => {
    mockPredictNextMessenger(async (action: string) =>
      action === 'PredictPortfolioService:getBalance'
        ? new Promise(() => undefined)
        : Promise.resolve(undefined),
    );
    stubFetch(() => ({ body: makePreview() }));

    await openSheet();

    expect(
      screen.getByTestId(PredictOrderFlowTestIds.PAY_WITH),
    ).toHaveTextContent('Loading balance…', { exact: true });
  });

  it('offers Add funds before entering an amount with a zero balance', async () => {
    stubBalance(undefined, '0.00');
    await openSheet();

    await waitFor(() =>
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.PAY_WITH),
      ).toHaveTextContent('Predict balance ($0.00)'),
    );
    expect(screen.getByTestId(PredictOrderFlowTestIds.ADD_FUNDS)).toBeEnabled();
    expect(screen.getByTestId(PredictOrderFlowTestIds.REVIEW)).toBeDisabled();
  });

  it('retries an unavailable balance and restores Max when it loads', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    announce.mockClear();
    mockPredictNextMessenger(async (action: string) => {
      if (action === 'PredictPortfolioService:getBalance') {
        throw new Error('Balance unavailable');
      }
      return undefined;
    });
    await openSheet();
    await waitFor(() =>
      expect(screen.getByText('Balance unavailable')).toHaveProp(
        'accessibilityRole',
        'alert',
      ),
    );
    expect(
      screen.getByTestId(PredictOrderFlowTestIds.QUICK_AMOUNT('max')),
    ).toBeDisabled();

    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith('Balance unavailable. Try again.');
    stubBalance(undefined, '6.70');
    fireEvent.press(screen.getByText('Try again'));

    await waitFor(() =>
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.PAY_WITH),
      ).toHaveTextContent('Predict balance ($6.70)'),
    );
    expect(
      screen.getByTestId(PredictOrderFlowTestIds.QUICK_AMOUNT('max')),
    ).toBeEnabled();
  });

  it.each(['', 'invalid', 'Infinity'])(
    'treats an invalid balance of "%s" as unavailable',
    async (available) => {
      stubBalance(undefined, available);
      await openSheet();

      await screen.findByText('Balance unavailable');
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.QUICK_AMOUNT('max')),
      ).toBeDisabled();
      mockPredictNextMessenger(async (action: string) =>
        action === 'PredictPortfolioService:getBalance'
          ? new Promise(() => undefined)
          : Promise.resolve(undefined),
      );
      fireEvent.press(screen.getByText('Try again'));
      await screen.findByText('Loading balance…');
      expect(screen.queryByText('Try again')).toBeNull();
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.QUICK_AMOUNT('max')),
      ).toBeDisabled();
    },
  );

  it('refreshes a low balance without changing the amount or waiting for cache expiry', async () => {
    stubBalance(undefined, '6.70');
    stubFetch(() => ({ body: makePreview() }));
    await openSheet();
    await waitFor(() =>
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.PAY_WITH),
      ).toHaveTextContent('Predict balance ($6.70)'),
    );
    typeAmount('20');
    await awaitQuote();
    expect(screen.getByTestId(PredictOrderFlowTestIds.REVIEW)).toBeDisabled();

    stubBalance(undefined, '20.00');
    fireEvent.press(screen.getByText('Refresh balance'));

    await expectQuoteEnabled();
    expect(
      screen.getByTestId(PredictOrderFlowTestIds.PAY_WITH),
    ).toHaveTextContent('Predict balance ($20.00)');
    expect(screen.queryByTestId(PredictOrderFlowTestIds.ADD_FUNDS)).toBeNull();
  });

  it('blocks an above-balance Buy before and after a successful quote', async () => {
    stubBalance(undefined, '6.70');
    stubFetch(() => ({ body: makePreview() }));
    await openSheet();
    await waitFor(() =>
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.PAY_WITH),
      ).toHaveTextContent('Predict balance ($6.70)'),
    );

    typeAmount('20');
    expect(screen.getByTestId(PredictOrderFlowTestIds.ADD_FUNDS)).toBeEnabled();
    await awaitQuote();

    expect(screen.getByTestId(PredictOrderFlowTestIds.REVIEW)).toBeDisabled();
    expect(
      screen.getByTestId(PredictOrderFlowTestIds.REVIEW),
    ).toHaveTextContent('Not enough balance');

    stubFetch(() => ({
      body: {
        ...(quoteFlatBook('6.70', { priceCents: 50, balance: '6.70' })
          .body as Record<string, unknown>),
        previewId: 'bbbbbbbb-1111-4222-8333-444455556666',
      },
    }));
    replaceAmount('20', '6.70');
    await awaitQuote();
    await expectQuoteEnabled();
    expect(screen.queryByTestId(PredictOrderFlowTestIds.ADD_FUNDS)).toBeNull();
    expect(
      screen.getByTestId(PredictOrderFlowTestIds.REVIEW),
    ).toHaveTextContent('Buy');
  });

  it('shows no Total row and labels the primary action Buy', async () => {
    stubFetch(() => ({ body: makePreview() }));

    await openSheet();
    await typeAndQuote('20');

    expect(
      screen.getByTestId(PredictOrderFlowTestIds.REVIEW),
    ).toHaveTextContent('Buy', { exact: true });
    expect(screen.queryByText('Total')).toBeNull();
    expect(screen.queryByText('Review order')).toBeNull();
  });

  it('renders To win with the info icon and opens Price details when pressed', async () => {
    stubFetch(() => ({ body: makePreview() }));

    await openSheet();
    const toWin = screen.getByTestId(PredictOrderFlowTestIds.TO_WIN);
    expect(toWin).toHaveTextContent('To win $0.00');
    expect(
      within(toWin).getByTestId(PredictOrderFlowTestIds.TO_WIN_INFO_ICON),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId('predict-order-flow-to-win-underline'),
    ).toBeNull();

    await typeAndQuote('20');
    expect(
      screen.getByTestId(PredictOrderFlowTestIds.TO_WIN),
    ).toHaveTextContent('To win $41.00');
    expect(
      screen.queryByTestId(PredictOrderFlowTestIds.BREAKDOWN),
    ).not.toBeOnTheScreen();

    fireEvent.press(
      screen.getByTestId(PredictOrderFlowTestIds.TO_WIN_INFO_ICON),
    );

    const breakdown = screen.getByTestId(PredictOrderFlowTestIds.BREAKDOWN);
    expect(breakdown).toBeOnTheScreen();
    const details = within(breakdown);
    expect(
      details.getByTestId(PredictOrderFlowTestIds.BREAKDOWN_HEADER_BAR),
    ).toHaveStyle({ minHeight: 64 });
    expect(
      details.getByTestId(PredictOrderFlowTestIds.BREAKDOWN_HEADER),
    ).toHaveTextContent('Price details');
    expect(
      details.getByTestId(PredictOrderFlowTestIds.BREAKDOWN_CLOSE),
    ).toBeOnTheScreen();

    expect(details.getByText('Prediction order')).toBeOnTheScreen();
    expect(
      details.getByText(
        '~41 shares at 46.5¢ each. Final amount may vary based on order book availability.',
      ),
    ).toBeOnTheScreen();
    expect(
      details.getByTestId(PredictOrderFlowTestIds.DETAILS_ORDER_AMOUNT),
    ).toHaveTextContent('$19.07');

    expect(details.getByText('MetaMask fee')).toBeOnTheScreen();
    expect(
      details.getByText('Service fee for processing this prediction'),
    ).toBeOnTheScreen();
    expect(
      details.getByTestId(PredictOrderFlowTestIds.DETAILS_METAMASK_FEE),
    ).toHaveTextContent('$0.41');

    expect(details.getByText('Exchange fee')).toBeOnTheScreen();
    expect(
      details.getByText('Fee paid to the exchange or market'),
    ).toBeOnTheScreen();
    expect(
      details.getByTestId(PredictOrderFlowTestIds.DETAILS_EXCHANGE_FEE),
    ).toHaveTextContent('$0.41');

    expect(details.getByText('Total')).toBeOnTheScreen();
    expect(
      details.getByTestId(PredictOrderFlowTestIds.DETAILS_TOTAL),
    ).toHaveTextContent('$19.89');
    expect(
      details.getByTestId(PredictOrderFlowTestIds.DETAILS_PARTIAL_FILL_NOTE),
    ).toHaveTextContent(
      'Prices shown assume your order is fully filled. Actual amounts may vary if the order is only partially filled.',
    );

    expect(details.queryByText('Deposit fee')).toBeNull();

    fireEvent.press(
      details.getByTestId(PredictOrderFlowTestIds.BREAKDOWN_CLOSE),
    );
    await waitFor(() =>
      expect(
        screen.queryByTestId(PredictOrderFlowTestIds.BREAKDOWN),
      ).not.toBeOnTheScreen(),
    );
    expect(screen.getByTestId(PredictOrderFlowTestIds.SHEET)).toBeOnTheScreen();
  });

  it('keeps To win inert until a quote exists', async () => {
    stubEchoingPreview();

    await openSheet();
    fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.TO_WIN));
    expect(
      screen.queryByTestId(PredictOrderFlowTestIds.BREAKDOWN),
    ).not.toBeOnTheScreen();

    await typeAndQuote('20');
    replaceAmount('20', '50');
    // While the changed amount re-quotes, the line is a skeleton.
    expect(screen.queryByTestId(PredictOrderFlowTestIds.TO_WIN)).toBeNull();
  });

  it('keeps the signed maximum cost off the buy sheet', async () => {
    stubFetch(() => ({ body: makePreview() }));

    await quoteOrder();

    expect(
      screen.queryByText(strings('predict_next.order_preview.max_cost')),
    ).not.toBeOnTheScreen();
    expect(
      screen.queryByTestId(PredictOrderFlowTestIds.MAX_COST),
    ).not.toBeOnTheScreen();
  });

  it('shows the signed maximum cost in Price details before Buy is tapped', async () => {
    stubFetch(() => ({ body: makePreview() }));
    const service = Engine.context.PredictOrderService;
    const review = service.reviewPreview.bind(service);
    jest
      .spyOn(service, 'reviewPreview')
      .mockImplementation(async (venueId, previewId) => ({
        ...(await review(venueId, previewId)),
        maxCost: '19.95',
      }));

    await quoteOrder();

    fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.TO_WIN));
    const details = within(
      screen.getByTestId(PredictOrderFlowTestIds.BREAKDOWN),
    );
    expect(
      details.getByText(strings('predict_next.order_preview.max_cost')),
    ).toBeOnTheScreen();
    expect(
      details.getByTestId(PredictOrderFlowTestIds.MAX_COST),
    ).toHaveTextContent('$19.95');
    expect(
      details.getByTestId(PredictOrderFlowTestIds.DETAILS_TOTAL),
    ).toHaveTextContent('$19.89');
    expect(screen.getByTestId(PredictOrderFlowTestIds.REVIEW)).toBeEnabled();
    expect(commitCalls()).toHaveLength(0);
  });

  it('keeps Buy disabled until the phone has checked what it would sign', async () => {
    stubFetch(() => ({ body: makePreview() }));
    const service = Engine.context.PredictOrderService;
    const review = service.reviewPreview.bind(service);
    let releaseReview: () => void = () => undefined;
    const reviewGate = new Promise<void>((resolve) => {
      releaseReview = resolve;
    });
    jest
      .spyOn(service, 'reviewPreview')
      .mockImplementation(async (venueId, previewId) => {
        await reviewGate;
        return review(venueId, previewId);
      });

    await openSheet();
    typeAmount('20');
    await awaitQuote();
    await waitFor(() =>
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.TO_WIN),
      ).toHaveTextContent('To win $41.00'),
    );

    expect(screen.getByTestId(PredictOrderFlowTestIds.REVIEW)).toBeDisabled();
    fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.TO_WIN));
    const details = within(
      screen.getByTestId(PredictOrderFlowTestIds.BREAKDOWN),
    );
    expect(
      details.getByTestId(PredictOrderFlowTestIds.MAX_COST),
    ).toHaveTextContent('—');
    fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.REVIEW));

    await act(async () => releaseReview());
    await waitFor(() =>
      expect(screen.getByTestId(PredictOrderFlowTestIds.REVIEW)).toBeEnabled(),
    );
    expect(
      details.getByTestId(PredictOrderFlowTestIds.MAX_COST),
    ).toHaveTextContent('$19.89');
    expect(commitCalls()).toHaveLength(0);
  });

  it('ignores a replaced preview review that lands after the next quote settles', async () => {
    const previewIdA = 'aaaaaaaa-1111-4222-8333-444455556666';
    const previewIdB = 'bbbbbbbb-1111-4222-8333-444455556666';
    stubFetch(
      (_url, init) => {
        const { amount } = JSON.parse(init?.body as string) as {
          amount: string;
        };
        const reply = quoteFlatBook(amount, {
          priceCents: 50,
          balance: '123.12',
        });
        return {
          ...reply,
          body: {
            ...(reply.body as Record<string, unknown>),
            previewId: amount === '20' ? previewIdA : previewIdB,
          },
        };
      },
      { commit: () => ({ body: makeReceipt({ previewId: previewIdB }) }) },
    );
    const service = Engine.context.PredictOrderService;
    const review = service.reviewPreview.bind(service);
    const releases = new Map<string, () => void>();
    const reviewPromises = new Map<string, Promise<unknown>>();
    jest
      .spyOn(service, 'reviewPreview')
      .mockImplementation(async (venueId, previewId) => {
        const run = async () => {
          await new Promise<void>((resolve) => {
            releases.set(previewId, resolve);
          });
          return review(venueId, previewId);
        };
        const promise = run();
        reviewPromises.set(previewId, promise);
        return promise;
      });
    const commit = jest.spyOn(service, 'commitPreview');

    await openSheet();
    typeAmount('20');
    await awaitQuote();
    expect(releases.has(previewIdA)).toBe(true);

    replaceAmount('20', '10');
    await awaitQuote();
    expect(releases.has(previewIdB)).toBe(true);

    await act(async () => {
      releases.get(previewIdB)?.();
      await reviewPromises.get(previewIdB);
    });
    await waitFor(() =>
      expect(screen.getByTestId(PredictOrderFlowTestIds.REVIEW)).toBeEnabled(),
    );
    fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.TO_WIN));
    const details = within(
      screen.getByTestId(PredictOrderFlowTestIds.BREAKDOWN),
    );
    expect(
      details.getByTestId(PredictOrderFlowTestIds.MAX_COST),
    ).toHaveTextContent('$9.88');

    await act(async () => {
      releases.get(previewIdA)?.();
      await reviewPromises.get(previewIdA);
    });

    expect(
      details.getByTestId(PredictOrderFlowTestIds.MAX_COST),
    ).toHaveTextContent('$9.88');
    expect(screen.getByTestId(PredictOrderFlowTestIds.REVIEW)).toBeEnabled();

    fireEvent.press(
      details.getByTestId(PredictOrderFlowTestIds.BREAKDOWN_CLOSE),
    );
    await waitFor(() =>
      expect(
        screen.queryByTestId(PredictOrderFlowTestIds.BREAKDOWN),
      ).not.toBeOnTheScreen(),
    );

    fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.REVIEW));
    await screen.findByTestId(PredictOrderFlowTestIds.RECEIPT_FILLED);

    expect(commit).toHaveBeenCalledTimes(1);
    expect(commit).toHaveBeenCalledWith(KALSHI_VENUE_ID, previewIdB, {
      kind: 'user-approved',
    });
  });

  it('keeps Buy disabled with the reason when the signing profile refuses the quote', async () => {
    // One contract at the 99¢ limit plus the fee ceiling costs more than the
    // $1 entered, so the phone has no order it may sign.
    let quotes = 0;
    stubFetch(() => {
      quotes += 1;
      return {
        body: makePreview(
          quotes === 1
            ? { requestedAmount: '1.00', limitPrice: '0.99' }
            : {
                previewId: 'cccccccc-1111-4222-8333-444455556666',
                requestedAmount: '1.00',
                orderAmount: '0.50',
                estimatedContracts: 1,
                averagePrice: '0.50',
                limitPrice: '0.50',
                fee: '0.02',
                feeBreakdown: [
                  { source: 'venue', amount: '0.01' },
                  { source: 'metamask', amount: '0.01' },
                ],
                totalDebit: '0.52',
                potentialPayout: '1.00',
                potentialProfit: '0.48',
              },
        ),
      };
    });

    await openSheet();
    typeAmount('1');

    await awaitQuote();
    expect(screen.getByTestId(PredictOrderFlowTestIds.ERROR)).toHaveTextContent(
      'A quote is unavailable right now.',
    );
    expect(screen.queryByTestId(PredictOrderFlowTestIds.REVIEW)).toBeNull();
    expect(
      screen.getByTestId(PredictOrderFlowTestIds.REFRESH),
    ).toBeOnTheScreen();
    fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.TO_WIN));
    const details = within(
      screen.getByTestId(PredictOrderFlowTestIds.BREAKDOWN),
    );
    expect(
      details.getByTestId(PredictOrderFlowTestIds.MAX_COST),
    ).toHaveTextContent('—');
    fireEvent.press(
      details.getByTestId(PredictOrderFlowTestIds.BREAKDOWN_CLOSE),
    );
    await waitFor(() =>
      expect(
        screen.queryByTestId(PredictOrderFlowTestIds.BREAKDOWN),
      ).not.toBeOnTheScreen(),
    );
    expect(commitCalls()).toHaveLength(0);

    fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.REFRESH));
    await awaitQuote();
    await expectQuoteEnabled();
    expect(screen.queryByTestId(PredictOrderFlowTestIds.ERROR)).toBeNull();
    expect(previewCalls()).toHaveLength(2);
    expect(commitCalls()).toHaveLength(0);
  });

  it('sends the exact intent with the authenticated request', async () => {
    stubFetch(() => ({ body: makePreview() }));

    await openSheet();
    await typeAndQuote('20');

    const calls = previewCalls();
    expect(calls).toHaveLength(1);
    expect(calls[0]?.body).toEqual({
      marketId: 'KXTEST-26-A',
      side: 'yes',
      amount: '20',
      allowFractionalContracts: true,
      // Phone-generated per quote; the preview stores it as `client_order_id`.
      idempotencyKey: expect.any(String),
    });
  });

  it('keeps the Review control disabled until a live quote arrives', async () => {
    stubFetch(() => ({ body: makePreview() }));

    await openSheet();
    typeAmount('20');

    expect(screen.getByTestId(PredictOrderFlowTestIds.REVIEW)).toBeDisabled();

    await awaitQuote();
    await expectQuoteEnabled();
  });

  it('re-quotes and discards the old preview when the amount changes', async () => {
    stubEchoingPreview();

    await openSheet();
    await typeAndQuote('20');
    expect(previewCalls()).toHaveLength(1);

    replaceAmount('20', '50');
    expect(
      screen.getByTestId(PredictOrderFlowTestIds.AMOUNT_INPUT),
    ).toHaveTextContent('$50');
    expect(screen.queryByTestId(PredictOrderFlowTestIds.TO_WIN)).toBeNull();

    await awaitQuote();
    expect(previewCalls()).toHaveLength(2);
  });

  it('keeps Review disabled while a fresh quote loads for the changed amount', async () => {
    stubEchoingPreview();

    await openSheet();
    await typeAndQuote('20');

    replaceAmount('20', '50');
    expect(screen.getByTestId(PredictOrderFlowTestIds.REVIEW)).toBeDisabled();

    await awaitQuote();
    await expectQuoteEnabled();
    expect(previewCalls()).toHaveLength(2);
  });

  it('discards an in-flight quote when the amount stops being quotable', async () => {
    let resolveQuote: (reply: FetchReply) => void = () => undefined;
    fetchMock.mockImplementation(
      async () =>
        new Promise<Response>((resolve) => {
          // The response is held until the test releases it, so this counts
          // the request itself: the quote is on the wire.
          noteQuoteRequested();
          resolveQuote = (reply) =>
            resolve({
              ok: true,
              status: 200,
              json: async () => reply.body,
            } as Response);
        }),
    );

    await openSheet();
    typeAmount('20');
    // The first quote must be on the wire before the amount changes, so the
    // discard below has an in-flight quote to drop.
    await awaitNextQuoteRequested();
    expect(previewCalls()).toHaveLength(1);
    replaceAmount('20', '0.50');
    await act(async () => {
      resolveQuote({ body: makePreview() });
    });

    expect(previewCalls()).toHaveLength(1);
    expect(
      screen.getByTestId(PredictOrderFlowTestIds.TO_WIN),
    ).toHaveTextContent('To win $0.00');
    expect(screen.getByTestId(PredictOrderFlowTestIds.REVIEW)).toBeDisabled();
    expect(screen.getByText(/Enter at least \$1/)).toBeOnTheScreen();
  });

  it('canonicalizes the amount before quoting: no leading zeros reach the API', async () => {
    stubEchoingPreview();

    await openSheet();
    await typeAndQuote('05');
    expect(previewCalls()[0]?.body).toEqual({
      marketId: 'KXTEST-26-A',
      side: 'yes',
      amount: '5',
      allowFractionalContracts: true,
      idempotencyKey: expect.any(String),
    });
  });

  it('treats partial input as typing, not as a minimum error', async () => {
    stubEchoingPreview();

    await openSheet();
    typeAmount('1.');

    expect(screen.queryByText(/Enter at least \$1/)).toBeNull();
    expect(previewCalls()).toHaveLength(0);
  });

  describe('quick amounts', () => {
    const pressQuickAmount = (key: string) =>
      fireEvent.press(
        screen.getByTestId(PredictOrderFlowTestIds.QUICK_AMOUNT(key)),
      );

    /** Opens the sheet and waits for the balance to enable the chips. */
    const openSheetWithBalance = async () => {
      await openSheet();
      await waitFor(
        () =>
          expect(
            screen.getByTestId(PredictOrderFlowTestIds.QUICK_AMOUNT('max')),
          ).toBeEnabled(),
        SHEET_LOAD,
      );
    };

    it('renders $10, $25, $50 and Max, and no percentage or additive chips', async () => {
      stubEchoingPreview();

      await openSheetWithBalance();

      for (const label of ['$10', '$25', '$50', 'Max']) {
        expect(screen.getByText(label)).toBeOnTheScreen();
      }
      for (const label of ['25%', '50%', '75%', '+5', '+10', '+50', '+100']) {
        expect(screen.queryByText(label)).toBeNull();
      }
    });

    it('sets the amount to the dollar value of the chip instead of adding to it', async () => {
      // $10 at 50 cents: 20 contracts and their 40 cent fee would debit
      // $10.40, so the API quotes 19 contracts, paying $19.00.
      stubFlatBook({ priceCents: 50 });

      await openSheetWithBalance();
      pressQuickAmount('25');
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.AMOUNT_INPUT),
      ).toHaveTextContent('$25', { exact: true });
      pressQuickAmount('50');
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.AMOUNT_INPUT),
      ).toHaveTextContent('$50', { exact: true });
      pressQuickAmount('10');
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.AMOUNT_INPUT),
      ).toHaveTextContent('$10', { exact: true });

      await awaitQuote();
      await expectQuoteEnabled();
      expect(previewCalls()).toHaveLength(1);
      expect(previewCalls()[0]?.body).toEqual({
        marketId: 'KXTEST-26-A',
        side: 'yes',
        amount: '10',
        allowFractionalContracts: true,
        idempotencyKey: expect.any(String),
      });
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.TO_WIN),
      ).toHaveTextContent('To win $19.00');
    });

    it('replaces a typed amount and re-quotes', async () => {
      stubEchoingPreview();

      await openSheetWithBalance();
      typeAmount('5');
      await awaitQuote();
      expect(previewCalls()).toHaveLength(1);

      pressQuickAmount('25');
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.AMOUNT_INPUT),
      ).toHaveTextContent('$25', { exact: true });
      await awaitQuote();
      expect(previewCalls()).toHaveLength(2);
      expect(previewCalls()[1]?.body).toEqual({
        marketId: 'KXTEST-26-A',
        side: 'yes',
        amount: '25',
        allowFractionalContracts: true,
        idempotencyKey: expect.any(String),
      });
    });

    it('sets Max to the whole balance and quotes a debit within it, fee included', async () => {
      // The reviewer's case: $123.12 at 50 cents. The amount buys 246
      // contracts whose $4.92 fee would make a $127.92 debit, so the API
      // quotes 236 contracts for $118.00 plus a $4.72 fee.
      stubFlatBook({ priceCents: 50, balance: '123.12' });

      await openSheetWithBalance();
      pressQuickAmount('max');
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.AMOUNT_INPUT),
      ).toHaveTextContent('$123.12');
      const breakdown = await expectBreakdownReconciles('123.12');

      expect(breakdown).toEqual({ fee: 472, contracts: 11800, total: 12272 });
      expect(requestedAmounts()).toEqual(['123.12']);
    });

    it('renders a Max rejected with insufficient_balance once, with a Refresh, and never loops', async () => {
      // Defensive: the balance can drop between the read behind Max and the
      // quote. The API then answers with its real 422, which carries no fee.
      stubBalance(undefined, '123.12');
      stubFetch(() => ({
        status: 422,
        body: {
          code: 'insufficient_balance',
          message: 'Estimated total debit exceeds the available balance.',
        },
      }));

      await openSheetWithBalance();
      pressQuickAmount('max');
      await awaitQuote();
      expect(
        screen.getByText('Not enough balance for this order.'),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.REFRESH),
      ).toBeOnTheScreen();
      expect(screen.queryByTestId(PredictOrderFlowTestIds.REVIEW)).toBeNull();
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.AMOUNT_INPUT),
      ).toHaveTextContent('$123.12');

      // Nothing re-requests on its own, and pressing Max again keeps the
      // same amount without another request. The zero-delay flush drains
      // any pending one-shot chains before the negative assertion.
      pressQuickAmount('max');
      await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
      expect(requestedAmounts()).toEqual(['123.12']);

      // Refresh asks once more for the same amount, never a smaller one.
      fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.REFRESH));
      await awaitQuote();
      expect(requestedAmounts()).toEqual(['123.12', '123.12']);
      await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
      expect(requestedAmounts()).toEqual(['123.12', '123.12']);
    });

    it('reads the Feeds once when quotes are refused because an Up/Down window closed, however often the amount changes', async () => {
      const queryClient = createComponentViewQueryClient();
      const [windowEvent] = parsePredictFeed(cryptoUpDownLiveFeed).events;
      queryClient.setQueryData(
        ['PredictMarketDataService:getFeed', KALSHI_VENUE_ID, 'live-feed', {}],
        { pages: [{ events: [{ ...windowEvent, id: orderEvent.id }] }] },
      );
      const invalidate = jest.spyOn(queryClient, 'invalidateQueries');
      stubBalance(undefined, '123.12');
      stubFetch(() => ({
        status: 409,
        body: { code: 'market_not_tradeable', message: 'The market closed.' },
      }));

      renderPredictOrderFlow(BuyProbe, {
        remoteFeatureFlags: {
          predictTradingEnabled: {
            enabled: true,
            featureVersion: '1.0.0',
            minimumVersion: '0.0.1',
          },
          predictConfig: {
            enabled: true,
            venues: {
              polymarket: { enabled: false },
              kalshi: { enabled: true },
            },
            venueSelection: { enabled: false },
          },
        },
        queryClient,
      });
      fireEvent.press(screen.getByTestId(PROBE_BUTTON));
      await screen.findByTestId(PredictOrderFlowTestIds.SHEET, {}, SHEET_LOAD);
      await waitFor(
        () =>
          expect(
            screen.getByTestId(PredictOrderFlowTestIds.QUICK_AMOUNT('max')),
          ).toBeEnabled(),
        SHEET_LOAD,
      );

      pressQuickAmount('max');
      await screen.findByTestId(
        PredictOrderFlowTestIds.REFRESH,
        {},
        SHEET_LOAD,
      );
      expect(invalidate).toHaveBeenCalledTimes(1);

      // Another amount is another quote, refused again: no second read.
      pressQuickAmount('50');
      await waitFor(
        () => expect(requestedAmounts().length).toBeGreaterThan(1),
        SHEET_LOAD,
      );
      await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
      expect(invalidate).toHaveBeenCalledTimes(1);
    });

    it('keeps Max at the whole balance on a balance just above the minimum', async () => {
      // $1.02 at 50 cents: two contracts and their fee would be $1.04, so
      // the API quotes one. The amount stays $1.02: never below the $1
      // minimum and never negative.
      stubFlatBook({ priceCents: 50, balance: '1.02' });

      await openSheetWithBalance();
      pressQuickAmount('max');
      const breakdown = await expectBreakdownReconciles('1.02');

      expect(breakdown).toEqual({ fee: 2, contracts: 50, total: 52 });
      expect(requestedAmounts()).toEqual(['1.02']);
    });

    it('keeps the dollar chips enabled on a balance below them, and disables Max below the minimum', async () => {
      stubBalance(undefined, '0.50');
      stubEchoingPreview();

      await openSheet();
      await waitFor(
        () =>
          expect(
            screen.getByTestId(PredictOrderFlowTestIds.PAY_WITH),
          ).toHaveTextContent('Predict balance ($0.50)'),
        SHEET_LOAD,
      );

      for (const key of ['10', '25', '50']) {
        expect(
          screen.getByTestId(PredictOrderFlowTestIds.QUICK_AMOUNT(key)),
        ).toBeEnabled();
      }
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.QUICK_AMOUNT('max')),
      ).toBeDisabled();
    });

    it('keeps the dollar chips enabled while the balance is unknown, and disables Max', async () => {
      mockPredictNextMessenger(async (action: string) =>
        action === 'PredictPortfolioService:getBalance'
          ? new Promise(() => undefined)
          : Promise.resolve(undefined),
      );
      stubEchoingPreview();

      await openSheet();

      for (const key of ['10', '25', '50']) {
        expect(
          screen.getByTestId(PredictOrderFlowTestIds.QUICK_AMOUNT(key)),
        ).toBeEnabled();
      }
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.QUICK_AMOUNT('max')),
      ).toBeDisabled();
    });

    it('sets a dollar chip amount while the balance is unknown', async () => {
      mockPredictNextMessenger(async (action: string) =>
        action === 'PredictPortfolioService:getBalance'
          ? new Promise(() => undefined)
          : Promise.resolve(undefined),
      );
      stubEchoingPreview();
      await openSheet();

      pressQuickAmount('25');

      expect(
        screen.getByTestId(PredictOrderFlowTestIds.AMOUNT_INPUT),
      ).toHaveTextContent('$25', { exact: true });
    });
  });

  it('enters the amount on the in-sheet keypad', async () => {
    stubEchoingPreview();

    await openSheet();
    fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.AMOUNT_INPUT));
    expect(
      screen.getByTestId(PredictOrderFlowTestIds.KEYPAD),
    ).toBeOnTheScreen();

    expect(
      screen.getByTestId(PredictOrderFlowTestIds.AMOUNT_INPUT),
    ).toHaveTextContent('$0');
  });

  it('puts the period and backspace keys on the same filled tile as the digits', async () => {
    stubEchoingPreview();

    await openSheet();
    fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.AMOUNT_INPUT));

    const background = (key: string) =>
      StyleSheet.flatten(
        screen.getByTestId(PredictOrderFlowTestIds.KEYPAD_KEY(key)).props.style,
      ).backgroundColor;
    expect(background('1')).toBeDefined();
    expect(background('.')).toBe(background('1'));
    expect(background('delete')).toBe(background('1'));
  });

  it('refuses to quote below the minimum amount', async () => {
    stubFetch(() => ({ body: makePreview() }));

    await openSheet();
    typeAmount('0.50');
    // The minimum-amount error is the observable outcome of the typed value;
    // a zero-delay flush drains pending chains before asserting that no
    // quote was requested.
    await screen.findByText(/Enter at least \$1/);
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));

    expect(previewCalls()).toHaveLength(0);
  });

  it('marks an expired preview, refuses approval, and refreshes', async () => {
    // The first quote is already expired when it is served, so the sheet
    // reaches the expired state on the quote's own resolution rather than
    // on a wall-clock expiry timer. The refresh returns a valid quote.
    stubFetch(() => ({
      body: makePreview({
        expiresAt: new Date(
          previewCalls().length === 1 ? Date.now() - 1000 : Date.now() + 60_000,
        ).toISOString(),
      }),
    }));

    await openSheet();
    typeAmount('20');

    await awaitQuote();
    expect(
      screen.getByTestId(PredictOrderFlowTestIds.EXPIRED),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(PredictOrderFlowTestIds.REFRESH),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId(PredictOrderFlowTestIds.REVIEW)).toBeNull();

    fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.REFRESH));
    await awaitQuote();
    expect(previewCalls()).toHaveLength(2);
  });

  it('renders a quote failure as a product state with a retry', async () => {
    stubFetch(() => ({
      status: 422,
      body: {
        code: 'insufficient_balance',
        message: 'Estimated total debit exceeds the available balance.',
      },
    }));

    await openSheet();
    typeAmount('20');

    await awaitQuote();
    expect(screen.getByTestId(PredictOrderFlowTestIds.ERROR)).toBeOnTheScreen();
    expect(
      screen.getByText('Not enough balance for this order.'),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(PredictOrderFlowTestIds.REFRESH),
    ).toBeOnTheScreen();
  });

  const pressBuyDuringRefresh = async (): Promise<void> => {
    stubFetch(() => ({ body: makePreview() }));
    await openSheet();
    await typeAndQuote('20');
    act(() => recordKalshiOnboardingRead(PREDICT_KALSHI_KEYRING_ID, 'reading'));
    const buy = screen.getByTestId(PredictOrderFlowTestIds.REVIEW);
    expect(buy).toBeEnabled();
    fireEvent.press(buy);
  };

  it('blocks a quoted Buy while the cached active status is refreshing', async () => {
    const commit = jest.spyOn(
      Engine.context.PredictOrderService,
      'commitPreview',
    );

    await pressBuyDuringRefresh();

    expect(commit).not.toHaveBeenCalled();
    expect(screen.getByTestId(PredictOrderFlowTestIds.SHEET)).toBeOnTheScreen();
  });

  it('keeps the amount and quote without submitting when the refresh confirms active', async () => {
    const commit = jest.spyOn(
      Engine.context.PredictOrderService,
      'commitPreview',
    );
    await pressBuyDuringRefresh();

    act(() =>
      recordKalshiOnboardingStatus(PREDICT_KALSHI_KEYRING_ID, 'active'),
    );

    expect(
      screen.getByTestId(PredictOrderFlowTestIds.AMOUNT_INPUT),
    ).toHaveTextContent('$20');
    expect(
      screen.getByTestId(PredictOrderFlowTestIds.TO_WIN),
    ).toHaveTextContent('To win $41.00');
    expect(screen.getByTestId(PredictOrderFlowTestIds.REVIEW)).toBeEnabled();
    expect(commit).not.toHaveBeenCalled();
  });

  it('routes to setup when the refresh reports approval without activation', async () => {
    await pressBuyDuringRefresh();

    act(() =>
      recordKalshiOnboardingStatus(PREDICT_KALSHI_KEYRING_ID, 'approved'),
    );

    const probe = await screen.findByTestId(
      getRouteParamsProbeTestId(Routes.PREDICT.ROOT),
    );
    expect(JSON.parse(probe.props.children).screen).toBe(
      PredictNextRoutes.KALSHI_ONBOARDING,
    );
    expect(commitCalls()).toHaveLength(0);
  });

  it('leaves the sheet for setup if the venue refuses a previously ready account', async () => {
    stubFetch(() => ({
      status: 403,
      body: { code: 'venue_account_not_enabled' },
    }));
    await openSheet();
    typeAmount('20');
    const probe = await screen.findByTestId(
      getRouteParamsProbeTestId(Routes.PREDICT.ROOT),
      {},
      SHEET_LOAD,
    );
    expect(JSON.parse(probe.props.children).screen).toBe(
      PredictNextRoutes.KALSHI_ONBOARDING,
    );
    expect(
      screen.queryByTestId(PredictOrderFlowTestIds.SHEET, {
        includeHiddenElements: true,
      }),
    ).toBeNull();
  });

  it('offers Add funds under an insufficient_balance quote when the Kalshi catalog includes deposit', async () => {
    stubFetch(() => ({
      status: 422,
      body: {
        code: 'insufficient_balance',
        message: 'Estimated total debit exceeds the available balance.',
      },
    }));
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    renderPredictOrderFlow(BuyProbe);
    fireEvent.press(screen.getByTestId(PROBE_BUTTON));
    await screen.findByTestId(PredictOrderFlowTestIds.SHEET, {}, SHEET_LOAD);
    typeAmount('20');
    await awaitQuote();
    expect(
      screen.getByTestId(PredictOrderFlowTestIds.ADD_FUNDS),
    ).toBeOnTheScreen();
    // Another amount refused the same way is the same attempt.
    replaceAmount('20', '25');
    await awaitQuote();
    expect(requestedAmounts()).toHaveLength(2);
    expect(
      screen.getByTestId(PredictOrderFlowTestIds.ADD_FUNDS),
    ).toBeOnTheScreen();

    const blocked = trackEvent.mock.calls.filter(
      ([event]) => event.name === MetaMetricsEvents.PREDICT_BLOCKED.category,
    );
    expect(blocked).toHaveLength(1);
    expect(blocked[0][0].properties).toMatchObject({
      venue: 'kalshi',
      predict_implementation: 'next',
      block_reason: 'insufficient_balance',
      error_code: 'INSUFFICIENT_BALANCE',
      attempted_action: 'buy',
      resolution_offered: 'deposit',
      predict_component: 'order_sheet',
    });

    fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.ADD_FUNDS));

    expect(
      await screen.findByTestId(`route-${Routes.PREDICT.ROOT}-params`),
    ).toHaveTextContent(
      JSON.stringify({
        screen: 'PredictNextDeposit',
        params: {
          venueId: 'kalshi',
          sourceSurface: 'order_insufficient_balance',
          payFallback: true,
        },
      }),
    );
    expect(screen.queryByTestId(PredictOrderFlowTestIds.SHEET)).toBeNull();
  });

  it('opens the MetaMask Pay deposit screen through the Predict root from Add funds for a production catalog', async () => {
    launchFixture = mockPayDepositLaunch('tx-order-deposit');
    stubFetch(() => ({
      status: 422,
      body: {
        code: 'insufficient_balance',
        message: 'Estimated total debit exceeds the available balance.',
      },
    }));
    renderPredictOrderFlow(BuyProbe);
    fireEvent.press(screen.getByTestId(PROBE_BUTTON));
    await screen.findByTestId(PredictOrderFlowTestIds.SHEET, {}, SHEET_LOAD);
    typeAmount('20');

    fireEvent.press(
      await screen.findByTestId(PredictOrderFlowTestIds.ADD_FUNDS),
    );

    await waitFor(() =>
      expect(
        screen.getByTestId(
          getRouteParamsProbeTestId(
            Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS,
          ),
        ),
      ).toHaveTextContent(JSON.stringify({ loader: 'customAmount' })),
    );
    await waitFor(() => {
      expect(
        Engine.context.TransactionController.addTransaction,
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          to: BASE_DEPOSIT_NETWORK.usdc.address,
          value: '0x0',
        }),
        expect.objectContaining({
          networkClientId: 'base-mainnet',
          type: 'predictKalshiDeposit',
        }),
      );
    });
    expect(screen.queryByTestId(PredictOrderFlowTestIds.SHEET)).toBeNull();
    launchFixture.expectSingleLaunch();
  });

  describe('buy setup in the Predict stack', () => {
    const renderAt = (
      entry: 'home' | 'event' | 'deeplink',
      account: Parameters<typeof withOrderAccount>[1],
    ): ReturnType<typeof renderPredictRoot> => {
      const orderReads = messengerCall.getMockImplementation();
      configurePredictNextFeeds({ details: [orderEvent] });
      const fixture = messengerCall.getMockImplementation();
      messengerCall.mockImplementation((action: string, ...args: unknown[]) => {
        if (action === 'PredictMarketDataService:getMarketHistory')
          return Promise.resolve({ points: [] });
        if (
          action === 'PredictMarketDataService:getVenueStatus' ||
          action === 'PredictPortfolioService:getBalance'
        )
          return orderReads?.(action, ...args);
        return fixture?.(action, ...args);
      });
      const link = resolvePredictLink(
        parsePredictLink({
          predictPath: '?venue=kalshi&event=event-1',
          origin: 'deeplink',
        }),
        { status: 'ready', implementation: 'next', venueId: KALSHI_VENUE_ID },
      );
      const state = withOrderAccount(
        initialStatePredict()
          .withRemoteFeatureFlags({ predictConfig: BOTH_VENUES_PREDICT_CONFIG })
          .withOverrides({
            engine: {
              backgroundState: {
                PredictVenueController: predictVenueState('kalshi'),
              },
            },
          }),
        account,
      );
      return renderPredictRoot({
        state,
        predictConfig: BOTH_VENUES_PREDICT_CONFIG,
        entryParams:
          entry === 'home'
            ? undefined
            : entry === 'deeplink'
              ? (link.navigation.params as Record<string, unknown>)
              : {
                  screen: PredictNextRoutes.EVENT,
                  params: {
                    eventId: orderEvent.id,
                    venueId: orderEvent.venueId,
                    titleSnapshot: orderEvent.title,
                  },
                },
      });
    };

    it('does not let a funded Home account bypass identity setup', async () => {
      const view = renderAt('home', {
        step: 'mfa',
        status: 'none',
        onboardingStatus: 'active',
      });
      await view.findByTestId(PredictHomeTestIds.BALANCE_AMOUNT);
      fireEvent.press(
        await view.findByTestId(PredictHomeTestIds.gameQuote('nfl-1', 'away')),
      );
      await view.findByTestId(KalshiOnboardingTestIds.CONTAINER);
      expect(view.queryByTestId(PredictOrderFlowTestIds.SHEET)).toBeNull();
    });

    it.each(['event', 'deeplink'] as const)(
      'shows pending review from a %s outcome',
      async (entry) => {
        const view = renderAt(entry, { step: 'decision', status: 'pending' });
        fireEvent.press(
          await view.findByTestId(
            MarketStandardCardTestIds.yesButton(orderMarket.id),
          ),
        );
        await view.findByText(strings('kyc.kyc_taking_longer.title'));
        expect(view.queryByTestId(PredictOrderFlowTestIds.SHEET)).toBeNull();
      },
    );

    it('does not reopen a cached market that closed during setup', async () => {
      jest
        .spyOn(KalshiOnboardingClient.prototype, 'getStatus')
        .mockResolvedValue({ state: 'active' });
      const view = renderAt('event', {
        step: 'decision',
        status: 'approved',
        canReadStatus: true,
      });
      const outcome = await view.findByTestId(
        MarketStandardCardTestIds.yesButton(orderMarket.id),
      );
      const fixture = messengerCall.getMockImplementation();
      if (!fixture) throw new Error('Expected the event fixture');
      const closedEvent = {
        ...orderEvent,
        title: 'Closed during setup',
        markets: [{ ...orderMarket, status: 'closed' }],
      } satisfies PredictEvent;
      const freshRead = jest.fn().mockResolvedValue(closedEvent);
      messengerCall.mockImplementation((action: string, ...args: unknown[]) =>
        action === 'PredictMarketDataService:getEvent'
          ? freshRead()
          : fixture(action, ...args),
      );
      try {
        fireEvent.press(outcome);

        await waitFor(() =>
          expect(
            view.getByTestId(PredictEventScreenTestIds.TITLE),
          ).toHaveTextContent(closedEvent.title),
        );
        expect(freshRead).toHaveBeenCalled();
        expect(messengerCall).toHaveBeenCalledWith(
          'PredictMarketDataService:invalidateQueries',
          {
            queryKey: marketDataQueries.getEvent(KALSHI_VENUE_ID, orderEvent.id)
              .queryKey,
            refetchType: 'none',
          },
          undefined,
        );
        expect(
          view.queryByTestId(PredictOrderFlowTestIds.SHEET),
        ).not.toBeOnTheScreen();
      } finally {
        messengerCall.mockImplementation(fixture);
      }
    });

    it('returns from pending review to the picked market after KYC and activation', async () => {
      jest
        .spyOn(KalshiOnboardingClient.prototype, 'getStatus')
        .mockResolvedValue({ state: 'active' });
      const view = renderAt('event', {
        step: 'decision',
        status: 'pending',
        canReadStatus: true,
      });
      fireEvent.press(
        await view.findByTestId(
          MarketStandardCardTestIds.yesButton(orderMarket.id),
        ),
      );
      await view.findByText(strings('kyc.kyc_taking_longer.title'));
      const engine = Engine as unknown as { state: Record<string, unknown> };
      const original = engine.state;
      try {
        act(() => {
          engine.state = {
            ...original,
            VendorOnboardingController: {
              vendors: {
                kalshi: { step: { id: 'decision' }, status: 'approved' },
              },
            },
          };
          view.store.dispatch(
            updateBgState({ key: 'VendorOnboardingController' }),
          );
        });
        await waitFor(() =>
          expect(
            view.getByTestId(PredictOrderFlowTestIds.OUTCOME_LABEL),
          ).toHaveTextContent(/Buffalo Bills/u),
        );
      } finally {
        engine.state = original;
      }
    });

    it('shows review while the activation read still reports pending KYC', async () => {
      jest
        .spyOn(KalshiOnboardingClient.prototype, 'getStatus')
        .mockResolvedValue({ state: 'kyc_pending' });
      const view = renderAt('event', {
        step: 'decision',
        status: 'approved',
        canReadStatus: true,
      });
      fireEvent.press(
        await view.findByTestId(
          MarketStandardCardTestIds.yesButton(orderMarket.id),
        ),
      );
      await view.findByText(strings('kyc.kyc_taking_longer.title'));
      expect(view.queryByTestId(PredictOrderFlowTestIds.SHEET)).toBeNull();
    });

    const openApprovedSetup = (): {
      view: ReturnType<typeof renderPredictRoot>;
      queryClient: ReturnType<typeof createComponentViewQueryClient>;
      status: jest.SpyInstance;
    } => {
      const status = jest
        .spyOn(KalshiOnboardingClient.prototype, 'getStatus')
        .mockResolvedValue({ state: 'approved' });
      const queryClient = createComponentViewQueryClient();
      const view = renderPredictRoot({
        queryClient,
        predictConfig: BOTH_VENUES_PREDICT_CONFIG,
        state: withOrderAccount(
          initialStatePredict()
            .withRemoteFeatureFlags({
              predictConfig: BOTH_VENUES_PREDICT_CONFIG,
            })
            .withOverrides({
              engine: {
                backgroundState: {
                  PredictVenueController: predictVenueState('kalshi'),
                },
              },
            }),
          {
            step: 'decision',
            status: 'approved',
            canReadStatus: true,
            onboardingStatus: 'approved',
          },
        ),
        entryParams: {
          screen: PredictNextRoutes.KALSHI_ONBOARDING,
          params: {
            returnTo: {
              venueId: KALSHI_VENUE_ID,
              eventId: orderEvent.id,
              titleSnapshot: orderEvent.title,
              marketId: orderMarket.id,
              side: 'yes',
            },
          },
        },
      });
      return { view, queryClient, status };
    };

    it('waits for the payout catalog before showing wallet activation', async () => {
      configurePredictNextCatalog('pending');
      const { view, queryClient, status } = openApprovedSetup();

      await waitFor(() => expect(status).toHaveBeenCalled());
      await view.findByTestId(KalshiOnboardingTestIds.LOADER);
      expect(
        view.queryByText(
          strings('predict_next.account_status_unavailable.description'),
        ),
      ).toBeNull();

      act(() => {
        queryClient.setQueryData(
          marketDataQueries.getVenueCatalog(KALSHI_VENUE_ID).queryKey,
          KALSHI_STATIC_VENUE_CATALOG,
        );
      });
      await view.findByTestId(KalshiWalletActivationTestIds.CARD);
    });

    it('retries the payout catalog without repeating the successful activation read', async () => {
      configurePredictNextCatalog(new Error('catalog unavailable'));
      const { view, status } = openApprovedSetup();
      const retry = await view.findByTestId(KalshiOnboardingTestIds.PRIMARY);

      resetPredictNextCatalog();
      fireEvent.press(retry);

      await view.findByTestId(KalshiWalletActivationTestIds.CARD);
      expect(status).toHaveBeenCalledTimes(1);
    });

    it('checks for activation elsewhere when there is no catalog retry', async () => {
      configurePredictNextCatalog({
        ...KALSHI_STATIC_VENUE_CATALOG,
        environment: undefined,
      });
      const { view, status } = openApprovedSetup();
      const retry = await view.findByText(
        strings('predict_next.account_status_unavailable.retry'),
      );

      fireEvent.press(retry);

      await waitFor(() => expect(status).toHaveBeenCalledTimes(2));
    });

    it('offers wallet activation rather than a betslip after approval', async () => {
      jest
        .spyOn(KalshiOnboardingClient.prototype, 'getStatus')
        .mockResolvedValue({ state: 'approved' });
      const view = renderAt('event', {
        step: 'decision',
        status: 'approved',
        canReadStatus: true,
      });
      fireEvent.press(
        await view.findByTestId(
          MarketStandardCardTestIds.yesButton(orderMarket.id),
        ),
      );
      await view.findByTestId(KalshiWalletActivationTestIds.CARD);
      expect(view.queryByTestId(PredictOrderFlowTestIds.SHEET)).toBeNull();
    });

    it('shows an unavailable status instead of a sheet when activation cannot be checked', async () => {
      const view = renderAt('event', { step: 'decision', status: 'approved' });
      fireEvent.press(
        await view.findByTestId(
          MarketStandardCardTestIds.yesButton(orderMarket.id),
        ),
      );
      await view.findByText(
        strings('predict_next.account_status_unavailable.description'),
      );
      expect(view.queryByTestId(PredictOrderFlowTestIds.SHEET)).toBeNull();
    });

    it('retries a failed status read and restores the selected outcome only after activation', async () => {
      const status = jest
        .spyOn(KalshiOnboardingClient.prototype, 'getStatus')
        .mockRejectedValueOnce(new Error('unavailable'))
        .mockResolvedValue({ state: 'active' });
      const view = renderAt('deeplink', {
        step: 'decision',
        status: 'approved',
        canReadStatus: true,
      });
      fireEvent.press(
        await view.findByTestId(
          MarketStandardCardTestIds.noButton(orderMarket.id),
        ),
      );
      const retry = await view.findByText(
        strings('predict_next.account_status_unavailable.retry'),
      );
      expect(view.queryByTestId(PredictOrderFlowTestIds.SHEET)).toBeNull();
      fireEvent.press(retry);
      await waitFor(() =>
        expect(
          view.getByTestId(PredictOrderFlowTestIds.OUTCOME_LABEL),
        ).toHaveTextContent('No at 58%'),
      );
      expect(status).toHaveBeenCalledTimes(2);
    });
  });

  it('keeps the visit entry through Add funds in the PredictNext stack', async () => {
    stubFetch(() => ({
      status: 422,
      body: {
        code: 'insufficient_balance',
        message: 'Estimated total debit exceeds the available balance.',
      },
    }));
    configurePredictNextFeeds();
    const shareLink = resolvePredictLink(
      parsePredictLink({
        predictPath: '?venue=kalshi&utm_source=user_shared',
        origin: 'deeplink',
      }),
      { status: 'ready', implementation: 'next', venueId: KALSHI_VENUE_ID },
    );
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    jest
      .spyOn(KalshiOnboardingClient.prototype, 'getStatus')
      .mockResolvedValue({ state: 'active' });
    const view = renderPredictRoot({
      predictConfig: BOTH_VENUES_PREDICT_CONFIG,
      state: withOrderAccount(
        initialStatePredict()
          .withRemoteFeatureFlags({ predictConfig: BOTH_VENUES_PREDICT_CONFIG })
          .withOverrides({
            engine: {
              backgroundState: {
                PredictVenueController: predictVenueState('kalshi'),
              },
            },
          }),
        {
          step: 'decision',
          status: 'approved',
          canReadStatus: true,
          onboardingStatus: 'active',
        },
      ),
      entryParams: shareLink.navigation.params as Record<string, unknown>,
    });
    const card = await view.findByTestId(
      PredictHomeTestIds.event('kalshi', 'nfl-1'),
      {},
      SHEET_LOAD,
    );
    fireEvent.press(
      within(card).getByTestId(PredictHomeTestIds.gameQuote('nfl-1', 'away')),
    );
    await view.findByTestId(PredictOrderFlowTestIds.SHEET, {}, SHEET_LOAD);
    typeAmount('20');
    await awaitQuote();
    fireEvent.press(view.getByTestId(PredictOrderFlowTestIds.ADD_FUNDS));
    fireEvent.press(
      await view.findByTestId(PredictDepositScreenTestIds.BACK, {}, SHEET_LOAD),
    );
    await view.findByTestId(PredictHomeTestIds.SEARCH);

    fireEvent.press(
      await view.findByTestId(PredictVenueSelectorTestIds.BUTTON),
    );
    await act(async () => {
      fireEvent.press(
        await view.findByTestId(
          PredictVenueSelectorTestIds.option('polymarket'),
        ),
      );
    });

    expect(trackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: MetaMetricsEvents.PREDICT_VENUE_SELECTION_CHANGED.category,
        properties: expect.objectContaining({
          selected_venue: 'polymarket',
          entry_point: 'deeplink',
          attribution_source: 'share',
          utm_source: 'user_shared',
        }),
      }),
    );
  });

  it('keeps Buy disabled instead of offering Refresh above balance without deposits', async () => {
    configurePredictNextCatalog({
      ...KALSHI_STATIC_VENUE_CATALOG,
      actions: ['buy', 'sell'],
    });
    stubBalance(undefined, '6.70');
    stubFetch(() => ({
      status: 422,
      body: { code: 'insufficient_balance', message: 'Insufficient balance' },
    }));
    await openSheet();
    typeAmount('20');
    await awaitQuote();

    expect(screen.getByTestId(PredictOrderFlowTestIds.ERROR)).toBeOnTheScreen();
    expect(screen.getByTestId(PredictOrderFlowTestIds.REVIEW)).toBeDisabled();
    expect(screen.queryByTestId(PredictOrderFlowTestIds.ADD_FUNDS)).toBeNull();
  });

  it('offers no Add funds under an insufficient_balance quote while the Kalshi catalog omits deposit', async () => {
    stubFetch(() => ({
      status: 422,
      body: {
        code: 'insufficient_balance',
        message: 'Estimated total debit exceeds the available balance.',
      },
    }));
    configurePredictNextCatalog({
      ...KALSHI_STATIC_VENUE_CATALOG,
      actions: ['buy', 'sell'],
    });

    await openSheet();
    typeAmount('20');

    await awaitQuote();
    expect(screen.getByTestId(PredictOrderFlowTestIds.ERROR)).toBeOnTheScreen();
    expect(screen.queryByTestId(PredictOrderFlowTestIds.ADD_FUNDS)).toBeNull();
  });

  it('commits the checked preview identity on a single Buy tap, with no approval step', async () => {
    stubFetch(() => ({ body: makePreview() }));
    const service = Engine.context.PredictOrderService;
    const commit = jest.spyOn(service, 'commitPreview');

    await quoteOrder();
    expect(commit).not.toHaveBeenCalled();
    fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.REVIEW));
    await screen.findByTestId(PredictOrderFlowTestIds.RECEIPT_FILLED);

    expect(commit).toHaveBeenCalledTimes(1);
    expect(commit).toHaveBeenCalledWith(
      KALSHI_VENUE_ID,
      'b3c2a1d0-1111-4222-8333-444455556666',
      { kind: 'user-approved' },
    );
    expect(commitCalls()).toHaveLength(1);
    expect(commitCalls()[0]?.body).toMatchObject({
      ticker: 'KXTEST-26-A',
      count: '41.00',
      price: '0.4651',
    });
  }, 30000);

  // At a 73¢ ask the API rounds the cost and each 1¢ per-contract fee
  // up to cents. The local signing cap instead rounds the sum once.
  it.each([
    ['1', '1.31', '0.96', '0.02', '0.04', '0.99'],
    ['10', '13.31', '9.72', '0.14', '0.28', '9.99'],
  ])(
    'quotes, signs and displays a fractional buy with $%s entered',
    async (amount, count, cost, feeComponent, fee, maxCost) => {
      const total = `${amount}.00`;
      stubFetch(
        () => ({
          body: makePreview({
            requestedAmount: total,
            orderAmount: cost,
            estimatedContracts: Number(count),
            averagePrice: '0.7300',
            limitPrice: '0.7300',
            fee,
            feeBreakdown: [
              { source: 'venue', amount: feeComponent },
              { source: 'metamask', amount: feeComponent },
            ],
            totalDebit: total,
            potentialPayout: count,
            potentialProfit: amount === '1' ? '0.31' : '3.31',
          }),
        }),
        {
          commit: () => ({
            body: makeReceipt({
              requestedMaxSpend: total,
              quotedContracts: Number(count),
              filledContracts: count,
              actualSpend: cost,
              averageFillPrice: '0.7300',
              fee,
              chargedFee: fee,
              actualDebit: total,
              payoutExposure: count,
            }),
          }),
        },
      );

      await openSheet();
      await typeAndQuote(amount);

      expect(previewCalls()[0]?.body).toEqual({
        marketId: orderMarket.id,
        side: orderOutcome.side,
        amount,
        allowFractionalContracts: true,
        idempotencyKey: expect.any(String),
      });
      const toWin = screen.getByTestId(PredictOrderFlowTestIds.TO_WIN);
      expect(toWin).toHaveTextContent(`To win $${count}`, { exact: true });
      fireEvent.press(toWin);
      const details = within(
        screen.getByTestId(PredictOrderFlowTestIds.BREAKDOWN),
      );
      expect(
        details.getByText(
          `~${count} shares at 73¢ each. Final amount may vary based on order book availability.`,
        ),
      ).toBeOnTheScreen();
      expect(
        details.getByTestId(PredictOrderFlowTestIds.DETAILS_ORDER_AMOUNT),
      ).toHaveTextContent(`$${cost}`);
      expect(
        details.getByTestId(PredictOrderFlowTestIds.DETAILS_METAMASK_FEE),
      ).toHaveTextContent(`$${feeComponent}`);
      expect(
        details.getByTestId(PredictOrderFlowTestIds.DETAILS_EXCHANGE_FEE),
      ).toHaveTextContent(`$${feeComponent}`);
      expect(
        details.getByTestId(PredictOrderFlowTestIds.DETAILS_TOTAL),
      ).toHaveTextContent(`$${total}`);
      expect(
        details.getByTestId(PredictOrderFlowTestIds.MAX_COST),
      ).toHaveTextContent(`$${maxCost}`);
      fireEvent.press(
        details.getByTestId(PredictOrderFlowTestIds.BREAKDOWN_CLOSE),
      );
      fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.REVIEW));

      const receipt = within(
        await screen.findByTestId(PredictOrderFlowTestIds.RECEIPT_FILLED),
      );
      expect(commitCalls()[0]?.body).toMatchObject({
        count,
        price: '0.7300',
        reduce_only: false,
      });
      expect(
        receipt.getByTestId(PredictOrderFlowTestIds.FILLED_CONTRACTS),
      ).toHaveTextContent(count, { exact: true });
      expect(
        receipt.getByTestId(PredictOrderFlowTestIds.PAYOUT_EXPOSURE),
      ).toHaveTextContent(`$${count}`, { exact: true });
      expect(
        receipt.getByTestId(PredictOrderFlowTestIds.FEE),
      ).toHaveTextContent(`$${fee}`, { exact: true });
      expect(
        receipt.getByTestId(PredictOrderFlowTestIds.ACTUAL_SPEND),
      ).toHaveTextContent(`$${total}`, { exact: true });
    },
    30000,
  );

  it('keeps an over-quote within the signed spend even when the commit route refuses the lower count', async () => {
    stubFetch(() => ({ body: makePreview({ estimatedContracts: 41.5 }) }));

    await buyOrder();
    await screen.findByTestId(PredictOrderFlowTestIds.EXPIRED);

    // The 46.51¢ limit plus a 2¢ fee ceiling covers 41.22, not 41.50.
    expect(commitCalls()[0]?.body).toMatchObject({ count: '41.22' });
    expect(
      screen.queryByTestId(PredictOrderFlowTestIds.RECEIPT_FILLED),
    ).toBeNull();
  }, 30000);

  it('refuses a Buy after the reviewed preview is revoked by the service lifecycle', async () => {
    stubFetch(() => ({ body: makePreview() }));
    await quoteOrder();

    Engine.context.PredictOrderService.cancelUncommittedPreviews();
    fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.REVIEW));

    await screen.findByTestId(PredictOrderFlowTestIds.EXPIRED);
    expect(
      screen.getByTestId(PredictOrderFlowTestIds.REFRESH),
    ).toBeOnTheScreen();
    expect(commitCalls()).toHaveLength(0);
  });

  it('disables Buy once a live quote expires on the buy sheet, and refreshes it', async () => {
    stubFetch(() => ({
      body: makePreview({
        expiresAt: new Date(Date.now() + 1200).toISOString(),
      }),
    }));

    await openSheet();
    typeAmount('20');
    await awaitQuote();

    await waitFor(() =>
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.EXPIRED),
      ).toBeOnTheScreen(),
    );
    expect(screen.queryByTestId(PredictOrderFlowTestIds.REVIEW)).toBeNull();
    expect(
      screen.getByTestId(PredictOrderFlowTestIds.REFRESH),
    ).toBeOnTheScreen();

    fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.REFRESH));
    await awaitQuote();
    expect(previewCalls()).toHaveLength(2);
    expect(commitCalls()).toHaveLength(0);
  }, 30000);

  it.each([
    [
      'preview_expired',
      410,
      'Order Preview has expired; request a fresh quote.',
    ],
    [
      'venue_preview_mismatch',
      403,
      'The signed order does not match the quote.',
    ],
  ])(
    'degrades a %s Buy to Refresh on the buy sheet and re-quotes',
    async (code, status, message) => {
      stubFetch(
        () => ({
          body: makePreview({
            previewId: `${String(previewCalls().length).padStart(8, '0')}-1111-4222-8333-444455556666`,
          }),
        }),
        {
          commit: () => ({
            status,
            body: { code, message, outcome: 'not_placed' },
          }),
        },
      );

      await buyOrder();

      await waitFor(() =>
        expect(
          screen.getByTestId(PredictOrderFlowTestIds.EXPIRED),
        ).toBeOnTheScreen(),
      );
      expect(screen.queryByTestId(PredictOrderFlowTestIds.ERROR)).toBeNull();
      expect(screen.queryByTestId(PredictOrderFlowTestIds.REVIEW)).toBeNull();
      expect(commitCalls()).toHaveLength(1);
      // Nothing re-quotes until the user asks.
      await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
      expect(previewCalls()).toHaveLength(1);

      fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.REFRESH));
      await awaitQuote();
      await expectQuoteEnabled();
      expect(previewCalls()).toHaveLength(2);
      expect(commitCalls()).toHaveLength(1);
    },
    30000,
  );

  it('shows a Buy refused before it was placed inline, and retries the same preview', async () => {
    let commits = 0;
    stubFetch(() => ({ body: makePreview() }), {
      commit: () => {
        commits += 1;
        return commits === 1
          ? {
              status: 503,
              body: {
                code: 'venue_unavailable',
                message: 'Venue unavailable.',
                outcome: 'not_placed',
              },
            }
          : { body: makeReceipt() };
      },
    });

    await buyOrder();

    expect(
      await screen.findByTestId(PredictOrderFlowTestIds.ERROR),
    ).toBeOnTheScreen();
    expect(screen.getByTestId(PredictOrderFlowTestIds.REVIEW)).toBeEnabled();
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(previewCalls()).toHaveLength(1);

    fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.REVIEW));

    await screen.findByTestId(PredictOrderFlowTestIds.RECEIPT_FILLED);
    expect(commitCalls()).toHaveLength(2);
    expect(commitCalls().map((call) => call.url)).toEqual([
      expect.stringContaining('/orders/b3c2a1d0-1111-4222-8333-444455556666/'),
      expect.stringContaining('/orders/b3c2a1d0-1111-4222-8333-444455556666/'),
    ]);
    expect(previewCalls()).toHaveLength(1);
  }, 30000);

  it('announces a failed Buy commit to screen readers on every attempt', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    announce.mockClear();
    stubFetch(() => ({ body: makePreview() }), {
      commit: () => ({
        status: 503,
        body: {
          code: 'venue_unavailable',
          message: 'Venue unavailable.',
          outcome: 'not_placed',
        },
      }),
    });

    await buyOrder();

    const error = await screen.findByTestId(PredictOrderFlowTestIds.ERROR);
    expect(error).toHaveProp('accessibilityRole', 'alert');
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenLastCalledWith(
      'This prediction venue is unavailable.',
    );

    announce.mockClear();
    fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.REVIEW));

    await waitFor(() =>
      expect(screen.getByTestId(PredictOrderFlowTestIds.REVIEW)).toBeEnabled(),
    );
    expect(screen.getByTestId(PredictOrderFlowTestIds.ERROR)).toHaveProp(
      'accessibilityRole',
      'alert',
    );
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenLastCalledWith(
      'This prediction venue is unavailable.',
    );
  }, 30000);

  it('clears a refused Buy and re-quotes when the amount changes', async () => {
    stubFetch(
      (_url, init) => {
        const body = JSON.parse(init?.body as string) as { amount: string };
        return {
          body: makePreview({
            previewId: `${String(previewCalls().length).padStart(8, '0')}-1111-4222-8333-444455556666`,
            requestedAmount: Number(body.amount).toFixed(2),
          }),
        };
      },
      {
        commit: () => ({
          status: 503,
          body: {
            code: 'venue_unavailable',
            message: 'Venue unavailable.',
            outcome: 'not_placed',
          },
        }),
      },
    );

    await buyOrder();
    await screen.findByTestId(PredictOrderFlowTestIds.ERROR);

    replaceAmount('20', '50');

    expect(screen.queryByTestId(PredictOrderFlowTestIds.ERROR)).toBeNull();
    await awaitQuote();
    expect(previewCalls()).toHaveLength(2);
    await expectQuoteEnabled();
    expect(commitCalls()).toHaveLength(1);
  }, 30000);

  it('commits the signed order and omits Fee and Spent when neither charge is reported', async () => {
    stubFetch(() => ({ body: makePreview() }));

    await buyOrder();

    expect(
      screen.getByTestId(PredictOrderFlowTestIds.SUBMITTING),
    ).toBeOnTheScreen();
    await waitFor(() =>
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.RECEIPT_FILLED),
      ).toBeOnTheScreen(),
    );
    expect(commitCalls()).toEqual([
      {
        url: expect.stringContaining(
          '/orders/b3c2a1d0-1111-4222-8333-444455556666/commit',
        ),
        // The device signs the venue `create_order` payload and sends those
        // exact bytes; the Preview reference rides in the path.
        body: {
          ticker: 'KXTEST-26-A',
          client_order_id: expect.any(String),
          side: 'bid',
          count: '41.00',
          price: '0.4651',
          time_in_force: 'immediate_or_cancel',
          self_trade_prevention_type: 'taker_at_cross',
          // A buy opens YES; only a sell is reduce-only.
          reduce_only: false,
        },
      },
    ]);
    expect(
      screen.getByTestId(PredictOrderFlowTestIds.FILLED_CONTRACTS),
    ).toHaveTextContent('43');
    expect(
      screen.getByTestId(PredictOrderFlowTestIds.AVERAGE_FILL_PRICE),
    ).toHaveTextContent('46.5¢');
    expect(
      screen.queryByTestId(PredictOrderFlowTestIds.ACTUAL_SPEND),
    ).toBeNull();
    expect(screen.queryByTestId(PredictOrderFlowTestIds.FEE)).toBeNull();
    expect(
      screen.getByTestId(PredictOrderFlowTestIds.PAYOUT_EXPOSURE),
    ).toHaveTextContent('$43.00');
    expect(
      screen.getByTestId(PredictOrderFlowTestIds.POSITION_CONTEXT),
    ).toHaveTextContent('You now own 43 Buffalo Bills shares');

    fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.DONE));
    await waitFor(() =>
      expect(screen.queryByTestId(PredictOrderFlowTestIds.SHEET)).toBeNull(),
    );
  }, 30000);

  it.each([
    // A 7¢ fee plus the exact $5.99107 fill cost rounds to $6.06, not $6.07.
    [
      'a reported debit with a cent-exact fee',
      { actualDebit: '6.06' },
      '$6.06',
    ],
    // The API's $0.07404 fee rounds to $0.07, but the debit rounds to $6.07.
    ['a reported debit with a rounded fee', { actualDebit: '6.07' }, '$6.07'],
  ])(
    'renders a fractional buy receipt with %s',
    async (_name, debit, expectedSpent) => {
      stubFetch(() => ({ body: makePreview() }), {
        commit: () => ({
          body: makeReceipt({
            quotedContracts: 12.34,
            filledContracts: '12.34',
            averageFillPrice: '0.4855',
            actualSpend: '5.99',
            fee: '0.20',
            chargedFee: '0.07',
            payoutExposure: '12.34',
            ...debit,
          }),
        }),
      });

      await buyOrder();

      await waitFor(() => {
        // The displayed 48.6¢ would give a $6.00 fill cost instead of $5.99.
        expect(
          screen.getByTestId(PredictOrderFlowTestIds.AVERAGE_FILL_PRICE),
        ).toHaveTextContent('48.6¢');
        expect(
          screen.getByTestId(PredictOrderFlowTestIds.FEE),
        ).toHaveTextContent('$0.07');
        expect(
          screen.getByTestId(PredictOrderFlowTestIds.ACTUAL_SPEND),
        ).toHaveTextContent(expectedSpent);
      });
    },
    30000,
  );

  it('shows the charged fee without a Spent row when the debit is not reported', async () => {
    stubFetch(() => ({ body: makePreview() }), {
      commit: () => ({ body: makeReceipt({ chargedFee: '0.43' }) }),
    });

    await buyOrder();

    await waitFor(() => {
      expect(screen.getByTestId(PredictOrderFlowTestIds.FEE)).toHaveTextContent(
        '$0.43',
      );
      expect(
        screen.queryByTestId(PredictOrderFlowTestIds.ACTUAL_SPEND),
      ).toBeNull();
    });
  }, 30000);

  it('locks the submit while committing: repeated taps do nothing', async () => {
    stubFetch(() => ({ body: makePreview() }), { commitDelayMs: 150 });

    await buyOrder();

    expect(
      screen.getByTestId(PredictOrderFlowTestIds.SUBMITTING),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId(PredictOrderFlowTestIds.REVIEW)).toBeNull();

    await waitFor(() =>
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.RECEIPT_FILLED),
      ).toBeOnTheScreen(),
    );
    expect(commitCalls()).toHaveLength(1);
  }, 30000);

  it('renders a partial Fill as success with the filled quantity and canceled remainder', async () => {
    stubFetch(() => ({ body: makePreview() }), {
      commit: () => ({
        body: makeReceipt({
          status: 'partially_filled',
          filledContracts: '12.00',
          actualSpend: '5.83',
          averageFillPrice: '0.4855',
          fee: '0.23',
          actualDebit: '5.94',
          chargedFee: '0.11',
          payoutExposure: '12.00',
        }),
      }),
    });

    await buyOrder();

    await waitFor(() =>
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.RECEIPT_PARTIALLY_FILLED),
      ).toBeOnTheScreen(),
    );
    expect(
      screen.getByTestId(PredictOrderFlowTestIds.REMAINDER),
    ).toHaveTextContent(/12 of 43 shares filled/);
    expect(screen.getByText(/remaining 31 were canceled/)).toBeOnTheScreen();
    expect(
      screen.getByTestId(PredictOrderFlowTestIds.ACTUAL_SPEND),
    ).toHaveTextContent('$5.94');
    expect(
      screen.getByTestId(PredictOrderFlowTestIds.PAYOUT_EXPOSURE),
    ).toHaveTextContent('$12.00');
  }, 30000);

  it('renders a fractional partial Fill with an exact remainder', async () => {
    // 12.5 - 7.29 in floating point is 5.209999999999999.
    stubFetch(
      () => ({
        body: makePreview({
          estimatedContracts: 12.5,
          orderAmount: '6.07',
          averagePrice: '0.4855',
          limitPrice: '0.4855',
          fee: '0.26',
          feeBreakdown: [
            { source: 'venue', amount: '0.13' },
            { source: 'metamask', amount: '0.13' },
          ],
          totalDebit: '6.33',
          potentialPayout: '12.50',
          potentialProfit: '6.17',
        }),
      }),
      {
        commit: () => ({
          body: makeReceipt({
            status: 'partially_filled',
            quotedContracts: 12.5,
            filledContracts: '7.29',
            actualSpend: '3.54',
            averageFillPrice: '0.4855',
            fee: '0.15',
            chargedFee: '0.15',
            actualDebit: '3.69',
            payoutExposure: '7.29',
          }),
        }),
      },
    );

    await buyOrder();

    await waitFor(() => {
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.REMAINDER),
      ).toHaveTextContent(/7\.29 of 12\.5 shares filled/);
      expect(
        screen.getByText(/remaining 5\.21 were canceled/),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.FILLED_CONTRACTS),
      ).toHaveTextContent('7.29');
    });
    expect(
      screen.getByTestId(PredictOrderFlowTestIds.PAYOUT_EXPOSURE),
    ).toHaveTextContent('$7.29', { exact: true });
    expect(screen.getByTestId(PredictOrderFlowTestIds.FEE)).toHaveTextContent(
      '$0.15',
      { exact: true },
    );
    expect(
      screen.getByTestId(PredictOrderFlowTestIds.ACTUAL_SPEND),
    ).toHaveTextContent('$3.69', { exact: true });
    expect(commitCalls()[0]?.body).toMatchObject({ count: '12.50' });
  }, 30000);

  it('renders a zero Fill with the Order-not-filled treatment and a re-quote', async () => {
    stubFetch(() => ({ body: makePreview() }), {
      commit: () => ({ body: makeUnresolvedReceipt('not_filled') }),
    });

    await buyOrder();

    await waitFor(() =>
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.RECEIPT_NOT_FILLED),
      ).toBeOnTheScreen(),
    );
    expect(screen.getByText(/couldn't buy at 46.5¢/)).toBeOnTheScreen();
    expect(
      screen.getByTestId(PredictOrderFlowTestIds.REQUOTE),
    ).toBeOnTheScreen();

    fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.REQUOTE));
    await awaitQuote();
    expect(previewCalls()).toHaveLength(2);
  }, 30000);

  it('renders a rejection honestly: nothing filled, balance untouched, re-quote offered', async () => {
    stubFetch(() => ({ body: makePreview() }), {
      commit: () => ({ body: makeUnresolvedReceipt('rejected') }),
    });

    await buyOrder();

    await waitFor(() =>
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.RECEIPT_REJECTED),
      ).toBeOnTheScreen(),
    );
    expect(
      screen.getByText(/Nothing was filled and your balance is untouched/),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(PredictOrderFlowTestIds.REQUOTE),
    ).toBeOnTheScreen();
  }, 30000);

  it('keeps checking a reconciliation-required receipt by reading it until it resolves', async () => {
    let commits = 0;
    stubFetch(() => ({ body: makePreview() }), {
      commit: () => {
        commits += 1;
        return commits === 1
          ? { body: makeUnresolvedReceipt('reconciliation_required') }
          : { body: makeReceipt() };
      },
    });

    await buyOrder();

    await waitFor(() =>
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.RECEIPT_RECONCILING),
      ).toBeOnTheScreen(),
    );
    expect(
      within(
        screen.getByTestId(PredictOrderFlowTestIds.RECEIPT_RECONCILING),
      ).getByText(/still confirming what happened/i),
    ).toBeOnTheScreen();
    expect(commitCalls()).toHaveLength(1);

    fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.KEEP_CHECKING));
    await waitFor(() =>
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.RECEIPT_FILLED),
      ).toBeOnTheScreen(),
    );
    // One signed Commit; the check reads the receipt.
    expect(commitCalls()).toHaveLength(1);
    expect(observeCalls().length).toBeGreaterThan(0);
  }, 30000);

  describe('an Order still in progress after the Commit (PRED-1707)', () => {
    const stubInProgressCommit = (): { next: FetchReply } => {
      const reads: { next: FetchReply } = {
        next: { body: makeUnresolvedReceipt('pending') },
      };
      let commits = 0;
      stubFetch(() => ({ body: makePreview() }), {
        commit: () => {
          commits += 1;
          return commits === 1
            ? { body: makeUnresolvedReceipt('reconciliation_required') }
            : reads.next;
        },
      });
      return reads;
    };

    const pressBackdrop = (): void => {
      fireEvent.press(
        within(screen.getByTestId(PredictOrderFlowTestIds.SHEET)).getByTestId(
          DesignSystemBottomSheetMockSelectorsIDs.CLOSE,
        ),
      );
    };

    type ResolutionEvent = PredictOrderServiceOrderResolvedEvent['payload'][0];

    const composeObservedOrderService = (): ResolutionEvent[] => {
      Engine.context.PredictOrderService.destroy();
      const root = new Messenger<MockAnyNamespace, never, never>({
        namespace: MOCK_ANY_NAMESPACE,
      });
      const resolved: ResolutionEvent[] = [];
      const subscriber = root as unknown as Pick<
        Messenger<
          MockAnyNamespace,
          never,
          PredictOrderServiceOrderResolvedEvent
        >,
        'subscribe'
      >;
      subscriber.subscribe('PredictOrderService:orderResolved', (payload) =>
        resolved.push(payload),
      );
      (Engine.context as Record<string, unknown>).PredictOrderService =
        composeOrderService(root, { backgroundObservationDelaysMs: [1000] });
      return resolved;
    };

    it('says the check happened when Keep checking finds the Order still in progress', async () => {
      const announce = jest.spyOn(
        AccessibilityInfo,
        'announceForAccessibility',
      );
      stubInProgressCommit();

      await buyOrder();
      fireEvent.press(
        await screen.findByTestId(
          PredictOrderFlowTestIds.KEEP_CHECKING,
          {},
          SHEET_LOAD,
        ),
      );

      await waitFor(() =>
        expect(
          screen.getByTestId(PredictOrderFlowTestIds.CHECK_UNCHANGED),
        ).toHaveTextContent(
          strings('predict_next.order_receipt.check_unchanged_just_now'),
        ),
      );
      expect(
        screen.queryByTestId(PredictOrderFlowTestIds.CHECK_FAILED),
      ).toBeNull();
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.RECEIPT_RECONCILING),
      ).toBeOnTheScreen();
      expect(announce).toHaveBeenCalledWith(
        strings('predict_next.order_receipt.check_unchanged_just_now'),
      );
      expect(commitCalls()).toHaveLength(1);
    }, 30000);

    it('replaces the no-update line with the failure when the next check gets no answer', async () => {
      const reads = stubInProgressCommit();

      await buyOrder();
      fireEvent.press(
        await screen.findByTestId(
          PredictOrderFlowTestIds.KEEP_CHECKING,
          {},
          SHEET_LOAD,
        ),
      );
      await screen.findByTestId(
        PredictOrderFlowTestIds.CHECK_UNCHANGED,
        {},
        SHEET_LOAD,
      );

      reads.next = { status: 500, body: {} };
      fireEvent.press(
        screen.getByTestId(PredictOrderFlowTestIds.KEEP_CHECKING),
      );

      await waitFor(() =>
        expect(
          screen.getByTestId(PredictOrderFlowTestIds.CHECK_FAILED),
        ).toHaveTextContent(strings('predict_next.order_receipt.check_failed')),
      );
      expect(
        screen.queryByTestId(PredictOrderFlowTestIds.CHECK_UNCHANGED),
      ).toBeNull();
      expect(commitCalls()).toHaveLength(1);
    }, 30000);

    it('announces the outcome once when Keep checking itself finds the Order not filled', async () => {
      const announce = jest.spyOn(
        AccessibilityInfo,
        'announceForAccessibility',
      );
      const resolved = composeObservedOrderService();
      const reads = stubInProgressCommit();

      await buyOrder();
      const keepChecking = await screen.findByTestId(
        PredictOrderFlowTestIds.KEEP_CHECKING,
        {},
        SHEET_LOAD,
      );
      announce.mockClear();
      reads.next = { body: makeUnresolvedReceipt('not_filled') };
      fireEvent.press(keepChecking);

      await screen.findByTestId(
        PredictOrderFlowTestIds.RECEIPT_NOT_FILLED,
        {},
        SHEET_LOAD,
      );
      await waitFor(() =>
        expect(announce).toHaveBeenCalledWith(
          strings('predict_next.order_receipt.not_filled_title'),
        ),
      );
      expect(announce).toHaveBeenCalledTimes(1);
      expect(resolved).toEqual([expect.objectContaining({ presented: true })]);
    }, 30000);

    it('announces only the result of a retry after a failed check', async () => {
      const announce = jest.spyOn(
        AccessibilityInfo,
        'announceForAccessibility',
      );
      const reads = stubInProgressCommit();
      reads.next = { status: 500, body: {} };

      await buyOrder();
      fireEvent.press(
        await screen.findByTestId(
          PredictOrderFlowTestIds.KEEP_CHECKING,
          {},
          SHEET_LOAD,
        ),
      );
      await screen.findByTestId(
        PredictOrderFlowTestIds.CHECK_FAILED,
        {},
        SHEET_LOAD,
      );
      announce.mockClear();
      reads.next = { body: makeUnresolvedReceipt('pending') };
      fireEvent.press(
        screen.getByTestId(PredictOrderFlowTestIds.KEEP_CHECKING),
      );

      await screen.findByTestId(
        PredictOrderFlowTestIds.CHECK_UNCHANGED,
        {},
        SHEET_LOAD,
      );
      expect(announce).toHaveBeenCalledTimes(1);
      expect(announce).toHaveBeenCalledWith(
        strings('predict_next.order_receipt.check_unchanged_just_now'),
      );
    }, 30000);

    it('announces the failure once when a retry after a failed check fails again', async () => {
      const announce = jest.spyOn(
        AccessibilityInfo,
        'announceForAccessibility',
      );
      const reads = stubInProgressCommit();
      reads.next = { status: 500, body: {} };

      await buyOrder();
      fireEvent.press(
        await screen.findByTestId(
          PredictOrderFlowTestIds.KEEP_CHECKING,
          {},
          SHEET_LOAD,
        ),
      );
      await screen.findByTestId(
        PredictOrderFlowTestIds.CHECK_FAILED,
        {},
        SHEET_LOAD,
      );
      announce.mockClear();
      fireEvent.press(
        screen.getByTestId(PredictOrderFlowTestIds.KEEP_CHECKING),
      );

      await waitFor(() => expect(announce).toHaveBeenCalledTimes(1));
      await waitFor(() =>
        expect(
          screen.getByTestId(PredictOrderFlowTestIds.KEEP_CHECKING),
        ).toBeEnabled(),
      );
      expect(announce).toHaveBeenCalledTimes(1);
      expect(announce).toHaveBeenCalledWith(
        strings('predict_next.order_receipt.check_failed'),
      );
    }, 30000);

    it('shows a not-filled outcome the background observation finds in the open sheet, not as a toast', async () => {
      const resolved = composeObservedOrderService();
      const reads = stubInProgressCommit();

      await buyOrder();
      await screen.findByTestId(
        PredictOrderFlowTestIds.RECEIPT_RECONCILING,
        {},
        SHEET_LOAD,
      );
      reads.next = { body: makeUnresolvedReceipt('not_filled') };

      await screen.findByTestId(
        PredictOrderFlowTestIds.RECEIPT_NOT_FILLED,
        {},
        SHEET_LOAD,
      );
      expect(resolved).toEqual([
        expect.objectContaining({
          presented: true,
          outcome: expect.objectContaining({ status: 'settled' }),
        }),
      ]);
      expect(commitCalls()).toHaveLength(1);
    }, 30000);

    it('stays open on a tap outside the sheet while the Order is unresolved', async () => {
      composeObservedOrderService();
      stubInProgressCommit();

      await buyOrder();
      await screen.findByTestId(
        PredictOrderFlowTestIds.RECEIPT_RECONCILING,
        {},
        SHEET_LOAD,
      );
      pressBackdrop();

      expect(
        screen.getByTestId(PredictOrderFlowTestIds.RECEIPT_RECONCILING),
      ).toBeOnTheScreen();
    }, 30000);

    it('hands an unresolved Order to the completion notification when Done closes the sheet', async () => {
      const resolved = composeObservedOrderService();
      const reads = stubInProgressCommit();

      await buyOrder();
      await screen.findByTestId(
        PredictOrderFlowTestIds.RECEIPT_RECONCILING,
        {},
        SHEET_LOAD,
      );

      fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.DONE));
      await waitFor(() =>
        expect(screen.queryByTestId(PredictOrderFlowTestIds.SHEET)).toBeNull(),
      );

      // Leaving hands the outcome to the completion notification.
      reads.next = { body: makeUnresolvedReceipt('not_filled') };
      await waitFor(
        () =>
          expect(resolved).toEqual([
            expect.objectContaining({ presented: false }),
          ]),
        SHEET_LOAD,
      );
    }, 30000);

    it('closes on a tap outside the sheet again once the outcome is known', async () => {
      composeObservedOrderService();
      const reads = stubInProgressCommit();

      await buyOrder();
      await screen.findByTestId(
        PredictOrderFlowTestIds.RECEIPT_RECONCILING,
        {},
        SHEET_LOAD,
      );
      reads.next = { body: makeUnresolvedReceipt('not_filled') };
      await screen.findByTestId(
        PredictOrderFlowTestIds.RECEIPT_NOT_FILLED,
        {},
        SHEET_LOAD,
      );

      pressBackdrop();

      await waitFor(() =>
        expect(screen.queryByTestId(PredictOrderFlowTestIds.SHEET)).toBeNull(),
      );
    }, 30000);
  });

  describe('a Buy whose Commit answer is lost', () => {
    const UNKNOWN_OUTCOME_COPY =
      'Order outcome could not be confirmed. Check your activity or contact support.';

    /** The commit POST fails without an answer; each later read of the
     * operation gets the next reply, and the last one repeats. */
    const stubLostCommit = (...reads: FetchReply[]) => {
      let calls = 0;
      stubFetch(() => ({ body: makePreview() }), {
        commit: () => {
          calls += 1;
          return calls === 1
            ? { status: 500, body: {} }
            : (reads[Math.min(calls - 2, reads.length - 1)] ?? {
                status: 500,
                body: {},
              });
        },
      });
    };

    it('settles on the filled receipt from one immediate read, never showing an error', async () => {
      stubLostCommit({ body: makeReceipt() });
      const commit = jest.spyOn(
        Engine.context.PredictOrderService,
        'commitPreview',
      );

      await buyOrder();

      await screen.findByTestId(
        PredictOrderFlowTestIds.RECEIPT_FILLED,
        {},
        SHEET_LOAD,
      );
      expect(commitCalls()).toHaveLength(1);
      expect(observeCalls()).toHaveLength(1);
      // The read carries no approval, so it can never sign a second Commit.
      expect(commit).toHaveBeenLastCalledWith(
        KALSHI_VENUE_ID,
        'b3c2a1d0-1111-4222-8333-444455556666',
      );
      expect(screen.queryByTestId(PredictOrderFlowTestIds.ERROR)).toBeNull();
      expect(screen.queryByText(UNKNOWN_OUTCOME_COPY)).toBeNull();
    }, 30000);

    it('shows the order as still confirming, not as an error, while the immediate read cannot answer', async () => {
      const announce = jest.spyOn(
        AccessibilityInfo,
        'announceForAccessibility',
      );
      announce.mockClear();
      stubLostCommit({ status: 500, body: {} });

      await buyOrder();

      const reconciling = await screen.findByTestId(
        PredictOrderFlowTestIds.RECEIPT_RECONCILING,
        {},
        SHEET_LOAD,
      );
      expect(
        within(reconciling).getByText(
          strings('predict_next.order_receipt.reconciling_title'),
        ),
      ).toBeOnTheScreen();
      expect(screen.queryByTestId(PredictOrderFlowTestIds.ERROR)).toBeNull();
      expect(screen.queryByText(UNKNOWN_OUTCOME_COPY)).toBeNull();
      expect(announce).toHaveBeenCalledWith(
        strings('predict_next.order_receipt.reconciling_title'),
      );
      // The order is observed: no second Buy, no re-quote, no amount edit,
      // and leaving is always possible.
      expect(screen.queryByTestId(PredictOrderFlowTestIds.REVIEW)).toBeNull();
      expect(screen.queryByTestId(PredictOrderFlowTestIds.REFRESH)).toBeNull();
      expect(
        screen.queryByTestId(PredictOrderFlowTestIds.AMOUNT_INPUT),
      ).toBeNull();
      expect(screen.getByTestId(PredictOrderFlowTestIds.DONE)).toBeEnabled();
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.KEEP_CHECKING),
      ).toBeEnabled();
      expect(commitCalls()).toHaveLength(1);
      expect(observeCalls()).toHaveLength(1);
      expect(previewCalls()).toHaveLength(1);
    }, 30000);

    it('moves to the receipt once Keep checking reads it', async () => {
      stubLostCommit({ status: 500, body: {} }, { body: makeReceipt() });

      await buyOrder();
      fireEvent.press(
        await screen.findByTestId(
          PredictOrderFlowTestIds.KEEP_CHECKING,
          {},
          SHEET_LOAD,
        ),
      );

      await screen.findByTestId(PredictOrderFlowTestIds.RECEIPT_FILLED);
      expect(commitCalls()).toHaveLength(1);
      expect(screen.queryByTestId(PredictOrderFlowTestIds.ERROR)).toBeNull();
    }, 30000);

    it('restarts the background recovery from Keep checking and reports a failed read without waiting for it', async () => {
      stubLostCommit({ status: 500, body: {} });
      // A recovery round that never finishes: the check must not wait on it.
      const refresh = jest
        .spyOn(Engine.context.PredictOrderService, 'refreshRecovery')
        .mockReturnValue(new Promise<void>(() => undefined));

      await buyOrder();
      fireEvent.press(
        await screen.findByTestId(
          PredictOrderFlowTestIds.KEEP_CHECKING,
          {},
          SHEET_LOAD,
        ),
      );

      await waitFor(() =>
        expect(
          screen.getByTestId(PredictOrderFlowTestIds.CHECK_FAILED),
        ).toHaveTextContent(strings('predict_next.order_receipt.check_failed')),
      );
      expect(refresh).toHaveBeenCalledWith(KALSHI_VENUE_ID);
      expect(observeCalls()).toHaveLength(2);
      expect(commitCalls()).toHaveLength(1);
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.RECEIPT_RECONCILING),
      ).toBeOnTheScreen();
    }, 30000);

    it('stays still confirming when the immediate read reports the order submitted', async () => {
      stubLostCommit({ body: makeUnresolvedReceipt('submitted') });

      await buyOrder();

      await screen.findByTestId(
        PredictOrderFlowTestIds.RECEIPT_RECONCILING,
        {},
        SHEET_LOAD,
      );
      expect(
        screen.queryByTestId(PredictOrderFlowTestIds.ORDER_NOT_PLACED),
      ).toBeNull();
      expect(screen.queryByTestId(PredictOrderFlowTestIds.ERROR)).toBeNull();
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.KEEP_CHECKING),
      ).toBeEnabled();
      expect(commitCalls()).toHaveLength(1);
    }, 30000);

    it('moves from still confirming to not placed once a check past expiry finds no order', async () => {
      const realNow = Date.now.bind(Date);
      stubLostCommit({
        status: 404,
        body: {
          code: 'operation_not_found',
          message: 'Order operation not found.',
        },
      });

      await buyOrder();

      // Before the preview's expiry a missing operation proves nothing.
      await screen.findByTestId(
        PredictOrderFlowTestIds.RECEIPT_RECONCILING,
        {},
        SHEET_LOAD,
      );
      expect(
        screen.queryByTestId(PredictOrderFlowTestIds.ORDER_NOT_PLACED),
      ).toBeNull();

      jest.spyOn(Date, 'now').mockImplementation(() => realNow() + 120_000);
      fireEvent.press(
        screen.getByTestId(PredictOrderFlowTestIds.KEEP_CHECKING),
      );

      await screen.findByTestId(
        PredictOrderFlowTestIds.ORDER_NOT_PLACED,
        {},
        SHEET_LOAD,
      );
      expect(
        screen.queryByTestId(PredictOrderFlowTestIds.CHECK_FAILED),
      ).toBeNull();
      expect(commitCalls()).toHaveLength(1);
    }, 30000);

    it('never shows quote expiry while the Commit is in flight', async () => {
      let expiresAt = 0;
      let releaseCommit: (() => void) | undefined;
      const commitGate = new Promise<void>((resolve) => {
        releaseCommit = resolve;
      });
      stubFetch(
        () => {
          expiresAt = Date.now() + 4000;
          return {
            body: makePreview({ expiresAt: new Date(expiresAt).toISOString() }),
          };
        },
        { commitGate },
      );

      try {
        await buyOrder();

        await screen.findByTestId(
          PredictOrderFlowTestIds.SUBMITTING,
          {},
          SHEET_LOAD,
        );
        await waitFor(
          () => expect(Date.now()).toBeGreaterThan(expiresAt + 500),
          {
            // Outlasts the quote's own expiry timer, armed when the quote landed,
            // while the Commit is held in flight until released.
            timeout: 7000,
          },
        );
        expect(
          screen.getByTestId(PredictOrderFlowTestIds.SUBMITTING),
        ).toBeOnTheScreen();
        expect(
          screen.queryByTestId(PredictOrderFlowTestIds.EXPIRED),
        ).toBeNull();
      } finally {
        releaseCommit?.();
      }
    }, 30000);

    it('settles an unconfirmed sheet when the background observation finds the fill', async () => {
      Engine.context.PredictOrderService.destroy();
      (Engine.context as Record<string, unknown>).PredictOrderService =
        composeOrderService(undefined, { backgroundObservationDelaysMs: [50] });
      stubLostCommit({ status: 500, body: {} }, { body: makeReceipt() });

      await buyOrder();

      await screen.findByTestId(
        PredictOrderFlowTestIds.RECEIPT_RECONCILING,
        {},
        SHEET_LOAD,
      );
      await screen.findByTestId(
        PredictOrderFlowTestIds.RECEIPT_FILLED,
        {},
        SHEET_LOAD,
      );
      expect(commitCalls()).toHaveLength(1);
    }, 30000);

    it('says the order was not placed when reconciliation proves it never reached the venue', async () => {
      const realNow = Date.now.bind(Date);
      let calls = 0;
      stubFetch(() => ({ body: makePreview() }), {
        commit: () => {
          calls += 1;
          if (calls === 1) {
            // The read lands after the preview's expiry and grace, the only
            // time a missing operation proves nothing was placed.
            jest
              .spyOn(Date, 'now')
              .mockImplementation(() => realNow() + 120_000);
            return { status: 500, body: {} };
          }
          return {
            status: 404,
            body: {
              code: 'operation_not_found',
              message: 'Order operation not found.',
            },
          };
        },
      });

      await buyOrder();

      const notPlaced = await screen.findByTestId(
        PredictOrderFlowTestIds.ORDER_NOT_PLACED,
        {},
        SHEET_LOAD,
      );
      expect(
        within(notPlaced).getByText(
          strings('predict_next.order_notification.not_placed_title'),
        ),
      ).toBeOnTheScreen();
      expect(screen.queryByTestId(PredictOrderFlowTestIds.EXPIRED)).toBeNull();
      expect(commitCalls()).toHaveLength(1);

      fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.REQUOTE));
      await awaitQuote();
      expect(previewCalls()).toHaveLength(2);
      expect(commitCalls()).toHaveLength(1);
    }, 30000);
  });

  it('shows manual review without a submit or re-quote action', async () => {
    stubFetch(() => ({ body: makePreview() }), {
      commit: () => ({ body: makeUnresolvedReceipt('needs_manual_review') }),
    });
    await buyOrder();
    expect(
      await screen.findByTestId(PredictOrderFlowTestIds.RECEIPT_NEEDS_REVIEW),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(PredictOrderFlowTestIds.RECEIPT_NOT_FILLED),
    ).toBeNull();
    expect(screen.queryByTestId(PredictOrderFlowTestIds.REQUOTE)).toBeNull();
    expect(screen.queryByTestId(PredictOrderFlowTestIds.REVIEW)).toBeNull();
    expect(screen.getByTestId(PredictOrderFlowTestIds.DONE)).toBeOnTheScreen();
    expect(commitCalls()).toHaveLength(1);
  });

  it('exposes the manual review title as a header for screen readers', async () => {
    stubFetch(() => ({ body: makePreview() }), {
      commit: () => ({ body: makeUnresolvedReceipt('needs_manual_review') }),
    });
    await buyOrder();

    expect(
      await screen.findByTestId(
        PredictOrderFlowTestIds.RECEIPT_NEEDS_REVIEW_TITLE,
      ),
    ).toHaveProp('accessibilityRole', 'header');
  });

  describe('Active Venue change', () => {
    const engine = Engine as unknown as { state: Record<string, unknown> };
    let originalEngineState: Record<string, unknown>;
    beforeEach(() => {
      originalEngineState = engine.state;
    });
    afterEach(() => {
      engine.state = originalEngineState;
    });

    /** A rollout change that turns Kalshi off: Polymarket becomes active
     * while this sheet, mounted outside the implementation switch, stays. */
    const moveActiveVenueToPolymarket = (
      view: ReturnType<typeof renderProbe>,
    ) =>
      act(() => {
        const current = view.store.getState().engine.backgroundState
          .RemoteFeatureFlagController as Record<string, unknown>;
        engine.state = {
          ...engine.state,
          RemoteFeatureFlagController: {
            ...current,
            remoteFeatureFlags: {
              ...(current.remoteFeatureFlags as Record<string, unknown>),
              predictConfig: {
                enabled: true,
                venues: {
                  polymarket: { enabled: true },
                  kalshi: { enabled: false },
                },
                venueSelection: { enabled: false },
              },
            },
          },
        };
        view.store.dispatch(
          updateBgState({ key: 'RemoteFeatureFlagController' }),
        );
      });

    it('drops an uncommitted quote and disables every action except closing', async () => {
      stubFetch(() => ({ body: makePreview() }));
      const view = renderProbe();
      fireEvent.press(screen.getByTestId(PROBE_BUTTON));
      await screen.findByTestId(PredictOrderFlowTestIds.SHEET);
      await typeAndQuote('20');

      moveActiveVenueToPolymarket(view);

      expect(
        screen.getByTestId(PredictOrderFlowTestIds.VENUE_CHANGED),
      ).toBeOnTheScreen();
      expect(screen.getByTestId(PredictOrderFlowTestIds.REVIEW)).toBeDisabled();
      fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.REVIEW));
      // The amount can no longer be edited, so nothing re-quotes the stale
      // intent, and nothing was committed. The zero-delay flush drains any
      // pending one-shot chains before the negative assertions.
      const quotes = previewCalls().length;
      fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.AMOUNT_INPUT));
      expect(
        screen.queryByTestId(PredictOrderFlowTestIds.KEYPAD),
      ).not.toBeOnTheScreen();
      await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
      expect(previewCalls()).toHaveLength(quotes);
      expect(commitCalls()).toHaveLength(0);
    });

    it('drops a Cash Out quote that was never committed and refuses Cash out', async () => {
      stubFetch(() => ({ body: makePredictNextSellPreview() }));
      const view = renderProbe(SellProbe);
      fireEvent.press(screen.getByTestId(PROBE_BUTTON));
      await screen.findByTestId(PredictOrderFlowTestIds.SHEET);
      await typeAndQuote('75');

      moveActiveVenueToPolymarket(view);

      expect(
        screen.getByTestId(PredictOrderFlowTestIds.VENUE_CHANGED),
      ).toBeOnTheScreen();
      expect(screen.getByTestId(PredictOrderFlowTestIds.REVIEW)).toBeDisabled();
      fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.REVIEW));
      await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
      expect(commitCalls()).toHaveLength(0);
    });

    it('keeps showing a committed Buy but never observes it from a stale sheet', async () => {
      stubFetch(() => ({ body: makePreview() }), {
        commit: () => ({ status: 502, body: {} }),
      });
      const view = renderProbe();
      fireEvent.press(screen.getByTestId(PROBE_BUTTON));
      await screen.findByTestId(PredictOrderFlowTestIds.SHEET);
      await typeAndQuote('20');
      fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.REVIEW));
      // The response was lost and the immediate read failed too.
      await screen.findByTestId(PredictOrderFlowTestIds.RECEIPT_RECONCILING);
      expect(commitCalls()).toHaveLength(1);

      moveActiveVenueToPolymarket(view);

      // Still shown, but a stale sheet cannot initiate an observation.
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.RECEIPT_RECONCILING),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.VENUE_CHANGED),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.KEEP_CHECKING),
      ).toBeDisabled();
      fireEvent.press(
        screen.getByTestId(PredictOrderFlowTestIds.KEEP_CHECKING),
      );
      // The disabled button cannot dispatch; a zero-delay flush drains any
      // pending one-shot chains before the negative call-count assertion.
      await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
      expect(commitCalls()).toHaveLength(1);
    });
  });

  it('keeps the original previewId after a failed commit even when the quote later expires', async () => {
    // The sheet arms a real-time expiry timer when the quote lands, so the
    // quote must outlive the same worker stall SHEET_LOAD absorbs, or it can
    // expire before Buy is pressed.
    let quoteExpiresAt = 0;
    stubFetch(
      () => {
        quoteExpiresAt = Date.now() + SHEET_LOAD.timeout;
        return {
          body: makePreview({
            expiresAt: new Date(quoteExpiresAt).toISOString(),
          }),
        };
      },
      {
        commit: () => ({
          status: 500,
          body: {},
        }),
      },
    );

    await buyOrder();

    await screen.findByTestId(PredictOrderFlowTestIds.RECEIPT_RECONCILING);
    expect(
      screen.getByTestId(PredictOrderFlowTestIds.KEEP_CHECKING),
    ).toBeOnTheScreen();

    // Armed after the sheet's expiry timer and due later, so that timer has
    // fired and re-rendered the expired quote before this resolves.
    await act(
      async () =>
        new Promise((resolve) =>
          setTimeout(resolve, Math.max(0, quoteExpiresAt - Date.now()) + 500),
        ),
    );

    expect(Date.now()).toBeGreaterThan(quoteExpiresAt);
    expect(
      screen.getByTestId(PredictOrderFlowTestIds.KEEP_CHECKING),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId(PredictOrderFlowTestIds.REFRESH)).toBeNull();
    expect(screen.queryByTestId(PredictOrderFlowTestIds.EXPIRED)).toBeNull();

    fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.KEEP_CHECKING));
    await waitFor(() => expect(observeCalls().length).toBeGreaterThan(0));
    expect(commitCalls()).toHaveLength(1);
    expect(screen.queryByTestId(PredictOrderFlowTestIds.REVIEW)).toBeNull();
  }, 30000);

  it('opens the backend-owned terms URL in the in-app browser when the venue publishes one', async () => {
    stubBalance({ termsUrl: 'https://kalshi.com/regulatory/agreement' });
    jest.spyOn(InAppBrowser, 'isAvailable').mockResolvedValue(true);
    const open = jest
      .spyOn(InAppBrowser, 'open')
      .mockResolvedValue({ type: 'cancel' });
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    // testSetup replaces Linking.openURL with a shared jest.fn, so spyOn
    // returns that same mock and restoreAllMocks keeps its calls. Clear them,
    // or another test's Learn more press is counted here.
    openURL.mockClear();
    stubFetch(() => ({ body: makePreview() }));

    await openSheet();
    typeAmount('20');

    fireEvent.press(await screen.findByText('Learn more'));

    await waitFor(() =>
      expect(open).toHaveBeenCalledWith(
        'https://kalshi.com/regulatory/agreement',
      ),
    );
    expect(openURL).not.toHaveBeenCalled();
    expect(
      screen.getByTestId(PredictOrderFlowTestIds.REVIEW),
    ).toBeOnTheScreen();
  });

  it('renders no terms link when the venue publishes none, and survives open failures', async () => {
    stubBalance({ termsUrl: undefined });
    stubFetch(() => ({ body: makePreview() }));

    await openSheet();
    typeAmount('20');

    // The disclaimer rendering is the observable that the preview row is up;
    // the link absence is asserted once it could have rendered.
    expect(
      await screen.findByText("By continuing, you accept Kalshi's terms."),
    ).toBeOnTheScreen();
    expect(screen.queryByText('Learn more')).toBeNull();
  });

  it('does not break the Order flow when the terms URL fails to open', async () => {
    stubBalance({ termsUrl: 'https://kalshi.com/regulatory/agreement' });
    jest.spyOn(InAppBrowser, 'isAvailable').mockResolvedValue(true);
    jest
      .spyOn(InAppBrowser, 'open')
      .mockRejectedValue(new Error('browser unavailable'));
    const openURL = jest
      .spyOn(Linking, 'openURL')
      .mockRejectedValue(new Error('cannot open'));
    stubFetch(() => ({ body: makePreview() }));

    await openSheet();
    typeAmount('20');

    fireEvent.press(await screen.findByText('Learn more'));

    // The in-app failure falls back to Linking, which fails too; both are
    // only logged.
    await waitFor(() =>
      expect(openURL).toHaveBeenCalledWith(
        'https://kalshi.com/regulatory/agreement',
      ),
    );
    expect(
      screen.getByTestId(PredictOrderFlowTestIds.REVIEW),
    ).toBeOnTheScreen();
  });

  describe('buying the opposite side of a held Position', () => {
    const [windowEvent] = parsePredictFeed(cryptoUpDownLiveFeed).events;
    const windowMarket = windowEvent.markets[0];
    const [upOutcome] = windowMarket.outcomes;
    const downPosition = makePredictNextPosition({
      venueId: KALSHI_VENUE_ID,
      marketId: windowMarket.id,
      side: 'no',
      shares: '5.00',
      context: {
        eventId: windowEvent.id,
        eventTitle: windowEvent.title,
        marketQuestion: windowMarket.question,
        outcomeLabel: 'Down',
      },
    });
    const UpDownBuyProbe = () => (
      <BuyOrderProbe
        event={windowEvent}
        market={windowMarket}
        outcome={upOutcome}
      />
    );

    beforeEach(() => {
      netInfoMock.__setMockNetInfo({
        type: 'wifi',
        isInternetReachable: true,
      });
    });

    afterEach(() => {
      netInfoMock.__resetMockNetInfo();
    });

    const stubPositions = (positions: readonly unknown[]) =>
      stubBalance(undefined, '123.12', () => ({
        venueId: KALSHI_VENUE_ID,
        positions: [...positions],
      }));

    /** Flat 90¢ quotes: $2, $5 and $8 buy 2, 5 and 8 shares. */
    const stubUpDownQuotes = () => {
      let quoteNumber = 0;
      stubFetch((_url, init) => {
        const body = JSON.parse(init?.body as string) as {
          amount: string;
          marketId: string;
          side: string;
        };
        quoteNumber += 1;
        const reply = quoteFlatBook(body.amount, {
          priceCents: 90,
          balance: '123.12',
        });
        return {
          ...reply,
          body: {
            ...(reply.body as Record<string, unknown>),
            previewId: `${String(quoteNumber).padStart(8, '0')}-1111-4222-8333-444455556666`,
            marketId: body.marketId,
            side: body.side,
          },
        };
      });
    };

    /** An Up/Down-like market with custom Outcome labels and a held No Position. */
    const makeLabelledMarket = (yesLabel: string, noLabel: string) => {
      const [yesOutcome, noOutcome] = windowMarket.outcomes;
      const market: PredictMarket = {
        ...windowMarket,
        outcomes: [
          { ...yesOutcome, label: yesLabel },
          { ...noOutcome, label: noLabel },
        ],
      };
      const event: PredictEvent = { ...windowEvent, markets: [market] };
      const position = makePredictNextPosition({
        venueId: KALSHI_VENUE_ID,
        marketId: market.id,
        side: 'no',
        shares: '5.00',
        context: {
          eventId: event.id,
          eventTitle: event.title,
          marketQuestion: market.question,
          outcomeLabel: noLabel,
        },
      });
      const LabelledBuyProbe = () => (
        <BuyOrderProbe
          event={event}
          market={market}
          outcome={market.outcomes[0]}
        />
      );
      return { position, LabelledBuyProbe };
    };

    it.each([
      [
        'reduces',
        '2',
        "This will sell 2 of your 5 Down shares. You'll hold 3 Down shares.",
      ],
      [
        'closes',
        '5',
        "This will sell all 5 of your Down shares. You won't hold any shares in this market.",
      ],
      [
        'flips',
        '8',
        "This will sell your 5 Down shares. You'll hold 3 Up shares.",
      ],
    ] as const)(
      'shows the note when the order %s the held Position',
      async (_name, amount, copy) => {
        stubPositions([downPosition]);
        stubUpDownQuotes();

        await openSheet(UpDownBuyProbe);
        await typeAndQuote(amount);

        await waitFor(
          () =>
            expect(
              screen.getByTestId(
                PredictOrderFlowTestIds.OPPOSITE_POSITION_NOTE,
              ),
            ).toHaveTextContent(copy, { exact: true }),
          SHEET_LOAD,
        );
      },
      30000,
    );

    it('updates the note when the entered amount changes', async () => {
      stubPositions([downPosition]);
      stubUpDownQuotes();

      await openSheet(UpDownBuyProbe);
      await typeAndQuote('2');
      await waitFor(
        () =>
          expect(
            screen.getByTestId(PredictOrderFlowTestIds.OPPOSITE_POSITION_NOTE),
          ).toHaveTextContent(
            "This will sell 2 of your 5 Down shares. You'll hold 3 Down shares.",
            { exact: true },
          ),
        SHEET_LOAD,
      );

      replaceAmount('2', '8');
      await awaitQuote();
      await expectQuoteEnabled();

      expect(
        screen.getByTestId(PredictOrderFlowTestIds.OPPOSITE_POSITION_NOTE),
      ).toHaveTextContent(
        "This will sell your 5 Down shares. You'll hold 3 Up shares.",
        { exact: true },
      );
    }, 30000);

    it('uses localized Yes/No when the market labels both sides the same', async () => {
      const { position, LabelledBuyProbe } = makeLabelledMarket(
        'Wolves',
        'Wolves',
      );
      stubPositions([position]);
      stubUpDownQuotes();

      await openSheet(LabelledBuyProbe);
      await typeAndQuote('8');

      await waitFor(
        () =>
          expect(
            screen.getByTestId(PredictOrderFlowTestIds.OPPOSITE_POSITION_NOTE),
          ).toHaveTextContent(
            "This will sell your 5 No shares. You'll hold 3 Yes shares.",
            { exact: true },
          ),
        SHEET_LOAD,
      );
    }, 30000);

    it('falls back to localized sides when the market labels are empty', async () => {
      const { position, LabelledBuyProbe } = makeLabelledMarket('', '');
      stubPositions([position]);
      stubUpDownQuotes();

      await openSheet(LabelledBuyProbe);
      await typeAndQuote('2');

      await waitFor(
        () =>
          expect(
            screen.getByTestId(PredictOrderFlowTestIds.OPPOSITE_POSITION_NOTE),
          ).toHaveTextContent(
            "This will sell 2 of your 5 No shares. You'll hold 3 No shares.",
            { exact: true },
          ),
        SHEET_LOAD,
      );
    }, 30000);

    it('hides the note while the changed amount is re-quoting', async () => {
      stubPositions([downPosition]);
      let quoteNumber = 0;
      let releaseReQuote: (() => void) | undefined;
      fetchMock.mockImplementation(async (_url, init) => {
        noteQuoteRequested();
        quoteNumber += 1;
        const body = JSON.parse(init?.body as string) as {
          amount: string;
          marketId: string;
          side: string;
        };
        const reply = quoteFlatBook(body.amount, {
          priceCents: 90,
          balance: '123.12',
        });
        const responseBody = {
          ...(reply.body as Record<string, unknown>),
          previewId: `${String(quoteNumber).padStart(8, '0')}-1111-4222-8333-444455556666`,
          marketId: body.marketId,
          side: body.side,
        };
        let servedCounted = false;
        const makeResponse = (): Response => {
          const response = {
            ok: true,
            status: 200,
            json: async () => {
              if (!servedCounted) {
                servedCounted = true;
                quotesServed += 1;
              }
              return responseBody;
            },
          } as Response;
          response.clone = () => response;
          return response;
        };
        if (quoteNumber === 1) {
          return makeResponse();
        }
        return new Promise<Response>((resolve) => {
          releaseReQuote = () => resolve(makeResponse());
        });
      });

      await openSheet(UpDownBuyProbe);
      await typeAndQuote('2');
      await waitFor(
        () =>
          expect(
            screen.getByTestId(PredictOrderFlowTestIds.OPPOSITE_POSITION_NOTE),
          ).toHaveTextContent(
            "This will sell 2 of your 5 Down shares. You'll hold 3 Down shares.",
            { exact: true },
          ),
        SHEET_LOAD,
      );

      replaceAmount('2', '8');
      await awaitNextQuoteRequested();
      await waitFor(() =>
        expect(
          screen.queryByTestId(PredictOrderFlowTestIds.OPPOSITE_POSITION_NOTE),
        ).not.toBeOnTheScreen(),
      );

      await act(async () => releaseReQuote?.());
      await expectQuoteEnabled();
      await waitFor(
        () =>
          expect(
            screen.getByTestId(PredictOrderFlowTestIds.OPPOSITE_POSITION_NOTE),
          ).toHaveTextContent(
            "This will sell your 5 Down shares. You'll hold 3 Up shares.",
            { exact: true },
          ),
        SHEET_LOAD,
      );
    }, 30000);

    it.each([
      ['no Position', []],
      [
        'a Position on the same side',
        [makePredictNextPosition({ ...downPosition, side: 'yes' })],
      ],
      [
        'a Position in another Market',
        [
          makePredictNextPosition({
            ...downPosition,
            marketId: 'KXBTC15M-26NOV261830-15',
          }),
        ],
      ],
      [
        'a resolved opposite Position',
        [makePredictNextPosition({ ...downPosition, status: 'settled' })],
      ],
    ] as const)(
      'shows no note with %s',
      async (_name, positions) => {
        stubPositions(positions);
        stubUpDownQuotes();

        await openSheet(UpDownBuyProbe);
        await typeAndQuote('2');

        await waitFor(() =>
          expect(messengerCall).toHaveBeenCalledWith(
            'PredictPortfolioService:getPositions',
            KALSHI_VENUE_ID,
            { limit: 20 },
          ),
        );
        await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));

        expect(
          screen.queryByTestId(PredictOrderFlowTestIds.OPPOSITE_POSITION_NOTE),
        ).not.toBeOnTheScreen();
      },
      30000,
    );

    it('finds the held opposite Position on a later Positions page', async () => {
      stubBalance(undefined, '123.12', (cursor) => {
        if (cursor === undefined) {
          return {
            venueId: KALSHI_VENUE_ID,
            positions: [],
            nextCursor: 'page-2',
          };
        }
        if (cursor === 'page-2') {
          return { venueId: KALSHI_VENUE_ID, positions: [downPosition] };
        }
        throw new Error(`Unexpected Positions cursor: ${String(cursor)}`);
      });
      stubUpDownQuotes();

      await openSheet(UpDownBuyProbe);
      await typeAndQuote('2');

      await waitFor(
        () =>
          expect(
            screen.getByTestId(PredictOrderFlowTestIds.OPPOSITE_POSITION_NOTE),
          ).toHaveTextContent(
            "This will sell 2 of your 5 Down shares. You'll hold 3 Down shares.",
            { exact: true },
          ),
        SHEET_LOAD,
      );
      expect(messengerCall).toHaveBeenCalledWith(
        'PredictPortfolioService:getPositions',
        KALSHI_VENUE_ID,
        { limit: 20 },
        'page-2',
      );
    }, 30000);

    it('places the order directly from the Buy tap while the note is shown', async () => {
      const previewId = 'b3c2a1d0-1111-4222-8333-444455556666';
      stubPositions([downPosition]);
      stubFetch(
        (_url, init) => {
          const body = JSON.parse(init?.body as string) as {
            amount: string;
            marketId: string;
            side: string;
          };
          const reply = quoteFlatBook(body.amount, {
            priceCents: 90,
            balance: '123.12',
          });
          return {
            ...reply,
            body: {
              ...(reply.body as Record<string, unknown>),
              previewId,
              marketId: body.marketId,
              side: body.side,
            },
          };
        },
        {
          commit: () => ({
            body: makeReceipt({
              previewId,
              marketId: windowMarket.id,
              side: 'yes',
              requestedMaxSpend: '2.00',
              quotedContracts: 2,
              filledContracts: '2.00',
              actualSpend: '1.80',
              averageFillPrice: '0.9000',
              fee: '0.04',
              payoutExposure: '2.00',
            }),
          }),
        },
      );

      await openSheet(UpDownBuyProbe);
      await typeAndQuote('2');

      await waitFor(
        () =>
          expect(
            screen.getByTestId(PredictOrderFlowTestIds.OPPOSITE_POSITION_NOTE),
          ).toHaveTextContent(
            "This will sell 2 of your 5 Down shares. You'll hold 3 Down shares.",
            { exact: true },
          ),
        SHEET_LOAD,
      );
      const buy = screen.getByTestId(PredictOrderFlowTestIds.REVIEW);
      expect(buy).toHaveTextContent('Buy', { exact: true });
      fireEvent.press(buy);

      await screen.findByTestId(
        PredictOrderFlowTestIds.RECEIPT_FILLED,
        {},
        SHEET_LOAD,
      );
      expect(commitCalls()).toHaveLength(1);
    }, 30000);
  });

  describe('sell mode (Cash Out)', () => {
    const pressQuickContract = (key: string) =>
      fireEvent.press(
        screen.getByTestId(PredictOrderFlowTestIds.QUICK_CONTRACT(key)),
      );

    const typeContracts = (count: string) => {
      fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.AMOUNT_INPUT));
      for (const key of count.split('')) {
        pressKeypadKey(key);
      }
    };
    const typeCountAndQuote = enterAmountAndQuote(typeContracts);

    const stubEchoingSellPreview = () =>
      stubFetch((_url, init) => {
        const body = JSON.parse(String(init?.body)) as { contracts: string };
        return {
          body: makePredictNextSellPreview({
            requestedContracts: Number(body.contracts),
          }),
        };
      });

    /** Drives the sell flow to a Cash out the user can tap: type the count
     * and wait for the quote and the phone's check of what it would sign.
     * The count matches the stubbed Preview's echoed `requestedContracts`. */
    const quoteSellOrder = async (count = '75') => {
      await openSheet(SellProbe);
      await typeCountAndQuote(count);
    };

    /** The single Cash out tap: the approval and the Commit. */
    const cashOut = async (count = '75') => {
      await quoteSellOrder(count);
      fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.REVIEW));
    };

    it('keeps the partial-fill notice and Cash out button when signed out', async () => {
      await openSheet(SellProbe, { isSignedIn: false });

      expect(
        screen.getByTestId(PredictOrderFlowTestIds.PARTIAL_FILL_DISCLAIMER),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.REVIEW),
      ).toHaveTextContent('Cash out');
    });

    it('renders the held-quantity context with the bid priced in cents', async () => {
      stubEchoingSellPreview();

      await openSheet(SellProbe);

      expect(
        screen.getByText('Buffalo Bills vs. Kansas City Chiefs'),
      ).toBeOnTheScreen();
      const outcomeLabel = screen.getByTestId(
        PredictOrderFlowTestIds.OUTCOME_LABEL,
      );
      expect(within(outcomeLabel).getByText('Buffalo Bills')).toBeOnTheScreen();
      expect(within(outcomeLabel).getByText('· 53¢')).toBeOnTheScreen();
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.HELD_CONTRACTS),
      ).toHaveTextContent('You hold 75 shares');
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.NET_PROCEEDS_LINE),
      ).toHaveTextContent('Net proceeds $0.00');
      expect(screen.queryByTestId(PredictOrderFlowTestIds.TO_WIN)).toBeNull();
    });

    it('prices the header from the quote once it arrives', async () => {
      stubEchoingSellPreview();

      await openSheet(SellProbe);
      await typeCountAndQuote('75');

      expect(
        within(
          screen.getByTestId(PredictOrderFlowTestIds.OUTCOME_LABEL),
        ).getByText('· 48¢'),
      ).toBeOnTheScreen();
    });

    it('matches the buy sheet: buy-sized outcome label, pill chips, Cash out, venue terms, filled keys', async () => {
      stubEchoingSellPreview();

      await openSheet(SellProbe);

      // One held Position: no outcome to switch to, so no swap icon.
      expect(
        screen.queryByTestId('predict-order-flow-outcome-swap-icon'),
      ).toBeNull();
      expect(
        within(
          screen.getByTestId(PredictOrderFlowTestIds.OUTCOME_LABEL),
        ).getByText('Buffalo Bills'),
      ).toHaveStyle({ fontSize: 16 });
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.REVIEW),
      ).toHaveTextContent('Cash out', { exact: true });
      expect(
        await screen.findByText("By continuing, you accept Kalshi's terms."),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(PredictOrderFlowTestIds.QUICK_AMOUNT('10')),
      ).toBeNull();
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.QUICK_CONTRACT('half')),
      ).toHaveStyle({ height: 48 });

      fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.AMOUNT_INPUT));
      const background = (key: string) =>
        StyleSheet.flatten(
          screen.getByTestId(PredictOrderFlowTestIds.KEYPAD_KEY(key)).props
            .style,
        ).backgroundColor;
      expect(background('1')).toBeDefined();
      expect(background('delete')).toBe(background('1'));
    });

    it('renders Net proceeds with the info icon and opens Price details with the sell values', async () => {
      stubFetch(() => ({ body: makePredictNextSellPreview() }));

      await openSheet(SellProbe);
      const netProceeds = screen.getByTestId(
        PredictOrderFlowTestIds.NET_PROCEEDS_LINE,
      );
      expect(
        within(netProceeds).getByTestId(
          PredictOrderFlowTestIds.NET_PROCEEDS_INFO_ICON,
        ),
      ).toBeOnTheScreen();

      typeContracts('75');
      await awaitQuote();
      await expectQuoteEnabled();
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.NET_PROCEEDS_LINE),
      ).toHaveTextContent('Net proceeds $33.26');

      fireEvent.press(
        screen.getByTestId(PredictOrderFlowTestIds.NET_PROCEEDS_INFO_ICON),
      );

      const details = within(
        screen.getByTestId(PredictOrderFlowTestIds.BREAKDOWN),
      );
      expect(
        details.getByTestId(PredictOrderFlowTestIds.BREAKDOWN_HEADER),
      ).toHaveTextContent('Price details');
      expect(
        details.getByText(
          '~70 shares at 48¢ each. Final amount may vary based on order book availability.',
        ),
      ).toBeOnTheScreen();
      expect(
        details.getByTestId(PredictOrderFlowTestIds.DETAILS_ORDER_AMOUNT),
      ).toHaveTextContent('$33.60');
      expect(
        details.getByTestId(PredictOrderFlowTestIds.DETAILS_METAMASK_FEE),
      ).toHaveTextContent('$0.17');
      expect(
        details.getByTestId(PredictOrderFlowTestIds.DETAILS_EXCHANGE_FEE),
      ).toHaveTextContent('$0.17');
      expect(
        details.getByTestId(PredictOrderFlowTestIds.DETAILS_TOTAL),
      ).toHaveTextContent('$33.26');

      fireEvent.press(
        details.getByTestId(PredictOrderFlowTestIds.BREAKDOWN_CLOSE),
      );
      await waitFor(() =>
        expect(
          screen.queryByTestId(PredictOrderFlowTestIds.BREAKDOWN),
        ).not.toBeOnTheScreen(),
      );
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.SHEET),
      ).toBeOnTheScreen();
    });

    it('keeps Net proceeds inert until a quote exists', async () => {
      stubEchoingSellPreview();

      await openSheet(SellProbe);
      fireEvent.press(
        screen.getByTestId(PredictOrderFlowTestIds.NET_PROCEEDS_LINE),
      );
      expect(
        screen.queryByTestId(PredictOrderFlowTestIds.BREAKDOWN),
      ).not.toBeOnTheScreen();
    });

    it('enters hundredths with a decimal key, where a leading zero only starts a fraction', async () => {
      stubEchoingSellPreview();

      await openSheet(SellProbe);
      fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.AMOUNT_INPUT));

      expect(
        screen.getByTestId(PredictOrderFlowTestIds.KEYPAD_KEY('.')),
      ).toBeOnTheScreen();
      pressKeypadKey('0');
      pressKeypadKey('7');
      pressKeypadKey('5');
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.AMOUNT_INPUT),
      ).toHaveTextContent('0');
      pressKeypadKey('.');
      pressKeypadKey('7');
      pressKeypadKey('5');
      pressKeypadKey('5');
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.AMOUNT_INPUT),
      ).toHaveTextContent('0.75');
    });

    it('sends the sell intent with whole contracts to the preview route', async () => {
      stubEchoingSellPreview();

      await openSheet(SellProbe);
      typeContracts('70');
      await awaitQuote();
      await expectQuoteEnabled();

      const calls = previewCalls();
      expect(calls).toHaveLength(1);
      expect(calls[0]?.body).toEqual({
        marketId: 'KXTEST-26-A',
        side: 'yes',
        action: 'sell',
        contracts: '70',
        idempotencyKey: expect.any(String),
      });
    });

    it('sets quick-sell chips to counts floored to hundredths: 25%, 50%, and Max', async () => {
      stubEchoingSellPreview();

      await openSheet(SellProbe);
      pressQuickContract('quarter');
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.AMOUNT_INPUT),
      ).toHaveTextContent('18.75');

      pressQuickContract('half');
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.AMOUNT_INPUT),
      ).toHaveTextContent('37.5');

      pressQuickContract('max');
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.AMOUNT_INPUT),
      ).toHaveTextContent('75');

      await awaitQuote();
      await expectQuoteEnabled();
      expect(previewCalls()).toHaveLength(1);
      expect(previewCalls()[0]?.body).toEqual({
        marketId: 'KXTEST-26-A',
        side: 'yes',
        action: 'sell',
        contracts: '75',
        idempotencyKey: expect.any(String),
      });
    });

    it("disables fraction chips below the profile's minimum, keeping Max", async () => {
      stubEchoingSellPreview();

      // 3 contracts: 25% is 0.75, below the v1 profile's one-contract
      // minimum, so it would only trigger the minimum-count error and is
      // disabled; Max always stays available.
      await openSheet(sellProbeWithMax(3));
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.QUICK_CONTRACT('quarter')),
      ).toBeDisabled();
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.QUICK_CONTRACT('max')),
      ).toBeEnabled();
    });

    it('enables the 25% chip once its floored count reaches one contract', async () => {
      stubEchoingSellPreview();

      await openSheet(sellProbeWithMax(4));
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.QUICK_CONTRACT('quarter')),
      ).toBeEnabled();
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.QUICK_CONTRACT('max')),
      ).toBeEnabled();
    });

    it('renders fractional venue fills exactly as the venue reported them', async () => {
      // Authoritative execution evidence beats whole-contract cosmetics: a
      // venue-reported 2.5 fill renders 2.5, never a floored count.
      stubFetch(() => ({ body: makePredictNextSellPreview() }), {
        commit: () => ({
          body: makePredictNextSellReceipt({
            status: 'partially_filled',
            quotedContracts: 6,
            filledContracts: '2.50',
            averageFillPrice: '0.6000',
            fee: '0.05',
            actualProceeds: '1.50',
            netProceeds: '1.45',
          }),
        }),
      });

      await cashOut();

      await waitFor(() =>
        expect(
          screen.getByTestId(PredictOrderFlowTestIds.RECEIPT_PARTIALLY_FILLED),
        ).toBeOnTheScreen(),
      );
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.REMAINDER),
      ).toHaveTextContent(/2.5 of 6 shares sold/);
      expect(
        screen.getByText(/other 3.5 remain in your position/),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.POSITION_CONTEXT),
      ).toHaveTextContent('You sold 2.5 Buffalo Bills shares');
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.FILLED_CONTRACTS),
      ).toHaveTextContent('2.5');
    }, 30000);

    it('prevents an over-sell locally before any quote', async () => {
      stubEchoingSellPreview();

      await openSheet(SellProbe);
      typeContracts('80');

      expect(
        await screen.findByTestId(
          PredictOrderFlowTestIds.CONTRACTS_INPUT_ERROR,
        ),
      ).toHaveTextContent('You can sell up to 75 shares.');
      expect(screen.getByTestId(PredictOrderFlowTestIds.REVIEW)).toBeDisabled();
      expect(previewCalls()).toHaveLength(0);

      // Recovering with the Max chip quotes the full position.
      pressQuickContract('max');
      await awaitQuote();
      await expectQuoteEnabled();
      expect(previewCalls()).toHaveLength(1);
    });

    it('rejects a zero count with an inline message', async () => {
      stubEchoingSellPreview();

      await openSheet(SellProbe);
      typeContracts('0');

      expect(
        await screen.findByTestId(
          PredictOrderFlowTestIds.CONTRACTS_INPUT_ERROR,
        ),
      ).toHaveTextContent('Enter a share count of at least 1.');
      expect(screen.getByTestId(PredictOrderFlowTestIds.REVIEW)).toBeDisabled();
      expect(previewCalls()).toHaveLength(0);
    });

    describe('a fractional Position (PRED-1664)', () => {
      const fractionalPosition =
        (shares: string): React.ComponentType =>
        () => (
          <CashOutProbe
            position={{ ...sellPosition, shares: shares as PredictAmount }}
          />
        );

      /** Echoes the requested count, as predict-api does for a deep book. */
      const stubFractionalSell = () =>
        stubFetch(
          (_url, init) => {
            const { contracts } = JSON.parse(
              typeof init?.body === 'string' ? init.body : '{}',
            ) as { contracts: string };
            return {
              body: makePredictNextSellPreview({
                requestedContracts: Number(contracts),
                estimatedContracts: Number(contracts),
              }),
            };
          },
          { commit: () => ({ body: makePredictNextSellReceipt() }) },
        );

      const enteredCount = () =>
        screen.getByTestId(PredictOrderFlowTestIds.AMOUNT_INPUT);

      const expectCashOutEnabled = async () => {
        await awaitQuote();
        await expectQuoteEnabled();
      };

      it('states the exact holding and sets it with Max, then signs every hundredth', async () => {
        stubFractionalSell();

        await openSheet(fractionalPosition('6.45'));
        expect(
          screen.getByTestId(PredictOrderFlowTestIds.HELD_CONTRACTS),
        ).toHaveTextContent('You hold 6.45 shares');
        pressQuickContract('max');
        expect(enteredCount()).toHaveTextContent('6.45');
        await expectCashOutEnabled();
        fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.REVIEW));

        await waitFor(() => expect(commitCalls()).toHaveLength(1));
        expect(previewCalls()[0]?.body).toMatchObject({ contracts: '6.45' });
        expect(commitCalls()[0]?.body).toMatchObject({
          count: '6.45',
          side: 'ask',
          reduce_only: true,
        });
      });

      it('keeps one whole contract as the minimum until the signing rules are read', async () => {
        stubFractionalSell();
        jest
          .spyOn(Engine.context.PredictOrderService, 'getMinimumSellContracts')
          .mockReturnValue(new Promise(() => undefined));

        await openSheet(fractionalPosition('2'));
        typeContracts('0.5');

        await waitFor(() =>
          expect(
            screen.getByTestId(PredictOrderFlowTestIds.CONTRACTS_INPUT_ERROR),
          ).toHaveTextContent('Enter a share count of at least 1.'),
        );
        expect(
          screen.getByTestId(PredictOrderFlowTestIds.QUICK_CONTRACT('quarter')),
        ).toBeDisabled();
        expect(previewCalls()).toHaveLength(0);
      });

      it('names the profile minimum when the profile signs whole contracts only', async () => {
        stubFractionalSell();

        await openSheet(fractionalPosition('0.45'));
        expect(
          screen.getByTestId(PredictOrderFlowTestIds.HELD_CONTRACTS),
        ).toHaveTextContent('You hold 0.45 shares');
        pressQuickContract('max');

        expect(enteredCount()).toHaveTextContent('0.45');
        await waitFor(() =>
          expect(
            screen.getByTestId(PredictOrderFlowTestIds.CONTRACTS_INPUT_ERROR),
          ).toHaveTextContent('Enter a share count of at least 1.'),
        );
        expect(
          screen.getByTestId(PredictOrderFlowTestIds.REVIEW),
        ).toBeDisabled();
        expect(previewCalls()).toHaveLength(0);
      });

      describe('under a profile whose count minimum is 0.01', () => {
        beforeEach(() => {
          installPredictNextVenueProfile(TEST_VENUE_PROFILE_V2_RAW);
        });

        it('enables fraction chips at counts below one contract', async () => {
          stubFractionalSell();

          await openSheet(fractionalPosition('0.45'));
          await waitFor(() =>
            expect(
              screen.getByTestId(
                PredictOrderFlowTestIds.QUICK_CONTRACT('quarter'),
              ),
            ).toBeEnabled(),
          );
          pressQuickContract('quarter');
          expect(enteredCount()).toHaveTextContent('0.11');
          pressQuickContract('half');
          expect(enteredCount()).toHaveTextContent('0.22');
        });

        it('disables a fraction chip whose count floors to zero', async () => {
          stubFractionalSell();

          // 25% of 0.03 is 0.0075, which floors to 0; 50% is 0.01.
          await openSheet(fractionalPosition('0.03'));
          await waitFor(() =>
            expect(
              screen.getByTestId(
                PredictOrderFlowTestIds.QUICK_CONTRACT('half'),
              ),
            ).toBeEnabled(),
          );
          expect(
            screen.getByTestId(
              PredictOrderFlowTestIds.QUICK_CONTRACT('quarter'),
            ),
          ).toBeDisabled();
        });

        it('cashes out a Position below one contract in full', async () => {
          stubFractionalSell();

          await openSheet(fractionalPosition('0.45'));
          pressQuickContract('max');
          await expectCashOutEnabled();
          fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.REVIEW));

          await waitFor(() => expect(commitCalls()).toHaveLength(1));
          expect(previewCalls()[0]?.body).toMatchObject({ contracts: '0.45' });
          expect(commitCalls()[0]?.body).toMatchObject({ count: '0.45' });
        });

        it('types 0 then . then 5 as a 0.5-share sell, never 5', async () => {
          stubFractionalSell();

          await openSheet(fractionalPosition('6.45'));
          typeContracts('0.5');
          expect(enteredCount()).toHaveTextContent('0.5');
          await expectCashOutEnabled();
          fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.REVIEW));

          await waitFor(() => expect(commitCalls()).toHaveLength(1));
          expect(previewCalls()).toHaveLength(1);
          expect(previewCalls()[0]?.body).toMatchObject({ contracts: '0.5' });
          expect(commitCalls()[0]?.body).toMatchObject({ count: '0.50' });
        });

        it('keeps 0 then 5 at 0 instead of a five-share sell', async () => {
          stubFractionalSell();

          await openSheet(fractionalPosition('6.45'));
          typeContracts('05');

          expect(enteredCount()).toHaveTextContent('0');
          await waitFor(() =>
            expect(
              screen.getByTestId(PredictOrderFlowTestIds.CONTRACTS_INPUT_ERROR),
            ).toHaveTextContent('Enter a share count of at least 0.01.'),
          );
          expect(previewCalls()).toHaveLength(0);
        });
      });
    });

    it('surfaces the backend over-sell error as a product state', async () => {
      stubFetch(() => ({
        status: 422,
        body: {
          code: 'insufficient_position',
          message: 'Not enough shares in this position.',
        },
      }));

      await openSheet(SellProbe);
      typeContracts('70');

      await awaitQuote();
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.ERROR),
      ).toBeOnTheScreen();
      expect(
        screen.getByText('Not enough shares in this position.'),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.REFRESH),
      ).toBeOnTheScreen();
    });

    it('shows the signed full-fill proceeds and the partial-fill disclaimer before Cash out is tapped', async () => {
      stubFetch(() => ({ body: makePredictNextSellPreview() }));

      await openSheet(SellProbe);
      // The caveat is on the sheet itself, beside Cash out, from the start.
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.PARTIAL_FILL_DISCLAIMER),
      ).toHaveTextContent(
        strings('predict_next.order_preview.partial_fill_proceeds_description'),
      );

      typeContracts('75');
      await awaitQuote();
      await expectQuoteEnabled();
      fireEvent.press(
        screen.getByTestId(PredictOrderFlowTestIds.NET_PROCEEDS_LINE),
      );
      const details = within(
        screen.getByTestId(PredictOrderFlowTestIds.BREAKDOWN),
      );
      expect(
        details.getByText(
          strings('predict_next.order_preview.proceeds_if_fully_filled'),
        ),
      ).toBeOnTheScreen();
      // The figure the Cash out tap approves is the bound the phone signs:
      // all 75 offered contracts at the 40¢ limit less the 2¢ fee ceiling,
      // not the quote's $33.26 estimate.
      expect(
        details.getByTestId(PredictOrderFlowTestIds.SIGNED_PROCEEDS),
      ).toHaveTextContent('$28.50');
      expect(
        details.getByTestId(PredictOrderFlowTestIds.DETAILS_TOTAL),
      ).toHaveTextContent('$33.26');
      expect(
        details.queryByTestId(PredictOrderFlowTestIds.MAX_COST),
      ).toBeNull();
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.PARTIAL_FILL_DISCLAIMER),
      ).toBeOnTheScreen();
      expect(screen.getByTestId(PredictOrderFlowTestIds.REVIEW)).toBeEnabled();
      expect(commitCalls()).toHaveLength(0);
    }, 30000);

    it('commits the checked preview on a single Cash out tap, with no approval step', async () => {
      stubFetch(() => ({ body: makePredictNextSellPreview() }), {
        commit: () => ({ body: makePredictNextSellReceipt() }),
      });
      const commit = jest.spyOn(
        Engine.context.PredictOrderService,
        'commitPreview',
      );

      await quoteSellOrder();
      expect(commit).not.toHaveBeenCalled();
      fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.REVIEW));

      expect(
        screen.getByTestId(PredictOrderFlowTestIds.SUBMITTING),
      ).toBeOnTheScreen();
      await screen.findByTestId(PredictOrderFlowTestIds.RECEIPT_FILLED);
      expect(commit).toHaveBeenCalledTimes(1);
      expect(commit).toHaveBeenCalledWith(
        KALSHI_VENUE_ID,
        'b3c2a1d0-1111-4222-8333-444455556666',
        { kind: 'user-approved' },
      );
      expect(commitCalls()).toHaveLength(1);
      expect(commitCalls()[0]?.body).toMatchObject({
        ticker: 'KXTEST-26-A',
        count: '75.00',
        reduce_only: true,
      });
      expect(screen.queryByText('Approve & submit')).toBeNull();
    }, 30000);

    it('places one order when Cash out is tapped twice before the sheet re-renders', async () => {
      stubFetch(() => ({ body: makePredictNextSellPreview() }), {
        commit: () => ({ body: makePredictNextSellReceipt() }),
        commitDelayMs: 150,
      });

      await quoteSellOrder();
      const cta = screen.getByTestId(PredictOrderFlowTestIds.REVIEW);
      // Both presses dispatch from the same rendered button, before the
      // Submitting state replaces it.
      act(() => {
        fireEvent.press(cta);
        fireEvent.press(cta);
      });

      await screen.findByTestId(PredictOrderFlowTestIds.RECEIPT_FILLED);
      expect(commitCalls()).toHaveLength(1);
    }, 30000);

    it('keeps Cash out disabled until the phone has checked what it would sign', async () => {
      stubFetch(() => ({ body: makePredictNextSellPreview() }));
      const service = Engine.context.PredictOrderService;
      const review = service.reviewPreview.bind(service);
      let releaseReview: () => void = () => undefined;
      const reviewGate = new Promise<void>((resolve) => {
        releaseReview = resolve;
      });
      jest
        .spyOn(service, 'reviewPreview')
        .mockImplementation(async (venueId, previewId) => {
          await reviewGate;
          return review(venueId, previewId);
        });

      await openSheet(SellProbe);
      typeContracts('75');
      await awaitQuote();
      await waitFor(() =>
        expect(
          screen.getByTestId(PredictOrderFlowTestIds.NET_PROCEEDS_LINE),
        ).toHaveTextContent('Net proceeds $33.26'),
      );

      expect(screen.getByTestId(PredictOrderFlowTestIds.REVIEW)).toBeDisabled();
      fireEvent.press(
        screen.getByTestId(PredictOrderFlowTestIds.NET_PROCEEDS_LINE),
      );
      const details = within(
        screen.getByTestId(PredictOrderFlowTestIds.BREAKDOWN),
      );
      expect(
        details.getByTestId(PredictOrderFlowTestIds.SIGNED_PROCEEDS),
      ).toHaveTextContent('—');
      fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.REVIEW));

      await act(async () => releaseReview());
      await waitFor(() =>
        expect(
          screen.getByTestId(PredictOrderFlowTestIds.REVIEW),
        ).toBeEnabled(),
      );
      expect(
        details.getByTestId(PredictOrderFlowTestIds.SIGNED_PROCEEDS),
      ).toHaveTextContent('$28.50');
      expect(commitCalls()).toHaveLength(0);
    }, 30000);

    it('keeps Cash out disabled with the reason when the signing profile refuses the quote', async () => {
      // A 0¢ limit is outside the profile's 1¢–99¢ outcome bound, so the
      // phone has no order it may sign. The refreshed quote is signable.
      let quotes = 0;
      stubFetch(() => {
        quotes += 1;
        return {
          body: makePredictNextSellPreview(
            quotes === 1
              ? { limitPrice: '0.0000' }
              : { previewId: 'cccccccc-1111-4222-8333-444455556666' },
          ),
        };
      });

      await openSheet(SellProbe);
      typeContracts('75');

      await awaitQuote();
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.ERROR),
      ).toHaveTextContent('A quote is unavailable right now.');
      expect(screen.queryByTestId(PredictOrderFlowTestIds.REVIEW)).toBeNull();
      expect(commitCalls()).toHaveLength(0);

      fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.REFRESH));
      await awaitQuote();
      await expectQuoteEnabled();
      expect(screen.queryByTestId(PredictOrderFlowTestIds.ERROR)).toBeNull();
      expect(previewCalls()).toHaveLength(2);
      expect(commitCalls()).toHaveLength(0);
    }, 30000);

    it('disables Cash out once a live quote expires, and refreshes it', async () => {
      stubFetch(() => ({
        body: makePredictNextSellPreview({
          expiresAt: new Date(
            Date.now() + (previewCalls().length === 1 ? 1200 : 60_000),
          ).toISOString(),
        }),
      }));

      await openSheet(SellProbe);
      typeContracts('75');

      expect(
        await screen.findByTestId(
          PredictOrderFlowTestIds.EXPIRED,
          {},
          SHEET_LOAD,
        ),
      ).toBeOnTheScreen();
      expect(screen.queryByTestId(PredictOrderFlowTestIds.REVIEW)).toBeNull();

      fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.REFRESH));
      await awaitQuote();
      expect(previewCalls()).toHaveLength(2);
      await expectQuoteEnabled();
      expect(commitCalls()).toHaveLength(0);
    }, 30000);

    it.each([
      [
        'preview_expired',
        410,
        'Order Preview has expired; request a fresh quote.',
      ],
      [
        'venue_preview_mismatch',
        403,
        'The signed order does not match the quote.',
      ],
    ])(
      'degrades a %s Cash Out to Refresh on the sheet and re-quotes',
      async (code, status, message) => {
        stubFetch(
          () => ({
            body: makePredictNextSellPreview({
              previewId: `${String(previewCalls().length).padStart(8, '0')}-1111-4222-8333-444455556666`,
            }),
          }),
          {
            commit: () => ({
              status,
              body: { code, message, outcome: 'not_placed' },
            }),
          },
        );

        await cashOut();

        await waitFor(() =>
          expect(
            screen.getByTestId(PredictOrderFlowTestIds.EXPIRED),
          ).toBeOnTheScreen(),
        );
        expect(screen.queryByTestId(PredictOrderFlowTestIds.ERROR)).toBeNull();
        expect(screen.queryByTestId(PredictOrderFlowTestIds.REVIEW)).toBeNull();
        expect(commitCalls()).toHaveLength(1);
        await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
        expect(previewCalls()).toHaveLength(1);

        fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.REFRESH));
        await awaitQuote();
        await expectQuoteEnabled();
        expect(previewCalls()).toHaveLength(2);
        expect(commitCalls()).toHaveLength(1);
      },
      30000,
    );

    it('settles an ambiguous Cash Out on its receipt from one immediate read', async () => {
      let commits = 0;
      stubFetch(() => ({ body: makePredictNextSellPreview() }), {
        commit: () => {
          commits += 1;
          return commits === 1
            ? { status: 500, body: {} }
            : { body: makePredictNextSellReceipt() };
        },
      });
      const commit = jest.spyOn(
        Engine.context.PredictOrderService,
        'commitPreview',
      );

      await cashOut();

      await screen.findByTestId(
        PredictOrderFlowTestIds.RECEIPT_FILLED,
        {},
        SHEET_LOAD,
      );
      expect(screen.queryByTestId(PredictOrderFlowTestIds.ERROR)).toBeNull();
      expect(observeCalls()).toHaveLength(1);
      expect(commitCalls()).toHaveLength(1);
      expect(previewCalls()).toHaveLength(1);
      expect(commit).toHaveBeenLastCalledWith(
        KALSHI_VENUE_ID,
        'b3c2a1d0-1111-4222-8333-444455556666',
      );
    }, 30000);

    it('shows a Cash Out refused before it was placed inline, retries the same preview, and re-quotes on a count edit', async () => {
      let commits = 0;
      stubFetch(
        (_url, init) => {
          const body = JSON.parse(init?.body as string) as {
            contracts: string;
          };
          return {
            body: makePredictNextSellPreview({
              previewId: `${String(previewCalls().length).padStart(8, '0')}-1111-4222-8333-444455556666`,
              requestedContracts: Number(body.contracts),
            }),
          };
        },
        {
          commit: () => {
            commits += 1;
            return {
              status: 503,
              body: {
                code: 'venue_unavailable',
                message: 'Venue unavailable.',
                outcome: 'not_placed',
              },
            };
          },
        },
      );

      await cashOut();

      expect(
        await screen.findByTestId(PredictOrderFlowTestIds.ERROR),
      ).toHaveTextContent('This prediction venue is unavailable.');
      expect(screen.getByTestId(PredictOrderFlowTestIds.REVIEW)).toBeEnabled();
      fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.REVIEW));
      await waitFor(() => expect(commits).toBe(2));
      await waitFor(() =>
        expect(
          screen.getByTestId(PredictOrderFlowTestIds.REVIEW),
        ).toBeEnabled(),
      );
      expect(new Set(commitCalls().map((call) => call.url)).size).toBe(1);
      expect(previewCalls()).toHaveLength(1);

      fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.AMOUNT_INPUT));
      pressKeypadKey('delete');

      expect(screen.queryByTestId(PredictOrderFlowTestIds.ERROR)).toBeNull();
      await awaitQuote();
      expect(previewCalls()).toHaveLength(2);
      await expectQuoteEnabled();
      expect(commitCalls()).toHaveLength(2);

      // A quick-contract chip releases the refused Commit the same way.
      fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.REVIEW));
      expect(
        await screen.findByTestId(PredictOrderFlowTestIds.ERROR),
      ).toBeOnTheScreen();
      expect(commitCalls()).toHaveLength(3);
      pressQuickContract('half');

      expect(screen.queryByTestId(PredictOrderFlowTestIds.ERROR)).toBeNull();
      await awaitQuote();
      expect(previewCalls()).toHaveLength(3);
      expect(previewCalls()[2]?.body).toMatchObject({ contracts: '37.5' });
      await expectQuoteEnabled();
      expect(commitCalls()).toHaveLength(3);
    }, 30000);

    it('renders a full sell receipt with the sold contracts and net proceeds', async () => {
      stubFetch(() => ({ body: makePredictNextSellPreview() }), {
        commit: () => ({ body: makePredictNextSellReceipt() }),
      });

      await cashOut();

      await waitFor(() =>
        expect(
          screen.getByTestId(PredictOrderFlowTestIds.RECEIPT_FILLED),
        ).toBeOnTheScreen(),
      );
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.POSITION_CONTEXT),
      ).toHaveTextContent('You sold 70 Buffalo Bills shares');
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.FILLED_CONTRACTS),
      ).toHaveTextContent('70');
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.AVERAGE_FILL_PRICE),
      ).toHaveTextContent('48¢');
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.PROCEEDS),
      ).toHaveTextContent('$33.60');
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.NET_PROCEEDS),
      ).toHaveTextContent('$33.26');
      expect(
        screen.queryByTestId(PredictOrderFlowTestIds.ACTUAL_SPEND),
      ).toBeNull();
      expect(
        screen.queryByTestId(PredictOrderFlowTestIds.PAYOUT_EXPOSURE),
      ).toBeNull();
    }, 30000);

    it('renders a partial sell below the conditional full-fill total and keeps the unsold remainder', async () => {
      stubFetch(
        () => ({
          body: makePredictNextSellPreview({
            requestedContracts: 10,
            estimatedContracts: 10,
            averagePrice: '0.6000',
            limitPrice: '0.5600',
            fee: '0.10',
            feeBreakdown: [{ source: 'venue', amount: '0.10' }],
            estimatedProceeds: '6.00',
            estimatedNetProceeds: '5.90',
          }),
        }),
        {
          commit: () => ({
            body: makePredictNextSellReceipt({
              status: 'partially_filled',
              quotedContracts: 10,
              filledContracts: '1.00',
              averageFillPrice: '0.6000',
              fee: '0.01',
              actualProceeds: '0.60',
              netProceeds: '0.59',
            }),
          }),
        },
      );

      await quoteSellOrder('10');

      // Ten contracts at the signed 56¢ floor less the 2¢ fee ceiling:
      // $5.40 applies to a full fill. The one-contract fill below earns
      // $0.59, above that floor's $0.54 per contract.
      fireEvent.press(
        screen.getByTestId(PredictOrderFlowTestIds.NET_PROCEEDS_LINE),
      );
      const details = within(
        screen.getByTestId(PredictOrderFlowTestIds.BREAKDOWN),
      );
      expect(
        details.getByTestId(PredictOrderFlowTestIds.SIGNED_PROCEEDS),
      ).toHaveTextContent('$5.40');
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.PARTIAL_FILL_DISCLAIMER),
      ).toBeOnTheScreen();
      fireEvent.press(
        details.getByTestId(PredictOrderFlowTestIds.BREAKDOWN_CLOSE),
      );
      await waitFor(() =>
        expect(
          screen.queryByTestId(PredictOrderFlowTestIds.BREAKDOWN),
        ).not.toBeOnTheScreen(),
      );

      fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.REVIEW));

      await waitFor(() =>
        expect(
          screen.getByTestId(PredictOrderFlowTestIds.RECEIPT_PARTIALLY_FILLED),
        ).toBeOnTheScreen(),
      );
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.REMAINDER),
      ).toHaveTextContent(/1 of 10 shares sold/);
      expect(
        screen.getByText(/other 9 remain in your position/),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.POSITION_CONTEXT),
      ).toHaveTextContent('You sold 1 Buffalo Bills shares');
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.NET_PROCEEDS),
      ).toHaveTextContent('$0.59');
      expect(
        screen.queryByText(
          strings('predict_next.order_preview.proceeds_if_fully_filled'),
        ),
      ).toBeNull();
      expect(
        screen.queryByText(
          strings(
            'predict_next.order_preview.partial_fill_proceeds_description',
          ),
        ),
      ).toBeNull();
    }, 30000);

    it('renders a zero sell with the Order-not-filled treatment and a re-quote', async () => {
      stubFetch(() => ({ body: makePredictNextSellPreview() }), {
        commit: () => ({ body: makeUnresolvedSellReceipt('not_filled') }),
      });

      await cashOut();

      await waitFor(() =>
        expect(
          screen.getByTestId(PredictOrderFlowTestIds.RECEIPT_NOT_FILLED),
        ).toBeOnTheScreen(),
      );
      expect(screen.getByText(/couldn't sell at 48¢/)).toBeOnTheScreen();
      expect(screen.getByText(/Nothing was sold/)).toBeOnTheScreen();
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.REQUOTE),
      ).toBeOnTheScreen();

      fireEvent.press(screen.getByTestId(PredictOrderFlowTestIds.REQUOTE));
      await awaitQuote();
      expect(previewCalls()).toHaveLength(2);
    }, 30000);

    it('renders a rejected sell honestly: nothing sold, position untouched', async () => {
      stubFetch(() => ({ body: makePredictNextSellPreview() }), {
        commit: () => ({ body: makeUnresolvedSellReceipt('rejected') }),
      });

      await cashOut();

      await waitFor(() =>
        expect(
          screen.getByTestId(PredictOrderFlowTestIds.RECEIPT_REJECTED),
        ).toBeOnTheScreen(),
      );
      expect(
        screen.getByText(/Nothing was sold and your position is untouched/),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.REQUOTE),
      ).toBeOnTheScreen();
    }, 30000);

    it('keeps checking an unresolved sell receipt by reading the same preview', async () => {
      let commits = 0;
      stubFetch(() => ({ body: makePredictNextSellPreview() }), {
        commit: () => {
          commits += 1;
          return commits === 1
            ? { body: makeUnresolvedSellReceipt('reconciliation_required') }
            : { body: makePredictNextSellReceipt() };
        },
      });

      await cashOut();

      await waitFor(() =>
        expect(
          screen.getByTestId(PredictOrderFlowTestIds.RECEIPT_RECONCILING),
        ).toBeOnTheScreen(),
      );
      expect(commitCalls()).toHaveLength(1);

      fireEvent.press(
        screen.getByTestId(PredictOrderFlowTestIds.KEEP_CHECKING),
      );
      await waitFor(() =>
        expect(
          screen.getByTestId(PredictOrderFlowTestIds.RECEIPT_FILLED),
        ).toBeOnTheScreen(),
      );
      // One signed Commit; checking again reads the same Preview's receipt.
      expect(commitCalls()).toHaveLength(1);
      expect(observeCalls()).toContainEqual(
        expect.stringContaining('/orders/b3c2a1d0-1111-4222-8333-444455556666'),
      );
    }, 30000);

    it('announces a failed Cash Out commit on the Cash Out sheet to screen readers', async () => {
      const announce = jest.spyOn(
        AccessibilityInfo,
        'announceForAccessibility',
      );
      announce.mockClear();
      stubFetch(() => ({ body: makePredictNextSellPreview() }), {
        commit: () => ({
          status: 503,
          body: {
            code: 'venue_unavailable',
            message: 'Venue unavailable.',
            outcome: 'not_placed',
          },
        }),
      });

      await cashOut();

      const error = await screen.findByTestId(PredictOrderFlowTestIds.ERROR);
      expect(error).toHaveProp('accessibilityRole', 'alert');
      expect(announce).toHaveBeenCalledTimes(1);
      expect(announce).toHaveBeenCalledWith(
        'This prediction venue is unavailable.',
      );
    }, 30000);

    it('falls back to Position catalog context and keeps fractional shares when opened without a live Event', async () => {
      stubEchoingSellPreview();
      const contextPosition = makePredictNextPosition({
        venueId: KALSHI_VENUE_ID,
        marketId: 'KXTEST-26-A',
        side: 'yes',
        shares: '12.90',
        context: {
          eventId: 'event-1',
          eventTitle: 'Catalog Event Title',
          marketQuestion: 'Rhamondre Stevenson: 60+',
          outcomeLabel: 'Yes',
          marketLabels: ['Rhamondre Stevenson', '60+'],
        },
      });
      const PortfolioCashOutProbe = () => {
        const { openCashOut } = usePredictOrderFlow();
        return (
          <Button
            testID={PROBE_BUTTON}
            onPress={() =>
              openCashOut(contextPosition, undefined, 'event_position_card')
            }
          >
            <Text>Open order flow</Text>
          </Button>
        );
      };

      await openSheet(PortfolioCashOutProbe);

      expect(screen.getByText('Catalog Event Title')).toBeOnTheScreen();
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.OUTCOME_LABEL),
      ).toHaveTextContent('Yes · Rhamondre Stevenson · 60+', { exact: true });
      expect(
        screen.getByTestId(PredictOrderFlowTestIds.HELD_CONTRACTS),
      ).toHaveTextContent('You hold 12.9 shares');
    });
  });
});
