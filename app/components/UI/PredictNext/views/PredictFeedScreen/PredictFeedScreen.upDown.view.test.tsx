import '../../../../../../tests/component-view/mocks';
import { renderPredictFeedScreen } from '../../../../../../tests/component-view/renderers/predictNext';
import {
  answerPredictNextCatalog,
  configurePredictNextCatalog,
  publishPredictNextIndexSnapshot,
  publishPredictNextQuoteUpdate,
  resetPredictNextCatalog,
} from '../../../../../../tests/component-view/fixtures/predictNext';
import Engine from '../../../../../core/Engine';
// eslint-disable-next-line import-x/no-namespace -- spy on the named `useNetInfo` export
import * as NetInfoModule from '@react-native-community/netinfo';
import { act, fireEvent, waitFor, within } from '@testing-library/react-native';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { analytics } from '../../../../../util/analytics/analytics';
import cryptoUpDownLiveFeed from '../../contracts/v1/fixtures/crypto-up-down-live-feed.json';
import {
  KALSHI_CRYPTO_UP_DOWN_CATALOG,
  KALSHI_STATIC_VENUE_CATALOG,
} from '../../contracts/v1/fixtures/kalshiVenueCatalog';
import { parsePredictFeed } from '../../contracts/v1/marketData';
import { KALSHI_VENUE_ID } from '../../adapters/remote/KalshiRemoteAdapter';
import type {
  PredictDecimal,
  PredictEntityId,
  PredictEvent,
  PredictFeedId,
  PredictTimestamp,
} from '../../types';
import { EventCardUpDownTestIds as CardIds } from '../../events/cards/EventCardUpDown.testIds';
import { PredictEventScreenTestIds } from '../PredictEvent/PredictEventScreen.testIds';
import { PredictOrderFlowTestIds } from '../PredictOrderFlow/internal/PredictOrderFlow.testIds';
import { PredictFeedScreenTestIds } from './PredictFeedScreen.testIds';

import type NetInfoMock from '../../../../../__mocks__/@react-native-community/netinfo';

const netInfoMock = NetInfoModule.default as unknown as typeof NetInfoMock;
const messengerCall = Engine.controllerMessenger.call as unknown as jest.Mock;
const [BTC_TEMPLATE] = parsePredictFeed(cryptoUpDownLiveFeed).events;
const LIVE_FEED_ID = KALSHI_CRYPTO_UP_DOWN_CATALOG.feeds[
  'crypto-up-down-live'
] as PredictFeedId;
const CRYPTO_FEED_ID = KALSHI_CRYPTO_UP_DOWN_CATALOG.feeds
  .crypto as PredictFeedId;

const WINDOW_MS = 15 * 60 * 1000;
/** A closed window reads the Feed again every WINDOW_ROLLOVER_RETRY_MS, and the
 * Feed serves the next window on the third read: past the default timeout. */
const ROLLOVER_WAIT_MS = 8_000;
const iso = (ms: number) => new Date(ms).toISOString() as PredictTimestamp;

/** A live window for `coin` that opened `elapsedMs` ago. */
const makeWindowEvent = (
  coin: 'BTC' | 'ETH',
  elapsedMs = 4 * 60 * 1000,
  priceToBeat: string | null = '60461.27',
): PredictEvent => {
  const startsAt = Date.now() - elapsedMs;
  return {
    ...BTC_TEMPLATE,
    id: `KX${coin}15M-live` as PredictEntityId,
    title: coin === 'BTC' ? 'Bitcoin up or down' : 'Ethereum up or down',
    startsAt: iso(startsAt),
    closesAt: iso(startsAt + WINDOW_MS),
    window: {
      ...(BTC_TEMPLATE.window as NonNullable<PredictEvent['window']>),
      coin,
      priceToBeat,
      next: undefined,
    },
  };
};

const standardEvent: PredictEvent = {
  ...BTC_TEMPLATE,
  id: 'crypto-standard-1' as PredictEntityId,
  title: 'Will BTC hit 100k?',
  window: undefined,
};

const ENABLED = {
  predictConfig: {
    enabled: true,
    venues: {
      polymarket: { enabled: false },
      kalshi: { enabled: true },
    },
    venueSelection: { enabled: false },
  },
};

const configureFeeds = (
  feeds: Partial<Record<string, readonly PredictEvent[] | Error | 'pending'>>,
) => {
  messengerCall.mockImplementation(
    async (
      action: string,
      venueId: string,
      feedId: PredictFeedId,
    ): Promise<unknown> => {
      const catalogResponse = answerPredictNextCatalog(action);
      if (catalogResponse) {
        return catalogResponse;
      }
      if (action !== 'PredictMarketDataService:getFeed') {
        return Promise.resolve(undefined);
      }
      const served = feeds[feedId] ?? [];
      if (served instanceof Error) {
        return Promise.reject(served);
      }
      if (served === 'pending') {
        return new Promise(() => undefined);
      }
      return Promise.resolve({
        venueId,
        id: feedId,
        title: feedId,
        events: served,
      });
    },
  );
};

const snapshotFor = (eventId: string) => ({
  venueId: KALSHI_VENUE_ID,
  eventId,
  coin: 'BTC',
  average60s: '60512.84',
  value: '60517.39',
  observedAt: iso(Date.now()),
  points: [],
});

/** The chart draws once it knows its width. */
const layoutChart = (
  view: ReturnType<typeof renderPredictFeedScreen>,
  eventId: string,
) =>
  fireEvent(view.getByTestId(CardIds.chart(eventId)), 'layout', {
    nativeEvent: { layout: { width: 320, height: 72 } },
  });

const renderCrypto = (flags: Record<string, unknown> = ENABLED) =>
  renderPredictFeedScreen(
    { venueId: KALSHI_VENUE_ID, feedScreenId: 'crypto' },
    { remoteFeatureFlags: flags },
  );

describe('Crypto Feed Screen Up/Down cards', () => {
  beforeEach(() => {
    // Each test serves its own Feeds: drop the last implementation too.
    messengerCall.mockReset();
    (Engine.controllerMessenger.subscribe as unknown as jest.Mock).mockClear();
    configurePredictNextCatalog(KALSHI_CRYPTO_UP_DOWN_CATALOG);
    netInfoMock.__setMockNetInfo({ type: 'wifi', isInternetReachable: true });
  });

  afterEach(() => {
    netInfoMock.__resetMockNetInfo();
  });

  afterAll(() => {
    resetPredictNextCatalog();
  });

  it('shows a live BTC and ETH card above the standard list', async () => {
    configureFeeds({
      [LIVE_FEED_ID]: [makeWindowEvent('BTC'), makeWindowEvent('ETH')],
      [CRYPTO_FEED_ID]: [standardEvent],
    });

    const view = renderCrypto();

    const btc = await view.findByTestId(
      CardIds.root(KALSHI_VENUE_ID, 'KXBTC15M-live'),
    );
    expect(btc).toBeOnTheScreen();
    expect(
      view.getByTestId(CardIds.root(KALSHI_VENUE_ID, 'KXETH15M-live')),
    ).toBeOnTheScreen();
    expect(
      view.getByTestId(PredictFeedScreenTestIds.LIVE_WINDOWS),
    ).toBeOnTheScreen();
    expect(view.getByTestId(CardIds.title('KXBTC15M-live'))).toHaveTextContent(
      'BTC Up/Down - 15 min',
    );
    expect(
      view.getByTestId(CardIds.countdown('KXBTC15M-live')),
    ).toHaveTextContent(/^1[01]:\d\d$/);
    // No index frame has arrived yet: the chart is a skeleton.
    expect(
      view.getByTestId(CardIds.chartSkeleton('KXBTC15M-live')),
    ).toBeOnTheScreen();
    expect(
      await view.findByTestId(
        CardIds.root(KALSHI_VENUE_ID, 'crypto-standard-1'),
      ),
    ).toBeOnTheScreen();
    expect(view.queryByTestId(CardIds.up('crypto-standard-1'))).toBeNull();
  });

  it('shows the gap to the price to beat once the index topic sends its first frame', async () => {
    configureFeeds({ [LIVE_FEED_ID]: [makeWindowEvent('BTC')] });
    const view = renderCrypto();
    await view.findByTestId(CardIds.root(KALSHI_VENUE_ID, 'KXBTC15M-live'));

    await act(async () => {
      publishPredictNextIndexSnapshot(snapshotFor('KXBTC15M-live'));
    });
    await view.findByTestId(CardIds.chart('KXBTC15M-live'));
    layoutChart(view, 'KXBTC15M-live');

    expect(
      await view.findByTestId(CardIds.delta('KXBTC15M-live')),
    ).toHaveTextContent('+$51.57 above target');
  });

  it('draws no target pill while the price to beat is not set', async () => {
    configureFeeds({
      [LIVE_FEED_ID]: [makeWindowEvent('BTC', 5_000, null)],
    });
    const view = renderCrypto();
    await view.findByTestId(CardIds.root(KALSHI_VENUE_ID, 'KXBTC15M-live'));

    await act(async () => {
      publishPredictNextIndexSnapshot(snapshotFor('KXBTC15M-live'));
    });
    await view.findByTestId(CardIds.chart('KXBTC15M-live'));
    layoutChart(view, 'KXBTC15M-live');

    expect(view.queryByTestId(CardIds.delta('KXBTC15M-live'))).toBeNull();
  });

  it('keeps the live card mounted when its quotes update', async () => {
    const btc = makeWindowEvent('BTC');
    configureFeeds({ [LIVE_FEED_ID]: [btc] });
    const view = renderCrypto();
    const card = await view.findByTestId(
      CardIds.root(KALSHI_VENUE_ID, 'KXBTC15M-live'),
    );
    const [market] = btc.markets;

    // A live quote gives the screen a new list of live windows.
    await act(async () => {
      publishPredictNextQuoteUpdate({
        venueId: KALSHI_VENUE_ID,
        marketId: market.id,
        outcomes: [
          {
            id: market.outcomes[0].id,
            side: market.outcomes[0].side,
            askPrice: '0.61' as PredictDecimal,
          },
          {
            id: market.outcomes[1].id,
            side: market.outcomes[1].side,
            askPrice: '0.41' as PredictDecimal,
          },
        ],
        updatedAt: iso(Date.now()),
      });
    });

    expect(view.getByTestId(CardIds.up('KXBTC15M-live'))).toHaveTextContent(
      /61/,
    );
    // The same host element: the card was not unmounted and mounted again.
    expect(
      view.getByTestId(CardIds.root(KALSHI_VENUE_ID, 'KXBTC15M-live')),
    ).toBe(card);
  });

  it('shows the timer, with no CLOSING word, in the last seconds', async () => {
    configureFeeds({
      [LIVE_FEED_ID]: [makeWindowEvent('BTC', WINDOW_MS - 20_000)],
    });

    const view = renderCrypto();

    expect(
      await view.findByTestId(CardIds.countdown('KXBTC15M-live')),
    ).toHaveTextContent(/^00:(1\d|2[01])$/);
    expect(view.queryByText(/closing/i)).toBeNull();
  });

  it('rolls a closed window over to the next one without user action', async () => {
    const closed = makeWindowEvent('BTC', WINDOW_MS + 2_000);
    const next = {
      ...makeWindowEvent('BTC', 1_000),
      id: 'KXBTC15M-next' as PredictEntityId,
    };
    // The Feed serves the closed window first, then the next one.
    let reads = 0;
    messengerCall.mockImplementation(
      async (action: string, venueId: string, feedId: PredictFeedId) => {
        const catalogResponse = answerPredictNextCatalog(action);
        if (catalogResponse) {
          return catalogResponse;
        }
        if (action !== 'PredictMarketDataService:getFeed') {
          return Promise.resolve(undefined);
        }
        if (feedId !== LIVE_FEED_ID) {
          return Promise.resolve({
            venueId,
            id: feedId,
            title: feedId,
            events: [],
          });
        }
        reads += 1;
        return Promise.resolve({
          venueId,
          id: feedId,
          title: feedId,
          events: reads > 2 ? [next] : [closed],
        });
      },
    );

    const view = renderCrypto();

    expect(
      await view.findByTestId(CardIds.countdown('KXBTC15M-live')),
    ).toHaveTextContent('Round ended');
    expect(view.getByTestId(CardIds.up('KXBTC15M-live'))).toBeDisabled();
    expect(
      await view.findByTestId(
        CardIds.root(KALSHI_VENUE_ID, 'KXBTC15M-next'),
        undefined,
        { timeout: ROLLOVER_WAIT_MS },
      ),
    ).toBeOnTheScreen();
    expect(
      view.queryByTestId(CardIds.root(KALSHI_VENUE_ID, 'KXBTC15M-live')),
    ).toBeNull();
  });

  it('shows a window once when the standard Feed also lists it', async () => {
    configureFeeds({
      [LIVE_FEED_ID]: [makeWindowEvent('BTC')],
      [CRYPTO_FEED_ID]: [makeWindowEvent('BTC'), standardEvent],
    });

    const view = renderCrypto();
    await view.findByTestId(CardIds.root(KALSHI_VENUE_ID, 'crypto-standard-1'));

    expect(
      view.getAllByTestId(CardIds.root(KALSHI_VENUE_ID, 'KXBTC15M-live')),
    ).toHaveLength(1);
    expect(
      within(
        view.getByTestId(PredictFeedScreenTestIds.LIVE_WINDOWS),
      ).getAllByTestId(CardIds.root(KALSHI_VENUE_ID, 'KXBTC15M-live')),
    ).toHaveLength(1);
  });

  it('reports Feed Viewed once both reads land, counting a window in the live block and not the list', async () => {
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    let answerLive: (events: readonly PredictEvent[]) => void = () => undefined;
    const liveFeed = new Promise<readonly PredictEvent[]>((resolve) => {
      answerLive = resolve;
    });
    const standard = [makeWindowEvent('BTC'), standardEvent];
    messengerCall.mockImplementation(
      async (action: string, venueId: string, feedId: PredictFeedId) => {
        const catalogResponse = answerPredictNextCatalog(action);
        if (catalogResponse) {
          return catalogResponse;
        }
        if (action !== 'PredictMarketDataService:getFeed') {
          return undefined;
        }
        const events = feedId === LIVE_FEED_ID ? await liveFeed : standard;
        return { venueId, id: feedId, title: feedId, events };
      },
    );
    const feedViewed = () =>
      trackEvent.mock.calls
        .map(([event]) => event as { name: string; properties: object })
        .filter(
          ({ name }) => name === MetaMetricsEvents.PREDICT_FEED_VIEWED.category,
        );

    const view = renderCrypto();
    await view.findByTestId(CardIds.root(KALSHI_VENUE_ID, 'crypto-standard-1'));

    expect(feedViewed()).toEqual([]);
    await act(async () => answerLive([makeWindowEvent('BTC')]));

    await waitFor(() =>
      expect(feedViewed()).toEqual([
        expect.objectContaining({
          properties: expect.objectContaining({
            feed_screen_id: 'crypto',
            events_loaded_count: 1,
            live_window_count: 1,
            view_state: 'content',
          }),
        }),
      ]),
    );
    trackEvent.mockRestore();
  });

  it('keeps the live cards while the standard Feed is loading', async () => {
    configureFeeds({
      [LIVE_FEED_ID]: [makeWindowEvent('BTC')],
      [CRYPTO_FEED_ID]: 'pending',
    });

    const view = renderCrypto();

    expect(
      await view.findByTestId(CardIds.root(KALSHI_VENUE_ID, 'KXBTC15M-live')),
    ).toBeOnTheScreen();
    expect(
      view.getByTestId(PredictFeedScreenTestIds.LOADING),
    ).toBeOnTheScreen();
  });

  it('keeps the live cards when the standard Feed fails, with the error under them', async () => {
    configureFeeds({
      [LIVE_FEED_ID]: [makeWindowEvent('BTC')],
      [CRYPTO_FEED_ID]: new Error('boom'),
    });

    const view = renderCrypto();

    expect(
      await view.findByTestId(PredictFeedScreenTestIds.ERROR),
    ).toBeOnTheScreen();
    expect(
      view.getByTestId(CardIds.root(KALSHI_VENUE_ID, 'KXBTC15M-live')),
    ).toBeOnTheScreen();
  });

  it('opens the default Event screen from a card tap', async () => {
    configureFeeds({ [LIVE_FEED_ID]: [makeWindowEvent('BTC')] });
    const view = renderCrypto();

    fireEvent.press(
      await view.findByTestId(
        CardIds.content(KALSHI_VENUE_ID, 'KXBTC15M-live'),
      ),
    );

    expect(
      await view.findByTestId(PredictEventScreenTestIds.VIEW),
    ).toBeOnTheScreen();
  });

  it('opens the Order Flow from the Up button', async () => {
    configureFeeds({ [LIVE_FEED_ID]: [makeWindowEvent('BTC')] });
    const view = renderCrypto();

    fireEvent.press(await view.findByTestId(CardIds.up('KXBTC15M-live')));

    expect(
      await view.findByTestId(PredictOrderFlowTestIds.SHEET),
    ).toBeOnTheScreen();
  });

  it('shows no live cards and reads no live Feed when the Venue lacks its key', async () => {
    configurePredictNextCatalog({
      ...KALSHI_CRYPTO_UP_DOWN_CATALOG,
      feeds: {
        ...KALSHI_STATIC_VENUE_CATALOG.feeds,
        crypto: 'crypto',
      },
    });
    configureFeeds({
      [LIVE_FEED_ID]: [makeWindowEvent('BTC')],
      [CRYPTO_FEED_ID]: [standardEvent],
    });

    const view = renderCrypto();

    expect(
      await view.findByTestId(
        CardIds.root(KALSHI_VENUE_ID, 'crypto-standard-1'),
      ),
    ).toBeOnTheScreen();
    expect(
      view.queryByTestId(PredictFeedScreenTestIds.LIVE_WINDOWS),
    ).toBeNull();
    expect(view.queryByTestId(CardIds.up('KXBTC15M-live'))).toBeNull();
    expect(
      messengerCall.mock.calls.filter(
        ([action, , feedId]) =>
          action === 'PredictMarketDataService:getFeed' &&
          feedId === LIVE_FEED_ID,
      ),
    ).toEqual([]);
  });
});
