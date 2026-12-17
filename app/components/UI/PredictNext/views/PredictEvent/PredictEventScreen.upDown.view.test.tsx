import '../../../../../../tests/component-view/mocks';
import { lightTheme } from '@metamask/design-tokens';
import {
  makePredictNextPosition,
  mockPredictNextMessenger,
} from '../../../../../../tests/component-view/fixtures/predictNext';
import { renderPredictEventScreen } from '../../../../../../tests/component-view/renderers/predictNext';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import Engine from '../../../../../core/Engine';
import { analytics } from '../../../../../util/analytics/analytics';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import { ButtonIcon } from '@metamask/design-system-react-native';
import { Share, StyleSheet } from 'react-native';
import CapsuleGlass from '../../../../../component-library/components-temp/CapsuleGlass';
import { getTotalMemorySync } from 'react-native-device-info';
import NetInfo from '@react-native-community/netinfo';
import type NetInfoMock from '../../../../../__mocks__/@react-native-community/netinfo';
import cryptoUpDownDeterminedEvent from '../../contracts/v1/fixtures/crypto-up-down-determined-event.json';
import cryptoUpDownLiveFeed from '../../contracts/v1/fixtures/crypto-up-down-live-feed.json';
import cryptoUpDownPriceTbdFeed from '../../contracts/v1/fixtures/crypto-up-down-live-feed-price-tbd.json';
import cryptoUpDownSettledEvent from '../../contracts/v1/fixtures/crypto-up-down-settled-event.json';
import {
  parsePredictEvent,
  parsePredictFeed,
} from '../../contracts/v1/marketData';
import { MarketStandardCardTestIds } from '../../events/markets/MarketStandardCard.testIds';
import type {
  PredictDecimal,
  PredictEntityId,
  PredictEvent,
  PredictTimestamp,
  PredictMarket,
  PredictVenueId,
} from '../../types';
import { PredictOrderFlowTestIds } from '../PredictOrderFlow/internal/PredictOrderFlow.testIds';
import { EventMarketListTestIds } from './internal/EventMarketList.testIds';
import { PredictMarketHistoryTestIds } from './internal/PredictMarketHistory.testIds';
import { WindowSettlementSheetTestIds } from './internal/WindowSettlementSheet.testIds';
import { UpDownEventBodyTestIds } from './internal/upDown/UpDownEventBody.testIds';
import { buildPredictEventShareUrl } from './internal/usePredictNextEventShare';
import { PredictEventScreenTestIds } from './PredictEventScreen.testIds';

const netInfoMock = NetInfo as unknown as typeof NetInfoMock;
const messengerCall = Engine.controllerMessenger.call as unknown as jest.Mock;
const messengerSubscribe = Engine.controllerMessenger
  .subscribe as unknown as jest.Mock;
const venueId = 'kalshi' as PredictVenueId;

const KALSHI_ENABLED = {
  predictConfig: {
    enabled: true,
    venues: {
      polymarket: { enabled: false },
      kalshi: { enabled: true },
    },
    venueSelection: { enabled: false },
  },
};

const MINUTE_MS = 60_000;
const [fixtureLiveEvent] = parsePredictFeed(cryptoUpDownLiveFeed).events;
const [fixturePriceTbdEvent] = parsePredictFeed(
  cryptoUpDownPriceTbdFeed,
).events;
const determinedEvent = parsePredictEvent(cryptoUpDownDeterminedEvent);
const settledEvent = parsePredictEvent(cryptoUpDownSettledEvent);

const marketId = (event: PredictEvent) => event.markets[0].id;

/** The same Event with its only Market in another state. */
const withMarket = (
  event: PredictEvent,
  overrides: Partial<PredictMarket>,
): PredictEvent => ({
  ...event,
  markets: [{ ...event.markets[0], ...overrides }],
});

const historyFor = (id: string, range?: string) => ({
  venueId,
  marketId: id,
  range: range ?? 'ALL',
  observedAt: '2026-11-26T23:10:00.000Z',
  points: [
    {
      timestamp: '2026-11-26T23:01:00.000Z',
      yesPrice: '0.50',
      noPrice: '0.50',
    },
    {
      timestamp: '2026-11-26T23:05:00.000Z',
      yesPrice: '0.60',
      noPrice: '0.40',
    },
  ],
});

const serveEvent = (event: PredictEvent, positions: unknown[] = []) =>
  mockPredictNextMessenger(
    async (action: string, _venueId: string, id: string, range?: string) => {
      if (action === 'PredictMarketDataService:getEvent') {
        return Promise.resolve(event);
      }
      if (action === 'PredictMarketDataService:getMarketHistory') {
        return Promise.resolve(historyFor(id, range));
      }
      if (action === 'PredictPortfolioService:getPositions') {
        return Promise.resolve({ venueId, positions });
      }
      return Promise.resolve(undefined);
    },
  );

const renderEvent = (
  event: PredictEvent,
  options: { privacyMode?: boolean } = {},
) =>
  renderPredictEventScreen(
    { venueId, eventId: event.id, titleSnapshot: '' },
    { remoteFeatureFlags: KALSHI_ENABLED, privacyMode: options.privacyMode },
  );

/**
 * Triggers pull-to-refresh on the ScrollView: via `accessibilityAction`
 * (`activate`) when the custom Rive gesture is active, or via the native
 * `RefreshControl` fallback otherwise.
 */
const pullToRefresh = async (view: ReturnType<typeof renderEvent>) => {
  const scrollView = view.getByTestId(UpDownEventBodyTestIds.SCROLL_VIEW);
  const nativeOnRefresh = scrollView.props.refreshControl?.props?.onRefresh as
    | (() => void | Promise<void>)
    | undefined;
  if (nativeOnRefresh) {
    await nativeOnRefresh();
    return;
  }
  fireEvent(scrollView, 'accessibilityAction', {
    nativeEvent: { actionName: 'activate' },
  });
};

const upContext = (event: PredictEvent, marketLabels?: string[]) => ({
  eventId: event.id,
  eventTitle: event.title,
  marketQuestion: event.markets[0].question,
  outcomeId: event.markets[0].outcomes[0].id,
  outcomeLabel: 'Up',
  ...(marketLabels ? { marketLabels } : {}),
});

/** An Up (yes) Position on the Event's Market. */
const upPosition = (
  event: PredictEvent,
  overrides: Record<string, unknown> = {},
) =>
  makePredictNextPosition({
    marketId: marketId(event),
    side: 'yes',
    shares: '20.00',
    averagePrice: '0.64',
    costBasis: '12.80',
    currentValue: '13.00',
    unrealizedPnl: '0.20',
    unrealizedPnlPercent: '1.56',
    context: upContext(event),
    ...overrides,
  });

/**
 * The same window moved so that it closes `endsInMs` from now: the fixtures
 * are fixed dates in the past, and the page reads the real clock.
 */
const closingIn = (event: PredictEvent, endsInMs: number): PredictEvent => {
  const end = Date.now() + endsInMs;
  return {
    ...event,
    startsAt: new Date(end - 15 * MINUTE_MS).toISOString() as PredictTimestamp,
    closesAt: new Date(end).toISOString() as PredictTimestamp,
  };
};

/** The live fixtures, refreshed per test so the countdown never drifts on slow runs. */
let liveEvent: PredictEvent;
let priceTbdEvent: PredictEvent;

/** Sends an `index` frame to every hook that listens for it. */
const emitIndex = (
  eventName: 'indexSnapshotUpdated' | 'indexUpdated' | 'indexFailed',
  payload: unknown,
) =>
  act(() => {
    messengerSubscribe.mock.calls
      .filter(([name]) => name === `PredictLiveDataService:${eventName}`)
      .forEach(([, listener]) => listener(payload));
  });

/** A snapshot of `count` points 5 s apart, ending now at `latest`. */
const indexSnapshot = (
  event: PredictEvent,
  latest: string,
  count = 6,
): Record<string, unknown> => {
  const now = Date.now();
  return {
    venueId,
    eventId: event.id,
    coin: 'BTC',
    average60s: latest,
    observedAt: new Date(now).toISOString(),
    points: Array.from({ length: count }, (_, index) => ({
      time: new Date(now - (count - 1 - index) * 5000).toISOString(),
      value: index === count - 1 ? latest : String(60400 + index * 10),
    })),
  };
};

const waitForIndexWatch = async () =>
  waitFor(() =>
    expect(
      messengerCall.mock.calls.some(
        ([action]) => action === 'PredictLiveDataService:watchIndex',
      ),
    ).toBe(true),
  );

describe('PredictEventScreen for an Up/Down window', () => {
  beforeEach(() => {
    messengerCall.mockReset();
    jest.clearAllMocks();
    liveEvent = closingIn(fixtureLiveEvent, 10 * MINUTE_MS);
    priceTbdEvent = closingIn(fixturePriceTbdEvent, 10 * MINUTE_MS);
    netInfoMock.__setMockNetInfo({ type: 'wifi', isInternetReachable: true });
  });

  afterEach(() => {
    netInfoMock.__resetMockNetInfo();
    jest.restoreAllMocks();
  });

  describe('header', () => {
    it("shows the window's end time with its date, in place of the category", async () => {
      const thisYearEnd = new Date(
        Date.UTC(new Date().getUTCFullYear(), 10, 26, 12, 15, 0),
      ).toISOString() as PredictTimestamp;
      const currentYearEvent: PredictEvent = {
        ...fixtureLiveEvent,
        closesAt: thisYearEnd,
      };
      serveEvent(currentYearEvent);
      const view = renderEvent(currentYearEvent);

      const end = await view.findByTestId(PredictEventScreenTestIds.WINDOW_END);

      expect(end).toHaveTextContent(
        /^November 26(,| at) \d{1,2}:15\s?(AM|PM)$/u,
      );
      expect(
        view.queryByTestId(PredictEventScreenTestIds.CATEGORY),
      ).not.toBeOnTheScreen();
      expect(view.queryByText('Crypto')).not.toBeOnTheScreen();
      expect(
        view.getByTestId(PredictEventScreenTestIds.TITLE),
      ).toHaveTextContent('Bitcoin up or down');
    });

    it('keeps the category when the close time does not read as a date', async () => {
      const broken = {
        ...liveEvent,
        closesAt: 'soon',
      } as unknown as PredictEvent;
      serveEvent(broken);
      const view = renderEvent(broken);

      expect(
        await view.findByTestId(PredictEventScreenTestIds.CATEGORY),
      ).toHaveTextContent('Crypto');
      expect(
        view.queryByTestId(PredictEventScreenTestIds.WINDOW_END),
      ).not.toBeOnTheScreen();
    });

    it('keeps the category and no end time for a standard Event without a window', async () => {
      const standardEvent = { ...liveEvent, window: undefined };
      serveEvent(standardEvent);
      const view = renderEvent(standardEvent);

      expect(
        await view.findByTestId(PredictEventScreenTestIds.CATEGORY),
      ).toHaveTextContent('Crypto');
      expect(
        view.queryByTestId(PredictEventScreenTestIds.WINDOW_END),
      ).not.toBeOnTheScreen();
      expect(
        view.queryByTestId(PredictEventScreenTestIds.WINDOW_INFO_BUTTON),
      ).not.toBeOnTheScreen();
      expect(
        view.queryByTestId(PredictEventScreenTestIds.PRICE_TO_BEAT),
      ).not.toBeOnTheScreen();
    });

    it('explains how the window settles from the (i) button', async () => {
      serveEvent(liveEvent);
      const view = renderEvent(liveEvent);

      fireEvent.press(
        await view.findByTestId(PredictEventScreenTestIds.WINDOW_INFO_BUTTON),
      );

      expect(
        await view.findByTestId(WindowSettlementSheetTestIds.SHEET),
      ).toBeOnTheScreen();
      expect(
        view.getByTestId(WindowSettlementSheetTestIds.DESCRIPTION),
      ).toHaveTextContent(
        /^This market settles on the average BTC price over the last 60 seconds before it closes, as reported by the CF Benchmarks BRTI index\./u,
      );
    });

    it('seats the back and share buttons in 40 pt glass capsules without the brand refresh', async () => {
      serveEvent(liveEvent);
      const view = renderEvent(liveEvent);

      await view.findByTestId(PredictEventScreenTestIds.SHARE_BUTTON);
      const capsules = view.UNSAFE_getAllByType(CapsuleGlass);

      expect(capsules).toHaveLength(2);
      expect(
        capsules.map((capsule) => capsule.findByType(ButtonIcon).props.testID),
      ).toEqual(
        expect.arrayContaining([
          PredictEventScreenTestIds.BACK,
          PredictEventScreenTestIds.SHARE_BUTTON,
        ]),
      );
      for (const capsule of capsules) {
        const surface = capsule.findAll(
          (node) =>
            typeof node.type === 'string' &&
            StyleSheet.flatten(node.props.style)?.width === 40 &&
            StyleSheet.flatten(node.props.style)?.height === 40,
        );

        expect(surface).toHaveLength(1);
        expect(surface[0]).toHaveStyle({ width: 40, height: 40 });
      }
    });

    it('shares the Up/Down Event deep link from the header', async () => {
      const shareSpy = jest
        .spyOn(Share, 'share')
        .mockResolvedValue({ action: Share.dismissedAction });
      try {
        serveEvent(liveEvent);
        const view = renderEvent(liveEvent);
        const shareButton = await view.findByTestId(
          PredictEventScreenTestIds.SHARE_BUTTON,
        );
        const expectedUrl = buildPredictEventShareUrl(venueId, liveEvent.id);

        await act(async () => {
          fireEvent.press(shareButton);
        });

        expect(shareSpy).toHaveBeenCalledWith(
          {
            url: expectedUrl,
            message: 'Check out this prediction market on MetaMask',
          },
          {},
        );
      } finally {
        shareSpy.mockRestore();
      }
    });
  });

  describe('price to beat', () => {
    it("shows the window's price with its own decimals", async () => {
      serveEvent(liveEvent);
      const view = renderEvent(liveEvent);

      expect(
        await view.findByTestId(PredictEventScreenTestIds.PRICE_TO_BEAT_VALUE),
      ).toHaveTextContent('$60,461.27');
      expect(view.getByText('Price to beat')).toBeOnTheScreen();
    });

    it('shows -- while Kalshi has not set the price', async () => {
      serveEvent(priceTbdEvent);
      const view = renderEvent(priceTbdEvent);

      expect(
        await view.findByTestId(PredictEventScreenTestIds.PRICE_TO_BEAT_VALUE),
      ).toHaveTextContent('--');
      expect(view.getByText('Price to beat')).toBeOnTheScreen();
    });
  });

  describe('market history', () => {
    it('does not chart the Market and offers no range', async () => {
      serveEvent(liveEvent);
      const view = renderEvent(liveEvent);
      await view.findByTestId(PredictEventScreenTestIds.PRICE_TO_BEAT);

      expect(
        view.queryByTestId(PredictMarketHistoryTestIds.VIEW),
      ).not.toBeOnTheScreen();
      expect(
        view.queryByTestId(PredictMarketHistoryTestIds.range('ALL')),
      ).not.toBeOnTheScreen();
      expect(
        messengerCall.mock.calls.some(
          ([action]) => action === 'PredictMarketDataService:getMarketHistory',
        ),
      ).toBe(false);
    });

    it('charts the Market of a standard Event as before', async () => {
      const standardEvent = { ...liveEvent, window: undefined };
      serveEvent(standardEvent);
      const view = renderEvent(standardEvent);

      expect(
        await view.findByTestId(PredictMarketHistoryTestIds.CHART),
      ).toBeOnTheScreen();
      expect(
        view.getByTestId(PredictMarketHistoryTestIds.range('ALL')),
      ).toBeOnTheScreen();
    });
  });

  describe('Up and Down actions', () => {
    it('shows Up and Down under the page with their cents, and no Market card', async () => {
      serveEvent(liveEvent);
      const view = renderEvent(liveEvent);

      expect(
        await view.findByTestId(UpDownEventBodyTestIds.UP_BUTTON),
      ).toHaveTextContent('Up · 64¢');
      expect(
        view.getByTestId(UpDownEventBodyTestIds.DOWN_BUTTON),
      ).toHaveTextContent('Down · 37¢');
      expect(
        view.queryByTestId(MarketStandardCardTestIds.card(marketId(liveEvent))),
      ).not.toBeOnTheScreen();
    });

    it('opens the Order flow for Down', async () => {
      serveEvent(liveEvent);
      const view = renderEvent(liveEvent);

      const down = await view.findByTestId(UpDownEventBodyTestIds.DOWN_BUTTON);
      expect(down.props.accessibilityLabel).toContain('Down');
      fireEvent.press(down);

      expect(
        await view.findByTestId(PredictOrderFlowTestIds.SHEET),
      ).toBeOnTheScreen();
      expect(
        view.getByTestId(PredictOrderFlowTestIds.OUTCOME_LABEL),
      ).toHaveTextContent(/^Down\b/u);
    });

    it('disables a side with no buy quote', async () => {
      const noQuote = withMarket(liveEvent, {
        outcomes: [
          liveEvent.markets[0].outcomes[0],
          { ...liveEvent.markets[0].outcomes[1], askPrice: undefined },
        ],
      });
      serveEvent(noQuote);
      const view = renderEvent(noQuote);

      const down = await view.findByTestId(UpDownEventBodyTestIds.DOWN_BUTTON);

      expect(down).toHaveTextContent('Down · --');
      expect(down.props.accessibilityLabel).toContain('price unavailable');
      expect(down.props.accessibilityLabel).not.toContain('--');
      expect(down.props.accessibilityState).toEqual(
        expect.objectContaining({ disabled: true }),
      );
    });

    it('disables a side with the empty-book Ask Price of 1', async () => {
      const emptyBook = withMarket(liveEvent, {
        outcomes: [
          liveEvent.markets[0].outcomes[0],
          {
            ...liveEvent.markets[0].outcomes[1],
            askPrice: '1' as PredictDecimal,
          },
        ],
      });
      serveEvent(emptyBook);
      const view = renderEvent(emptyBook);

      const down = await view.findByTestId(UpDownEventBodyTestIds.DOWN_BUTTON);

      expect(down).toHaveTextContent('Down · --');
      expect(down.props.accessibilityLabel).toContain('price unavailable');
      expect(down.props.accessibilityState).toEqual(
        expect.objectContaining({ disabled: true }),
      );
    });

    it('keeps the Market card with Yes and No on a standard Event', async () => {
      const standardEvent = { ...liveEvent, window: undefined };
      serveEvent(standardEvent);
      const view = renderEvent(standardEvent);
      const id = marketId(standardEvent);

      const card = await view.findByTestId(MarketStandardCardTestIds.card(id));

      expect(card).toHaveTextContent(/^UpYes64¢No37¢$/u);
      expect(
        view.queryByTestId(UpDownEventBodyTestIds.ROOT),
      ).not.toBeOnTheScreen();
    });
  });

  describe('window that has not opened', () => {
    it('counts to the open with no Up or Down buttons', async () => {
      const upcoming = closingIn(fixtureLiveEvent, 20 * MINUTE_MS);
      serveEvent(upcoming);
      const view = renderEvent(upcoming);

      const countdown = await view.findByTestId(
        UpDownEventBodyTestIds.COUNTDOWN,
      );
      expect(countdown).toHaveTextContent(/^Opens in0[45]:\d\d$/u);
      expect(countdown.props.accessibilityLabel).toMatch(
        /^Opens in [45] minutes$/u,
      );
      expect(
        view.queryByTestId(UpDownEventBodyTestIds.UP_BUTTON),
      ).not.toBeOnTheScreen();
      expect(
        view.queryByTestId(UpDownEventBodyTestIds.NEXT_ROUND_BUTTON),
      ).not.toBeOnTheScreen();
    });
  });

  describe('live window', () => {
    it('shows the countdown, the live price with its gap and the live chart', async () => {
      serveEvent(liveEvent);
      const view = renderEvent(liveEvent);
      await view.findByTestId(UpDownEventBodyTestIds.ROOT);
      await waitForIndexWatch();

      emitIndex('indexSnapshotUpdated', indexSnapshot(liveEvent, '60500.12'));

      expect(
        view.getByTestId(UpDownEventBodyTestIds.COUNTDOWN),
      ).toHaveTextContent(/^Live(09:5\d|10:0[01])$/u);
      expect(
        view.getByTestId(UpDownEventBodyTestIds.COUNTDOWN).props
          .accessibilityLabel,
      ).toMatch(/^Live, (9|10) minutes left$/u);
      expect(
        view.getByTestId(UpDownEventBodyTestIds.COUNTDOWN_TIMER),
      ).toHaveStyle({ color: lightTheme.colors.success.default });
      expect(
        view.getByTestId(UpDownEventBodyTestIds.CURRENT_PRICE_LABEL),
      ).toHaveTextContent('Current price');
      expect(
        view.getByTestId(UpDownEventBodyTestIds.CURRENT_PRICE_VALUE),
      ).toHaveTextContent('$60,500.12');
      expect(
        view.getByTestId(UpDownEventBodyTestIds.CURRENT_PRICE_DELTA),
      ).toHaveTextContent('+$38.85');
      expect(
        view.getByTestId(UpDownEventBodyTestIds.CHART_LIVE),
      ).toBeOnTheScreen();
      expect(view.getByTestId('liveline-chart-webview')).toBeOnTheScreen();
      expect(
        view.queryByTestId(UpDownEventBodyTestIds.RESULT),
      ).not.toBeOnTheScreen();
    });

    it('shows a skeleton until two points arrive', async () => {
      serveEvent(liveEvent);
      const view = renderEvent(liveEvent);

      const skeleton = await view.findByTestId(
        UpDownEventBodyTestIds.CHART_SKELETON,
      );
      expect(skeleton).toBeOnTheScreen();
      expect(skeleton.props.accessibilityLabel).toBe('Loading price');
      expect(
        view.queryByTestId(UpDownEventBodyTestIds.CHART_LIVE),
      ).not.toBeOnTheScreen();
    });

    it('draws the static chart on LOW hardware, with no LivelineChart', async () => {
      jest.mocked(getTotalMemorySync).mockReturnValue(2 * 1024 ** 3);
      try {
        serveEvent(liveEvent);
        const view = renderEvent(liveEvent);
        await view.findByTestId(UpDownEventBodyTestIds.ROOT);
        await waitForIndexWatch();

        emitIndex('indexSnapshotUpdated', indexSnapshot(liveEvent, '60500.12'));

        expect(
          view.getByTestId(UpDownEventBodyTestIds.CHART_STATIC),
        ).toBeOnTheScreen();
        expect(
          view.queryByTestId('liveline-chart-webview'),
        ).not.toBeOnTheScreen();
      } finally {
        jest.mocked(getTotalMemorySync).mockReturnValue(6 * 1024 ** 3);
      }
    });

    it('keeps the live chart on LOW hardware when the network tier is unknown', async () => {
      jest.mocked(getTotalMemorySync).mockReturnValue(2 * 1024 ** 3);
      netInfoMock.__setMockNetInfo({ type: 'vpn', isInternetReachable: true });
      try {
        serveEvent(liveEvent);
        const view = renderEvent(liveEvent);
        await view.findByTestId(UpDownEventBodyTestIds.ROOT);
        await waitForIndexWatch();

        emitIndex('indexSnapshotUpdated', indexSnapshot(liveEvent, '60500.12'));

        expect(
          view.getByTestId(UpDownEventBodyTestIds.CHART_LIVE),
        ).toBeOnTheScreen();
        expect(
          view.queryByTestId(UpDownEventBodyTestIds.CHART_STATIC),
        ).not.toBeOnTheScreen();
      } finally {
        jest.mocked(getTotalMemorySync).mockReturnValue(6 * 1024 ** 3);
      }
    });
  });

  describe('final seconds', () => {
    it('turns the countdown red in the last minute and keeps the actions', async () => {
      const closing = closingIn(fixtureLiveEvent, 30_000);
      serveEvent(closing);
      const view = renderEvent(closing);

      const timer = await view.findByTestId(
        UpDownEventBodyTestIds.COUNTDOWN_TIMER,
      );

      expect(timer).toHaveTextContent(/^00:[23]\d$/u);
      expect(timer).toHaveStyle({ color: lightTheme.colors.error.default });
      expect(
        view.getByTestId(UpDownEventBodyTestIds.UP_BUTTON),
      ).toBeOnTheScreen();
    });
  });

  describe('chart states', () => {
    it('keeps the last data with a delayed note when the price goes stale', async () => {
      serveEvent(liveEvent);
      const view = renderEvent(liveEvent);
      await view.findByTestId(UpDownEventBodyTestIds.ROOT);
      await waitForIndexWatch();
      emitIndex('indexSnapshotUpdated', indexSnapshot(liveEvent, '60500.12'));

      emitIndex('indexFailed', {
        venueId,
        eventId: liveEvent.id,
        code: 'upstream_stale',
        message: 'behind',
      });

      expect(
        await view.findByTestId(UpDownEventBodyTestIds.CHART_STALE),
      ).toHaveTextContent('The live price is delayed.');
      expect(
        view.getByTestId(UpDownEventBodyTestIds.CHART_LIVE),
      ).toBeOnTheScreen();
      expect(
        view.getByTestId(UpDownEventBodyTestIds.CURRENT_PRICE_VALUE),
      ).toHaveTextContent('$60,500.12');
    });

    it('shows the connection message with no internet, and no watch', async () => {
      netInfoMock.__setMockNetInfo({
        type: 'none',
        isInternetReachable: false,
      });
      serveEvent(liveEvent);
      const view = renderEvent(liveEvent);

      expect(
        await view.findByTestId(UpDownEventBodyTestIds.CHART_DISCONNECTED),
      ).toHaveTextContent('There’s an issue connecting. Try again later.');
      expect(
        messengerCall.mock.calls.some(
          ([action]) => action === 'PredictLiveDataService:watchIndex',
        ),
      ).toBe(false);
    });

    it('shows a paused message (not disconnected) on LOW hardware over slow cellular', async () => {
      jest.mocked(getTotalMemorySync).mockReturnValue(2 * 1024 ** 3);
      netInfoMock.__setMockNetInfo({
        type: 'cellular',
        isInternetReachable: true,
        details: { cellularGeneration: '3g' },
      });
      try {
        serveEvent(liveEvent);
        const view = renderEvent(liveEvent);

        expect(
          await view.findByTestId(UpDownEventBodyTestIds.CHART_PAUSED),
        ).toHaveTextContent('Live price paused');
        expect(
          view.queryByTestId(UpDownEventBodyTestIds.CHART_DISCONNECTED),
        ).not.toBeOnTheScreen();
        expect(
          messengerCall.mock.calls.some(
            ([action]) => action === 'PredictLiveDataService:watchIndex',
          ),
        ).toBe(false);
      } finally {
        jest.mocked(getTotalMemorySync).mockReturnValue(6 * 1024 ** 3);
      }
    });
  });

  describe('price to beat not set', () => {
    it('shows -- and no gap, and draws the chart with no target', async () => {
      serveEvent(priceTbdEvent);
      const view = renderEvent(priceTbdEvent);
      await view.findByTestId(UpDownEventBodyTestIds.ROOT);
      await waitForIndexWatch();

      emitIndex(
        'indexSnapshotUpdated',
        indexSnapshot(priceTbdEvent, '60500.12'),
      );

      expect(
        view.getByTestId(PredictEventScreenTestIds.PRICE_TO_BEAT_VALUE),
      ).toHaveTextContent('--');
      expect(
        view.getByTestId(UpDownEventBodyTestIds.CURRENT_PRICE_VALUE),
      ).toHaveTextContent('$60,500.12');
      expect(
        view.queryByTestId(UpDownEventBodyTestIds.CURRENT_PRICE_DELTA),
      ).not.toBeOnTheScreen();
      expect(
        view.getByTestId(UpDownEventBodyTestIds.CHART_LIVE),
      ).toBeOnTheScreen();
    });
  });

  describe('ended window', () => {
    it('waits for the result with no countdown and no Up or Down', async () => {
      const closed = withMarket(closingIn(fixtureLiveEvent, -5000), {
        status: 'closed',
      });
      serveEvent(closed);
      const view = renderEvent(closed);

      expect(
        await view.findByTestId(UpDownEventBodyTestIds.RESULT_TITLE),
      ).toHaveTextContent('Waiting for the result');
      expect(
        view.queryByTestId(UpDownEventBodyTestIds.COUNTDOWN),
      ).not.toBeOnTheScreen();
      expect(
        view.queryByTestId(UpDownEventBodyTestIds.UP_BUTTON),
      ).not.toBeOnTheScreen();
      expect(
        view.getByTestId(UpDownEventBodyTestIds.CURRENT_PRICE_LABEL),
      ).toHaveTextContent('Final price');
    });

    it('shows the result and the settled price, with no live chart or watch', async () => {
      serveEvent(settledEvent);
      const view = renderEvent(settledEvent);

      expect(
        await view.findByTestId(UpDownEventBodyTestIds.RESULT_TITLE),
      ).toHaveTextContent('Down won');
      expect(
        view.getByTestId(UpDownEventBodyTestIds.CURRENT_PRICE_VALUE),
      ).toHaveTextContent('$60,461.27');
      expect(
        view.getByTestId(UpDownEventBodyTestIds.CURRENT_PRICE_DELTA),
      ).toHaveTextContent('-$81.01');
      expect(
        view.queryByTestId(UpDownEventBodyTestIds.CHART_LIVE),
      ).not.toBeOnTheScreen();
      expect(
        messengerCall.mock.calls.some(
          ([action]) => action === 'PredictLiveDataService:watchIndex',
        ),
      ).toBe(false);
    });

    it('reads the settled price from the backend, not the cached Event, on refresh', async () => {
      const determinedEvent: PredictEvent = {
        ...settledEvent,
        window: settledEvent.window && {
          ...settledEvent.window,
          settledPrice: undefined,
        },
      };
      let currentEvent: PredictEvent = determinedEvent;
      mockPredictNextMessenger(async (action: string) => {
        if (action === 'PredictMarketDataService:getEvent') {
          return Promise.resolve(currentEvent);
        }
        if (action === 'PredictPortfolioService:getPositions') {
          return Promise.resolve({ venueId, positions: [] });
        }
        return Promise.resolve(undefined);
      });

      const view = renderEvent(determinedEvent);
      expect(
        await view.findByTestId(UpDownEventBodyTestIds.RESULT_TITLE),
      ).toHaveTextContent('Down won');
      expect(
        view.getByTestId(UpDownEventBodyTestIds.CURRENT_PRICE_VALUE),
      ).toHaveTextContent('--');

      currentEvent = settledEvent;
      await act(async () => {
        await pullToRefresh(view);
      });

      expect(messengerCall).toHaveBeenCalledWith(
        'PredictMarketDataService:invalidateQueries',
        expect.objectContaining({
          queryKey: [
            'PredictMarketDataService:getEvent',
            venueId,
            settledEvent.id,
          ],
        }),
        undefined,
      );
      expect(await view.findByText('$60,461.27')).toBeOnTheScreen();
    });

    it('releases the live watch and refreshes Positions once a watched window resolves', async () => {
      let currentEvent = liveEvent;
      let currentPositions: unknown[] = [upPosition(liveEvent)];
      mockPredictNextMessenger(async (action: string) => {
        if (action === 'PredictMarketDataService:getEvent') {
          return Promise.resolve(currentEvent);
        }
        if (action === 'PredictPortfolioService:getPositions') {
          return Promise.resolve({ venueId, positions: currentPositions });
        }
        return Promise.resolve(undefined);
      });

      const view = renderEvent(liveEvent);
      const id = marketId(liveEvent);
      await view.findByTestId(EventMarketListTestIds.positionValue(id, 'yes'));
      await waitForIndexWatch();
      emitIndex('indexSnapshotUpdated', indexSnapshot(liveEvent, '60500.12'));

      currentEvent = withMarket(liveEvent, {
        status: 'determined',
        result: 'no',
      });
      currentPositions = [
        upPosition(liveEvent, {
          status: 'settled',
          currentValue: '0.00',
          unrealizedPnl: '-12.80',
          unrealizedPnlPercent: '-100.00',
        }),
      ];

      await act(async () => {
        await pullToRefresh(view);
      });

      expect(
        await view.findByTestId(UpDownEventBodyTestIds.RESULT_TITLE),
      ).toHaveTextContent('Down won');
      expect(
        await view.findByTestId(
          EventMarketListTestIds.positionResult(id, 'yes'),
        ),
      ).toHaveTextContent('Lost $12.80');
      expect(
        view.getByTestId(UpDownEventBodyTestIds.CHART_LIVE),
      ).toBeOnTheScreen();
      expect(
        messengerCall.mock.calls.some(
          ([action]) => action === 'PredictLiveDataService:unwatchIndex',
        ),
      ).toBe(true);
    });

    it('says the result is disputed instead of naming a winner or a loss', async () => {
      const disputed = withMarket(settledEvent, { status: 'disputed' });
      const position = upPosition(disputed, {
        status: 'settled',
        costBasis: '12.80',
        currentValue: undefined,
        unrealizedPnl: undefined,
        unrealizedPnlPercent: undefined,
      });
      serveEvent(disputed, [position]);
      const view = renderEvent(disputed);

      expect(
        await view.findByTestId(UpDownEventBodyTestIds.RESULT_TITLE),
      ).toHaveTextContent('Result disputed');
      expect(
        await view.findByTestId(
          EventMarketListTestIds.positionResult(marketId(disputed), 'yes'),
        ),
      ).toHaveTextContent('Result disputed');
    });

    it("shows only Kalshi's settled price as the Final price, not the series' final average", async () => {
      let currentEvent = liveEvent;
      mockPredictNextMessenger(async (action: string) => {
        if (action === 'PredictMarketDataService:getEvent') {
          return Promise.resolve(currentEvent);
        }
        if (action === 'PredictPortfolioService:getPositions') {
          return Promise.resolve({ venueId, positions: [] });
        }
        return Promise.resolve(undefined);
      });

      const view = renderEvent(liveEvent);
      await waitForIndexWatch();
      emitIndex('indexSnapshotUpdated', indexSnapshot(liveEvent, '60500.12'));
      emitIndex('indexUpdated', {
        venueId,
        eventId: liveEvent.id,
        coin: 'BTC',
        average60s: '60520.00',
        observedAt: new Date().toISOString(),
        settlementAverage: { value: '60510.00', samples: 60, final: true },
      });

      currentEvent = withMarket(liveEvent, {
        status: 'determined',
        result: 'no',
      });
      await act(async () => {
        await pullToRefresh(view);
      });

      expect(
        await view.findByTestId(UpDownEventBodyTestIds.RESULT_TITLE),
      ).toHaveTextContent('Down won');
      expect(
        view.getByTestId(UpDownEventBodyTestIds.CURRENT_PRICE_LABEL),
      ).toHaveTextContent('Final price');
      expect(
        view.getByTestId(UpDownEventBodyTestIds.CURRENT_PRICE_VALUE),
      ).toHaveTextContent('--');
      expect(
        view.queryByTestId(UpDownEventBodyTestIds.CURRENT_PRICE_DELTA),
      ).not.toBeOnTheScreen();
      expect(
        view.getByTestId(UpDownEventBodyTestIds.CHART_LIVE),
      ).toBeOnTheScreen();

      currentEvent = {
        ...currentEvent,
        window: currentEvent.window && {
          ...currentEvent.window,
          settledPrice: '60461.27',
        },
      };
      // PullToRefresh locks new custom pulls during its ~1.25s outro animation,
      // so retry the accessibility activate action until the lock clears.
      const PULL_TO_REFRESH_OUTRO_WAIT_MS = 3000;
      await waitFor(
        async () => {
          await pullToRefresh(view);
          expect(
            view.getByTestId(UpDownEventBodyTestIds.CURRENT_PRICE_VALUE),
          ).toHaveTextContent('$60,461.27');
        },
        { timeout: PULL_TO_REFRESH_OUTRO_WAIT_MS },
      );
    });

    it('shows the next window without counting a second asset view', async () => {
      const trackEvent = jest.spyOn(analytics, 'trackEvent');
      const next = {
        ...liveEvent,
        id: 'KXBTC15M-26NOV261830' as PredictEntityId,
      };
      const justClosed: PredictEvent = {
        ...settledEvent,
        window: settledEvent.window && {
          ...settledEvent.window,
          next: {
            eventId: next.id,
            opensAt: new Date(
              Date.now() - 60_000,
            ).toISOString() as PredictTimestamp,
          },
        },
      };
      mockPredictNextMessenger(
        async (action: string, _venueId: string, id: string) => {
          if (action === 'PredictMarketDataService:getEvent') {
            return id === next.id ? next : justClosed;
          }
          if (action === 'PredictMarketDataService:getMarketHistory') {
            return historyFor(id);
          }
          if (action === 'PredictPortfolioService:getPositions') {
            return { venueId, positions: [] };
          }
          return undefined;
        },
      );
      const view = renderEvent(justClosed);

      fireEvent.press(
        await view.findByTestId(UpDownEventBodyTestIds.NEXT_ROUND_BUTTON),
      );

      await waitFor(() =>
        expect(trackEvent).toHaveBeenCalledWith(
          expect.objectContaining({
            name: MetaMetricsEvents.PREDICT_EVENT_VIEWED.category,
            properties: expect.objectContaining({ event_id: next.id }),
          }),
        ),
      );
      const assetViews = trackEvent.mock.calls
        .map(([sent]) => sent)
        .filter(
          ({ name }) =>
            name === MetaMetricsEvents.PREDICT_ASSET_VIEWED.category,
        );
      expect(assetViews).toEqual([
        expect.objectContaining({
          properties: expect.objectContaining({ event_id: justClosed.id }),
        }),
      ]);
    });

    it('offers the next round of an old window without guessing when it closes', async () => {
      // The fixture is from the past. The API names the next round's open,
      // not its close, so its own page says whether it is over.
      serveEvent(settledEvent);
      const view = renderEvent(settledEvent);

      await view.findByTestId(UpDownEventBodyTestIds.RESULT_TITLE);

      expect(
        view.getByTestId(UpDownEventBodyTestIds.NEXT_ROUND_BUTTON),
      ).toBeOnTheScreen();
    });

    it('offers no next round when the backend names none', async () => {
      const last: PredictEvent = {
        ...settledEvent,
        window: settledEvent.window && {
          ...settledEvent.window,
          next: undefined,
        },
      };
      serveEvent(last);
      const view = renderEvent(last);

      await view.findByTestId(UpDownEventBodyTestIds.RESULT_TITLE);

      expect(
        view.queryByTestId(UpDownEventBodyTestIds.NEXT_ROUND_BUTTON),
      ).not.toBeOnTheScreen();
    });
  });

  describe('Positions', () => {
    it('titles an open Position by its side and offers Buy more and Cash Out while trading', async () => {
      serveEvent(liveEvent, [upPosition(liveEvent)]);
      const view = renderEvent(liveEvent);
      const id = marketId(liveEvent);

      const row = await view.findByTestId(
        EventMarketListTestIds.positionRow(id, 'yes'),
      );

      expect(row).toHaveTextContent(/^Up64% to win/u);
      expect(
        view.getByTestId(EventMarketListTestIds.positionCashOut(id, 'yes')),
      ).toBeOnTheScreen();
      expect(
        view.getByTestId(EventMarketListTestIds.positionBuy(id, 'yes')),
      ).toBeOnTheScreen();
    });

    it('writes the window of a Position whose entry carries marketLabels', async () => {
      const labelled = upPosition(liveEvent, {
        context: upContext(liveEvent, ['6:00–6:15 PM ET']),
      });
      serveEvent(liveEvent, [labelled]);
      const view = renderEvent(liveEvent);

      expect(
        await view.findByTestId(
          EventMarketListTestIds.positionRow(marketId(liveEvent), 'yes'),
        ),
      ).toHaveTextContent(/^Up · 6:00–6:15 PM ET64% to win/u);
    });

    it('hides Cash Out and shows Buy more as closed once the Market stopped trading', async () => {
      const closed = withMarket(liveEvent, { status: 'closed' });
      serveEvent(closed, [upPosition(closed)]);
      const view = renderEvent(closed);
      const id = marketId(closed);

      const buy = await view.findByTestId(
        EventMarketListTestIds.positionBuy(id, 'yes'),
      );

      expect(buy).toHaveTextContent('Trading closed');
      expect(buy.props.accessibilityState).toEqual(
        expect.objectContaining({ disabled: true }),
      );
      expect(
        view.queryByTestId(EventMarketListTestIds.positionCashOut(id, 'yes')),
      ).not.toBeOnTheScreen();
    });

    it('hides Cash Out and shows Buy more as closed once the window closes by clock', async () => {
      const endedByClock = closingIn(fixtureLiveEvent, -5000);
      serveEvent(endedByClock, [upPosition(endedByClock)]);
      const view = renderEvent(endedByClock);
      const id = marketId(endedByClock);

      const buy = await view.findByTestId(
        EventMarketListTestIds.positionBuy(id, 'yes'),
      );

      expect(buy).toHaveTextContent('Trading closed');
      expect(buy.props.accessibilityState).toEqual(
        expect.objectContaining({ disabled: true }),
      );
      expect(
        view.queryByTestId(EventMarketListTestIds.positionCashOut(id, 'yes')),
      ).not.toBeOnTheScreen();
    });

    it('keeps Cash Out on a closed Market of a standard Event', async () => {
      const closed = {
        ...withMarket(liveEvent, { status: 'closed' }),
        window: undefined,
      };
      serveEvent(closed, [upPosition(closed)]);
      const view = renderEvent(closed);
      await view.findByTestId(EventMarketListTestIds.POSITIONS_TAB);
      // TabsBar remounts every Tab once the Positions tab joins the bar, so
      // press the live instance rather than the one the waiter resolved.
      fireEvent.press(view.getByTestId(EventMarketListTestIds.POSITIONS_TAB));

      expect(
        await view.findByTestId(
          EventMarketListTestIds.positionCashOut(marketId(closed), 'yes'),
        ),
      ).toBeOnTheScreen();
    });

    it('shows a lost Position as "Lost" with what it cost, and no buttons', async () => {
      const lost = upPosition(settledEvent, {
        status: 'settled',
        currentValue: '0.00',
        unrealizedPnl: '-12.80',
        unrealizedPnlPercent: '-100.00',
      });
      serveEvent(settledEvent, [lost]);
      const view = renderEvent(settledEvent);
      const id = marketId(settledEvent);

      expect(
        await view.findByTestId(
          EventMarketListTestIds.positionResult(id, 'yes'),
        ),
      ).toHaveTextContent('Lost $12.80');
      expect(
        view.queryByTestId(EventMarketListTestIds.positionBuy(id, 'yes')),
      ).not.toBeOnTheScreen();
      expect(
        view.queryByTestId(EventMarketListTestIds.positionCashOut(id, 'yes')),
      ).not.toBeOnTheScreen();
      expect(
        view.queryByTestId(EventMarketListTestIds.positionChance(id, 'yes')),
      ).not.toBeOnTheScreen();
    });

    it('shows a winning Position as "Won" with what it paid', async () => {
      const won = upPosition(settledEvent, {
        side: 'no',
        status: 'claimable',
        currentValue: '20.00',
        unrealizedPnl: '7.20',
        unrealizedPnlPercent: '56.25',
        context: { ...upContext(settledEvent), outcomeLabel: 'Down' },
      });
      serveEvent(settledEvent, [won]);
      const view = renderEvent(settledEvent);

      expect(
        await view.findByTestId(
          EventMarketListTestIds.positionResult(marketId(settledEvent), 'no'),
        ),
      ).toHaveTextContent('Won $20.00');
    });

    describe('Won or Lost', () => {
      /** The settled Event's result is "no": Down won. */
      const downPosition = (overrides: Record<string, unknown>) =>
        upPosition(settledEvent, {
          side: 'no',
          status: 'settled',
          context: { ...upContext(settledEvent), outcomeLabel: 'Down' },
          ...overrides,
        });

      const resultText = async (
        event: PredictEvent,
        position: unknown,
        side: 'yes' | 'no',
      ) => {
        serveEvent(event, [position]);
        const view = renderEvent(event);
        return view.findByTestId(
          EventMarketListTestIds.positionResult(marketId(event), side),
        );
      };

      it('shows "Won" for a winner whose PnL is zero because of the entry fee', async () => {
        const winner = downPosition({
          costBasis: '1.00',
          currentValue: '1.00',
          unrealizedPnl: '0.00',
          unrealizedPnlPercent: undefined,
        });

        expect(await resultText(settledEvent, winner, 'no')).toHaveTextContent(
          'Won $1.00',
        );
      });

      it('shows "Won" for a winner whose PnL is below zero', async () => {
        const winner = downPosition({
          costBasis: '1.01',
          currentValue: '1.00',
          unrealizedPnl: '-0.01',
          unrealizedPnlPercent: '-0.99',
        });

        expect(await resultText(settledEvent, winner, 'no')).toHaveTextContent(
          'Won $1.00',
        );
      });

      it('names the winner, not a loss, when the Position has a cost but no confirmed payout', async () => {
        const loser = upPosition(settledEvent, {
          status: 'settled',
          costBasis: '12.80',
          currentValue: undefined,
          unrealizedPnl: undefined,
          unrealizedPnlPercent: undefined,
        });

        expect(await resultText(settledEvent, loser, 'yes')).toHaveTextContent(
          'Down won',
        );
      });

      it('names the winning side for a winner that has no value', async () => {
        const winner = downPosition({
          costBasis: '12.80',
          currentValue: undefined,
          unrealizedPnl: undefined,
          unrealizedPnlPercent: undefined,
        });

        expect(await resultText(settledEvent, winner, 'no')).toHaveTextContent(
          'Down won',
        );
      });

      it('reads a payout above zero as a win when the Market has no result', async () => {
        const noResult = withMarket(settledEvent, { result: undefined });
        const winner = upPosition(noResult, {
          side: 'no',
          status: 'settled',
          costBasis: '1.00',
          currentValue: '1.00',
          unrealizedPnl: '0.00',
          unrealizedPnlPercent: undefined,
        });

        expect(await resultText(noResult, winner, 'no')).toHaveTextContent(
          'Won $1.00',
        );
      });

      it('reads a payout of zero as a loss when the Market has no result', async () => {
        const noResult = withMarket(settledEvent, { result: undefined });
        const loser = upPosition(noResult, {
          status: 'settled',
          costBasis: '12.80',
          currentValue: '0.00',
          unrealizedPnl: '-12.80',
        });

        expect(await resultText(noResult, loser, 'yes')).toHaveTextContent(
          'Lost $12.80',
        );
      });
    });

    it('says which side won from the Market result when the Position has no cost or value', async () => {
      const bare = upPosition(determinedEvent, {
        status: 'settled',
        costBasis: undefined,
        currentValue: undefined,
        unrealizedPnl: undefined,
        unrealizedPnlPercent: undefined,
      });
      serveEvent(determinedEvent, [bare]);
      const view = renderEvent(determinedEvent);

      expect(
        await view.findByTestId(
          EventMarketListTestIds.positionResult(
            marketId(determinedEvent),
            'yes',
          ),
        ),
      ).toHaveTextContent('Down won');
    });

    it('shows no line for a resolved Position with neither cost and value nor a result', async () => {
      const unknown = withMarket(settledEvent, { result: undefined });
      const bare = upPosition(unknown, {
        status: 'settled',
        costBasis: undefined,
        currentValue: undefined,
        unrealizedPnl: undefined,
        unrealizedPnlPercent: undefined,
      });
      serveEvent(unknown, [bare]);
      const view = renderEvent(unknown);
      const id = marketId(unknown);

      await view.findByTestId(EventMarketListTestIds.positionRow(id, 'yes'));

      expect(
        view.queryByTestId(EventMarketListTestIds.positionResult(id, 'yes')),
      ).not.toBeOnTheScreen();
    });

    it('hides Won and Lost amounts in privacy mode while keeping the winning side visible', async () => {
      const lost = upPosition(settledEvent, {
        status: 'settled',
        currentValue: '0.00',
        unrealizedPnl: '-12.80',
        unrealizedPnlPercent: '-100.00',
      });
      const bareWinner = upPosition(settledEvent, {
        side: 'no',
        status: 'settled',
        costBasis: undefined,
        currentValue: undefined,
        unrealizedPnl: undefined,
        unrealizedPnlPercent: undefined,
        context: { ...upContext(settledEvent), outcomeLabel: 'Down' },
      });
      serveEvent(settledEvent, [lost, bareWinner]);
      const view = renderEvent(settledEvent, {
        privacyMode: true,
      });
      const id = marketId(settledEvent);

      expect(
        await view.findByTestId(
          EventMarketListTestIds.positionResult(id, 'yes'),
        ),
      ).not.toHaveTextContent(/\$12\.80/u);
      expect(
        view.getByTestId(EventMarketListTestIds.positionResult(id, 'no')),
      ).toHaveTextContent('Down won');
    });

    it('lists no resolved Position on a standard Event', async () => {
      const standardSettled = { ...settledEvent, window: undefined };
      const lost = upPosition(standardSettled, {
        status: 'settled',
        currentValue: '0.00',
        unrealizedPnl: '-12.80',
      });
      serveEvent(standardSettled, [lost]);
      const view = renderEvent(standardSettled);

      await view.findByTestId(
        MarketStandardCardTestIds.card(marketId(settledEvent)),
      );
      await waitFor(() =>
        expect(
          messengerCall.mock.calls.some(
            ([action]) => action === 'PredictPortfolioService:getPositions',
          ),
        ).toBe(true),
      );

      expect(
        view.queryByTestId(EventMarketListTestIds.POSITIONS_TAB),
      ).not.toBeOnTheScreen();
    });
  });
});
