import {
  buildPredictNextIntegrationHarness as createPredictNextIntegrationHarness,
  type PredictLiveDataFakeSocket,
  type PredictNextIntegrationHarness,
} from '../../../../../tests/integration/harnesses/predict-next';
import { PREDICT_LIVE_DATA_DISCONNECT_LINGER_MS } from '../adapters/remote/PredictLiveDataClient';
import { fullGameMoneylineMetadata } from '../contracts/v1/fixtures/fullGameMoneyline';
import { type PredictEntityId, type PredictFeedId } from '../types';
import { KALSHI_VENUE_ID } from '../adapters/remote/KalshiRemoteAdapter';
import { MARKET_DATA_EVENT_STALE_TIME } from '../queries/marketDataQueries';

const id = (value: string) => value as PredictEntityId;

const market = (marketId: string) => ({
  id: marketId,
  question: marketId,
  status: 'active',
  outcomes: [
    { id: `${marketId}:yes`, side: 'yes', label: 'Yes', askPrice: '0.42' },
    { id: `${marketId}:no`, side: 'no', label: 'No', askPrice: '0.61' },
  ],
});

const game = (status: string, startsAt: string) => ({
  startsAt,
  sports: {
    sport: { id: 'american-football', label: 'American football' },
    game: {
      status,
      homeTeam: { name: 'Home' },
      awayTeam: { name: 'Away' },
      observedAt: '2026-09-08T12:00:00.000Z',
    },
  },
});

/** Feed cards: two Markets each, no Game. */
const feedEvents = {
  'event-1': {
    venueId: 'kalshi',
    id: 'event-1',
    title: 'Event 1',
    markets: [market('e1-m1'), market('e1-m2')],
  },
  'event-2': {
    venueId: 'kalshi',
    id: 'event-2',
    title: 'Event 2',
    markets: [market('e2-m1'), market('e2-m2')],
  },
  'event-3': {
    venueId: 'kalshi',
    id: 'event-3',
    title: 'Event 3',
    markets: [market('e3-m1'), market('e3-m2'), market('e3-m3')],
  },
  'live-game': {
    venueId: 'kalshi',
    id: 'live-game',
    title: 'Live game',
    ...game('in_progress', '2026-09-08T11:00:00.000Z'),
    markets: [market('lg-m1')],
  },
  'future-game': {
    venueId: 'kalshi',
    id: 'future-game',
    title: 'Future game',
    ...game('scheduled', '2999-01-01T00:00:00.000Z'),
    markets: [market('fg-m1')],
  },
  /** Kickoff 70 minutes after {@link WINDOW_TEST_NOW}: outside the window. */
  'window-game': {
    venueId: 'kalshi',
    id: 'window-game',
    title: 'Window game',
    ...game('scheduled', '2026-09-08T13:10:00.000Z'),
    markets: [market('wg-m1')],
  },
  /** A standard card shows three Markets; the other two are hidden props. */
  props: {
    venueId: 'kalshi',
    id: 'props',
    title: 'Props',
    markets: ['p-m1', 'p-m2', 'p-m3', 'p-m4', 'p-m5'].map(market),
  },
};

/** Fixed clock for the game-window journey, so `startsAt` stays meaningful. */
const WINDOW_TEST_NOW = new Date('2026-09-08T12:00:00.000Z');

const marketIds = (eventId: keyof typeof feedEvents) =>
  feedEvents[eventId].markets.map(({ id: marketId }) => marketId);

// The client resolves a bearer token before opening the socket, and the
// service resolves the Event through the REST read; a few awaits settle both.
const settle = async (): Promise<void> => {
  for (let tick = 0; tick < 10; tick += 1) {
    await Promise.resolve();
  }
  await new Promise<void>((resolve) => setImmediate(resolve));
};

const watch = (harness: PredictNextIntegrationHarness, ...ids: string[]) =>
  harness.messenger.call(
    'PredictLiveDataService:watchEvents',
    KALSHI_VENUE_ID,
    ids.map(id),
  );

const unwatch = (harness: PredictNextIntegrationHarness, ...ids: string[]) =>
  harness.messenger.call(
    'PredictLiveDataService:unwatchEvents',
    KALSHI_VENUE_ID,
    ids.map(id),
  );

const openAndWelcome = async (
  harness: PredictNextIntegrationHarness,
  limits?: Parameters<PredictLiveDataFakeSocket['welcome']>[0],
): Promise<PredictLiveDataFakeSocket> => {
  await settle();
  const socket = harness.sockets[harness.sockets.length - 1];
  socket.open();
  socket.welcome(limits);
  return socket;
};

describe('PredictNext live-data subscriptions', () => {
  const harnesses: PredictNextIntegrationHarness[] = [];
  const buildHarness = () => {
    const harness = createPredictNextIntegrationHarness((url) => {
      const match = /\/events\/([^/?]+)/u.exec(url);
      const event = match
        ? feedEvents[match[1] as keyof typeof feedEvents]
        : undefined;
      return event ? { body: event } : { status: 404 };
    });
    harnesses.push(harness);
    return harness;
  };

  beforeEach(() => {
    // Timers drive linger/reconnect; the promise plumbing stays real.
    jest.useFakeTimers({
      doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'],
    });
  });

  afterEach(() => {
    harnesses.forEach((harness) =>
      harness.sockets.forEach((socket) =>
        expect(socket.violations).toEqual([]),
      ),
    );
    harnesses.splice(0).forEach((harness) => harness.destroy());
    jest.useRealTimers();
  });

  it('authenticates with the bearer token in the first frame, not the URL', async () => {
    const harness = buildHarness();

    watch(harness, 'event-1');
    await settle();
    const socket = harness.sockets[0];
    socket.open();

    expect(socket.url).not.toContain('token');
    expect(socket.auth).toEqual([{ type: 'auth', token: 'test-bearer-token' }]);
    expect(socket.sent).toEqual([]);

    socket.welcome();
    await settle();

    expect(socket.subscribedIds('market')).toEqual(marketIds('event-1'));
  });

  it('subscribes and unsubscribes Feed cards as they scroll in and out', async () => {
    const harness = buildHarness();

    // First page: card 1 is on screen.
    watch(harness, 'event-1');
    const socket = await openAndWelcome(harness);
    await settle();

    expect(socket.subscribedIds('market')).toEqual(marketIds('event-1'));
    expect(socket.subscribedIds('game')).toEqual([]);

    // Scroll: card 1 leaves, card 2 enters.
    unwatch(harness, 'event-1');
    watch(harness, 'event-2');
    await settle();

    expect(socket.subscribedIds('market')).toEqual(marketIds('event-2'));
    expect(socket.sent).toEqual([
      {
        type: 'subscribe',
        topic: 'market',
        venueId: 'kalshi',
        markets: marketIds('event-1'),
      },
      {
        type: 'unsubscribe',
        topic: 'market',
        venueId: 'kalshi',
        markets: marketIds('event-1'),
      },
      {
        type: 'subscribe',
        topic: 'market',
        venueId: 'kalshi',
        markets: marketIds('event-2'),
      },
    ]);

    // Scroll back: card 1 is resolved from the REST cache, not refetched.
    const eventReads = () =>
      harness.fetchMock.mock.calls.filter(([url]) =>
        String(url).includes('/events/event-1'),
      ).length;
    const readsBefore = eventReads();
    watch(harness, 'event-1');
    await settle();

    expect(eventReads()).toBe(readsBefore);
    expect(socket.subscribedIds('market')).toEqual([
      ...marketIds('event-2'),
      ...marketIds('event-1'),
    ]);
  });

  it('holds exactly one upstream subscription for an Event visible on Home and Feed', async () => {
    const harness = buildHarness();

    watch(harness, 'event-1'); // Home
    watch(harness, 'event-1'); // Feed
    const socket = await openAndWelcome(harness);
    await settle();

    const subscribes = () =>
      socket.sent.filter((frame) => frame.type === 'subscribe');
    expect(subscribes()).toHaveLength(1);
    expect(socket.subscribedIds('market')).toEqual(marketIds('event-1'));
    expect(
      harness.fetchMock.mock.calls.filter(([url]) =>
        String(url).includes('/events/event-1'),
      ),
    ).toHaveLength(1);

    // Home scrolls it out: Feed still holds it.
    unwatch(harness, 'event-1');
    await settle();
    expect(socket.subscribedIds('market')).toEqual(marketIds('event-1'));
    expect(socket.sent.filter((frame) => frame.type === 'unsubscribe')).toEqual(
      [],
    );

    // Feed leaves too: the upstream subscription is released once.
    unwatch(harness, 'event-1');
    await settle();
    expect(socket.subscribedIds('market')).toEqual([]);
    expect(socket.sent.filter((frame) => frame.type === 'unsubscribe')).toEqual(
      [
        {
          type: 'unsubscribe',
          topic: 'market',
          venueId: 'kalshi',
          markets: marketIds('event-1'),
        },
      ],
    );
  });

  it('leaves zero active subscriptions after the Event Screen unmounts', async () => {
    const harness = buildHarness();

    watch(harness, 'live-game');
    const socket = await openAndWelcome(harness);
    await settle();
    expect(socket.subscribedIds('market')).toEqual(marketIds('live-game'));
    expect(socket.subscribedIds('game')).toEqual(['live-game']);

    unwatch(harness, 'live-game');
    await settle();

    expect(socket.subscribedIds('market')).toEqual([]);
    expect(socket.subscribedIds('game')).toEqual([]);
    expect(harness.liveDataService.watchedEventIds).toEqual([]);

    // With nothing watched the connection is dropped after the linger window.
    jest.advanceTimersByTime(PREDICT_LIVE_DATA_DISCONNECT_LINGER_MS);
    expect(socket.readyState).toBe(3);
  });

  it('subscribes the game subject only for live Games or Games inside the window', async () => {
    const harness = buildHarness();

    watch(harness, 'live-game', 'future-game');
    const socket = await openAndWelcome(harness);
    await settle();

    expect(socket.subscribedIds('game')).toEqual(['live-game']);
    expect(socket.subscribedIds('market')).toEqual([
      ...marketIds('live-game'),
      ...marketIds('future-game'),
    ]);
  });

  it('subscribes the game subject when a watched Game enters the window', async () => {
    jest.setSystemTime(WINDOW_TEST_NOW);
    const harness = buildHarness();

    // Kickoff is 70 minutes out: Markets only, no Game yet.
    watch(harness, 'window-game');
    const socket = await openAndWelcome(harness);
    await settle();

    expect(socket.subscribedIds('market')).toEqual(marketIds('window-game'));
    expect(socket.subscribedIds('game')).toEqual([]);

    // Ten minutes on, the card is still on screen and kickoff is inside the
    // window: the Event upgrades itself without being re-watched.
    jest.advanceTimersByTime(10 * 60_000);
    await settle();

    expect(socket.subscribedIds('game')).toEqual(['window-game']);
    expect(socket.subscribedIds('market')).toEqual(marketIds('window-game'));

    unwatch(harness, 'window-game');
    await settle();

    expect(socket.subscribedIds('game')).toEqual([]);
  });

  it('degrades deterministically when the visible set exceeds the market cap', async () => {
    const harness = buildHarness();

    // Three cards on screen, seven Markets, but the gateway allows four.
    watch(harness, 'event-3', 'event-1', 'event-2');
    const socket = await openAndWelcome(harness, {
      market: { maxPerConnection: 4, maxPerMessage: 100 },
    });
    await settle();

    // Earliest-watched Events win, Markets in each Event's own order.
    expect(socket.subscribedIds('market')).toEqual([
      ...marketIds('event-3'),
      'e1-m1',
    ]);

    // Releasing the first card frees slots that are filled in watch order,
    // so the rest of event-1 and then event-2 come in.
    unwatch(harness, 'event-3');
    await settle();

    expect(socket.subscribedIds('market')).toEqual([
      'e1-m1',
      'e1-m2',
      'e2-m1',
      'e2-m2',
    ]);
    expect(harness.liveDataService.watchedEventIds).toEqual([
      id('event-1'),
      id('event-2'),
    ]);
  });

  it('widens a card-scoped Feed watch to every Market while the Event Screen is open', async () => {
    const harness = buildHarness();
    const cardMarkets = marketIds('props').slice(0, 3);
    const hiddenMarkets = marketIds('props').slice(3);

    // Feed card: only the three Markets the card prices.
    harness.messenger.call(
      'PredictLiveDataService:watchEvents',
      KALSHI_VENUE_ID,
      [id('props')],
      { marketScope: 'card' },
    );
    const socket = await openAndWelcome(harness);
    await settle();
    expect(socket.subscribedIds('market')).toEqual(cardMarkets);

    // Event Screen on top: the hidden lines come in, nothing is re-subscribed.
    watch(harness, 'props');
    await settle();
    expect(socket.subscribedIds('market')).toEqual(marketIds('props'));
    expect(
      socket.sent.filter((frame) => frame.type === 'subscribe'),
    ).toHaveLength(2);

    // Event Screen pops: back to the card's Markets; the Feed still holds them.
    unwatch(harness, 'props');
    await settle();
    expect(socket.subscribedIds('market')).toEqual(cardMarkets);
    expect(socket.sent.filter((frame) => frame.type === 'unsubscribe')).toEqual(
      [
        {
          type: 'unsubscribe',
          topic: 'market',
          venueId: 'kalshi',
          markets: hiddenMarkets,
        },
      ],
    );
    expect(harness.liveDataService.watchedEventIds).toEqual([id('props')]);
  });

  it('subscribes a Market a REST refresh added while the Event Screen keeps the Event watched', async () => {
    const growing = {
      venueId: 'kalshi',
      id: 'growing',
      title: 'Growing',
      markets: [market('g-m1')],
    };
    const harness = createPredictNextIntegrationHarness((url) => {
      if (url.includes('/events/growing')) {
        return { body: growing };
      }
      const match = /\/events\/([^/?]+)/u.exec(url);
      const event = match
        ? feedEvents[match[1] as keyof typeof feedEvents]
        : undefined;
      return event ? { body: event } : { status: 404 };
    });
    harnesses.push(harness);
    const visible = (...ids: string[]) => ({
      marketScope: { type: 'visible' as const, marketIds: ids.map(id) },
    });
    const watchVisible = (...ids: string[]) =>
      harness.messenger.call(
        'PredictLiveDataService:watchEvents',
        KALSHI_VENUE_ID,
        [id('growing')],
        visible(...ids),
      );
    const unwatchVisible = (...ids: string[]) =>
      harness.messenger.call(
        'PredictLiveDataService:unwatchEvents',
        KALSHI_VENUE_ID,
        [id('growing')],
        visible(...ids),
      );

    watchVisible('g-m1');
    const socket = await openAndWelcome(harness);
    await settle();
    expect(socket.subscribedIds('market')).toEqual(['g-m1']);

    // The Event goes stale and the screen's REST refresh now lists g-m2.
    growing.markets = [market('g-m1'), market('g-m2')];
    jest.advanceTimersByTime(MARKET_DATA_EVENT_STALE_TIME + 1);
    const refreshed = await harness.messenger.call(
      'PredictMarketDataService:getEvent',
      KALSHI_VENUE_ID,
      id('growing'),
    );
    expect(refreshed.markets.map(({ id: marketId }) => marketId)).toEqual([
      'g-m1',
      'g-m2',
    ]);

    // The screen re-scopes to show g-m2: the new list is watched before the
    // old one is released, so the Event never loses its last watcher.
    watchVisible('g-m1', 'g-m2');
    unwatchVisible('g-m1');
    await settle();

    expect(socket.subscribedIds('market')).toEqual(['g-m1', 'g-m2']);
    expect(socket.sent.filter((frame) => frame.type === 'unsubscribe')).toEqual(
      [],
    );
    expect(harness.liveDataService.watchedEventIds).toEqual([id('growing')]);

    // A Market of another Event is still dropped after the re-read.
    watchVisible('g-m1', 'g-m2', 'e1-m1');
    unwatchVisible('g-m1', 'g-m2');
    await settle();

    expect(socket.subscribedIds('market')).toEqual(['g-m1', 'g-m2']);
  });

  it('drops the connection in the background and resubscribes the visible set on foreground', async () => {
    const harness = buildHarness();

    watch(harness, 'live-game', 'event-1');
    const first = await openAndWelcome(harness);
    await settle();
    expect(first.subscribedIds('market')).toEqual([
      ...marketIds('live-game'),
      ...marketIds('event-1'),
    ]);

    harness.setAppState('background');
    expect(first.readyState).toBe(3);
    expect(harness.sockets).toHaveLength(1);

    harness.setAppState('active');
    const second = await openAndWelcome(harness);
    await settle();

    expect(harness.sockets).toHaveLength(2);
    expect(second.subscribedIds('market')).toEqual([
      ...marketIds('live-game'),
      ...marketIds('event-1'),
    ]);
    expect(second.subscribedIds('game')).toEqual(['live-game']);
  });

  it('reuses Feed and Search Event snapshots for card watches without firing per-Event detail reads', async () => {
    const moneylineMarket = (
      marketId: string,
      gameSelection: 'away' | 'home',
    ) => ({
      ...market(marketId),
      ...fullGameMoneylineMetadata(),
      outcomes: [
        {
          id: `${marketId}:yes`,
          side: 'yes',
          label: gameSelection === 'away' ? 'Away' : 'Home',
          askPrice: '0.42',
          gameSelection,
        },
        { id: `${marketId}:no`, side: 'no', label: 'No', askPrice: '0.61' },
      ],
    });
    const feedGame = {
      venueId: 'kalshi',
      id: 'feed-game',
      title: 'Away at Home',
      ...game('in_progress', '2026-09-08T11:00:00.000Z'),
      markets: [
        moneylineMarket('fg-away', 'away'),
        moneylineMarket('fg-home', 'home'),
      ],
    };
    const detailGame = {
      ...feedGame,
      markets: [...feedGame.markets, market('fg-spread'), market('fg-total')],
    };
    const searchEvent = {
      venueId: 'kalshi',
      id: 'search-props',
      title: 'Search Props',
      markets: ['sp-m1', 'sp-m2', 'sp-m3', 'sp-m4'].map(market),
    };
    const feedId = 'sports-football-nfl-games' as PredictFeedId;
    const harness = createPredictNextIntegrationHarness((url) => {
      if (url.includes(`/feeds/${feedId}`)) {
        return {
          body: {
            venueId: 'kalshi',
            id: feedId,
            title: 'NFL Games',
            events: [feedGame, feedEvents.props],
          },
        };
      }
      if (url.includes('/search?')) {
        return {
          body: {
            venueId: 'kalshi',
            events: [searchEvent],
          },
        };
      }
      if (url.includes('/events/feed-game')) {
        return { body: detailGame };
      }
      return { status: 404 };
    });
    harnesses.push(harness);

    await harness.messenger.call(
      'PredictMarketDataService:getFeed',
      KALSHI_VENUE_ID,
      feedId,
      { limit: 20 },
    );
    await harness.messenger.call(
      'PredictMarketDataService:searchEvents',
      KALSHI_VENUE_ID,
      { q: 'props', limit: 20 },
    );

    const urlOf = (input: RequestInfo | URL): string => {
      if (typeof input === 'string') {
        return input;
      }
      return input instanceof URL ? input.toString() : input.url;
    };
    const requestedUrls = () =>
      harness.fetchMock.mock.calls.map(([input]) => urlOf(input));
    const eventDetailRequests = () =>
      requestedUrls().filter((url) => url.includes('/events/'));

    // Watching cards from the Feed and Search subscribes immediately without
    // issuing per-Event GET /events/{id} detail requests.
    harness.messenger.call(
      'PredictLiveDataService:watchEvents',
      KALSHI_VENUE_ID,
      [id('feed-game'), id('props'), id('search-props')],
      { marketScope: 'card' },
    );
    const socket = await openAndWelcome(harness);
    await settle();

    expect(eventDetailRequests()).toEqual([]);
    expect(socket.subscribedIds('market')).toEqual([
      'fg-away',
      'fg-home',
      'p-m1',
      'p-m2',
      'p-m3',
      'sp-m1',
      'sp-m2',
      'sp-m3',
    ]);
    expect(socket.subscribedIds('game')).toEqual(['feed-game']);

    // Opening the Event Screen still fetches the full composed detail Event
    // (including sibling Spread/Total Markets that the Feed omitted).
    const fullDetail = await harness.messenger.call(
      'PredictMarketDataService:getEvent',
      KALSHI_VENUE_ID,
      id('feed-game'),
    );
    expect(fullDetail.markets.map(({ id: marketId }) => marketId)).toEqual([
      'fg-away',
      'fg-home',
      'fg-spread',
      'fg-total',
    ]);
    expect(eventDetailRequests()).toHaveLength(1);

    // Joining with a visible scope that names a composed Market upgrades the
    // subscription using the cached detail Event with no extra HTTP call.
    harness.messenger.call(
      'PredictLiveDataService:watchEvents',
      KALSHI_VENUE_ID,
      [id('feed-game')],
      {
        marketScope: {
          type: 'visible',
          marketIds: [id('fg-away'), id('fg-spread')],
        },
      },
    );
    await settle();

    expect(eventDetailRequests()).toHaveLength(1);
    expect(socket.subscribedIds('market')).toEqual([
      'fg-away',
      'fg-home',
      'p-m1',
      'p-m2',
      'p-m3',
      'sp-m1',
      'sp-m2',
      'sp-m3',
      'fg-spread',
    ]);
  });

  it('upgrades a Feed-seeded card watch to the full detail Event when an all watcher joins', async () => {
    const moneylineMarket = (
      marketId: string,
      gameSelection: 'away' | 'home',
    ) => ({
      ...market(marketId),
      ...fullGameMoneylineMetadata(),
      outcomes: [
        {
          id: `${marketId}:yes`,
          side: 'yes',
          label: gameSelection === 'away' ? 'Away' : 'Home',
          askPrice: '0.42',
          gameSelection,
        },
        { id: `${marketId}:no`, side: 'no', label: 'No', askPrice: '0.61' },
      ],
    });
    const feedGame = {
      venueId: 'kalshi',
      id: 'feed-game',
      title: 'Away at Home',
      ...game('in_progress', '2026-09-08T11:00:00.000Z'),
      markets: [
        moneylineMarket('fg-away', 'away'),
        moneylineMarket('fg-home', 'home'),
      ],
    };
    const detailGame = {
      ...feedGame,
      markets: [...feedGame.markets, market('fg-spread'), market('fg-total')],
    };
    const feedId = 'sports-football-nfl-games' as PredictFeedId;
    const harness = createPredictNextIntegrationHarness((url) => {
      if (url.includes(`/feeds/${feedId}`)) {
        return {
          body: {
            venueId: 'kalshi',
            id: feedId,
            title: 'NFL Games',
            events: [feedGame],
          },
        };
      }
      if (url.includes('/events/feed-game')) {
        return { body: detailGame };
      }
      return { status: 404 };
    });
    harnesses.push(harness);

    await harness.messenger.call(
      'PredictMarketDataService:getFeed',
      KALSHI_VENUE_ID,
      feedId,
      { limit: 20 },
    );

    harness.messenger.call(
      'PredictLiveDataService:watchEvents',
      KALSHI_VENUE_ID,
      [id('feed-game')],
      { marketScope: 'card' },
    );
    const socket = await openAndWelcome(harness);
    await settle();

    const eventDetailRequests = () =>
      harness.fetchMock.mock.calls
        .map(([input]) => {
          if (typeof input === 'string') {
            return input;
          }
          return input instanceof URL ? input.toString() : input.url;
        })
        .filter((url) => url.includes('/events/'));

    expect(eventDetailRequests()).toHaveLength(0);
    expect(socket.subscribedIds('market')).toEqual(['fg-away', 'fg-home']);

    watch(harness, 'feed-game');
    await settle();

    expect(eventDetailRequests()).toHaveLength(1);
    expect(socket.subscribedIds('market')).toEqual([
      'fg-away',
      'fg-home',
      'fg-spread',
      'fg-total',
    ]);
  });

  it('fails closed on a warm Feed card watch with an open socket when the bearer token is missing', async () => {
    const feedId = 'sports-football-nfl-games' as PredictFeedId;
    const cardA = {
      venueId: 'kalshi',
      id: 'card-a',
      title: 'Card A',
      markets: [market('m-a')],
    };
    const cardB = {
      venueId: 'kalshi',
      id: 'card-b',
      title: 'Card B',
      markets: [market('m-b')],
    };
    const harness = createPredictNextIntegrationHarness((url) => {
      if (url.includes(`/feeds/${feedId}`)) {
        return {
          body: {
            venueId: 'kalshi',
            id: feedId,
            title: 'NFL Games',
            events: [cardA, cardB],
          },
        };
      }
      return { status: 404 };
    });
    harnesses.push(harness);

    await harness.messenger.call(
      'PredictMarketDataService:getFeed',
      KALSHI_VENUE_ID,
      feedId,
      { limit: 20 },
    );

    // Watch card A first so the live-data socket opens and completes welcome.
    harness.messenger.call(
      'PredictLiveDataService:watchEvents',
      KALSHI_VENUE_ID,
      [id('card-a')],
      { marketScope: 'card' },
    );
    const socket = await openAndWelcome(harness);
    await settle();
    expect(socket.subscribedIds('market')).toEqual(['m-a']);

    // Session loses its bearer token while the socket is still open.
    harness.getBearerTokenMock.mockClear();
    harness.getBearerTokenMock.mockResolvedValue(undefined);
    const fetchCallsBefore = harness.fetchMock.mock.calls.length;

    harness.messenger.call(
      'PredictLiveDataService:watchEvents',
      KALSHI_VENUE_ID,
      [id('card-b')],
      { marketScope: 'card' },
    );
    await settle();

    expect(harness.getBearerTokenMock).toHaveBeenCalledTimes(1);
    expect(harness.fetchMock.mock.calls).toHaveLength(fetchCallsBefore);
    expect(socket.subscribedIds('market')).toEqual(['m-a']);
  });
});
