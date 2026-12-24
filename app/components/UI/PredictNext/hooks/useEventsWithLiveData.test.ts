import { act, renderHook } from '@testing-library/react-native';
import cryptoUpDownLiveFeed from '../contracts/v1/fixtures/crypto-up-down-live-feed.json';
import { fullGameMoneylineMetadata } from '../contracts/v1/fixtures/fullGameMoneyline';
import { parsePredictFeed } from '../contracts/v1/marketData';
import type { PredictGameLive, PredictQuote } from '../contracts/v1/liveData';
import { PREDICT_LIVE_DATA_SERVICE_NAME } from '../services/PredictLiveDataService';
import type {
  PredictDecimal,
  PredictEntityId,
  PredictEvent,
  PredictMarket,
  PredictOutcome,
  PredictTimestamp,
  PredictVenueId,
} from '../types';
import {
  getPresentMarketIds,
  LIVE_UPDATE_THROTTLE_MS,
  useEventsWithLiveData,
  type LiveMarketWatchScope,
} from './useEventsWithLiveData';

const mockCall = jest.fn();
const mockSubscribe = jest.fn();
const mockUnsubscribe = jest.fn();

jest.mock('../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    controllerMessenger: {
      call: (...args: unknown[]) => mockCall(...args),
      subscribe: (...args: unknown[]) => mockSubscribe(...args),
      unsubscribe: (...args: unknown[]) => mockUnsubscribe(...args),
    },
  },
}));

const venueId = 'kalshi' as PredictVenueId;

const makeMarket = (id: string): PredictMarket => ({
  id: id as PredictEntityId,
  question: id,
  status: 'active',
  outcomes: [
    {
      id: `${id}:yes` as PredictEntityId,
      side: 'yes',
      label: 'Yes',
      askPrice: '0.50' as PredictDecimal,
    },
    { id: `${id}:no` as PredictEntityId, side: 'no', label: 'No' },
  ],
});

const makeMoneylineMarket = (
  id: string,
  gameSelection: 'away' | 'home',
): PredictMarket => {
  const market = makeMarket(id);
  return {
    ...market,
    ...fullGameMoneylineMetadata(),
    outcomes: [{ ...market.outcomes[0], gameSelection }, market.outcomes[1]],
  };
};

const makeEvent = (id: string, withGame = true): PredictEvent => ({
  venueId,
  id: id as PredictEntityId,
  title: id,
  markets: [makeMarket(`${id}-m1`), makeMarket(`${id}-m2`)],
  ...(withGame
    ? {
        sports: {
          sport: {
            id: 'american-football' as PredictEntityId,
            label: 'American football',
          },
          game: {
            status: 'scheduled' as const,
            homeTeam: { name: 'Home' },
            awayTeam: { name: 'Away' },
            observedAt: '2026-09-08T12:00:00.000Z' as PredictTimestamp,
          },
        },
      }
    : {}),
});

const eventA = makeEvent('event-a');
const eventB = makeEvent('event-b');
const propsEvent = makeEvent('event-props', false);

const WATCH = `${PREDICT_LIVE_DATA_SERVICE_NAME}:watchEvents`;
const UNWATCH = `${PREDICT_LIVE_DATA_SERVICE_NAME}:unwatchEvents`;

/** `[action, venueId, eventIds]` of every watch call; scope is asserted separately. */
const watchCalls = () =>
  mockCall.mock.calls
    .filter(([action]) => action === WATCH)
    .map((call) => call.slice(0, 3));
const unwatchCalls = () =>
  mockCall.mock.calls
    .filter(([action]) => action === UNWATCH)
    .map((call) => call.slice(0, 3));
/** The `marketScope` each watch/unwatch call carried, in call order. */
const scopeCalls = () =>
  mockCall.mock.calls
    .filter(([action]) => action === WATCH || action === UNWATCH)
    .map(([action, , , options]) => [action, options]);
const marketIds = (event: PredictEvent) =>
  event.markets.map((market) => market.id);

/** Listeners the hook registered, keyed by messenger event name. */
const listeners = () =>
  new Map<string, (live: unknown) => void>(
    mockSubscribe.mock.calls.map(([eventName, listener]) => [
      eventName as string,
      listener as (live: unknown) => void,
    ]),
  );

describe('getPresentMarketIds', () => {
  it('lists the markets of every Event, with or without a Game', () => {
    expect(getPresentMarketIds([eventA, propsEvent])).toEqual([
      ...marketIds(eventA),
      ...marketIds(propsEvent),
    ]);
  });

  it('lists only card-visible Markets when the scope is card', () => {
    const away = makeMoneylineMarket('card-away', 'away');
    const home = makeMoneylineMarket('card-home', 'home');
    const spread = makeMarket('card-spread');
    const gameEvent: PredictEvent = {
      ...eventA,
      markets: [away, home, spread],
    };
    const extraProps: PredictEvent = {
      ...propsEvent,
      markets: [
        makeMarket('p1'),
        makeMarket('p2'),
        makeMarket('p3'),
        makeMarket('p4'),
      ],
    };

    expect(getPresentMarketIds([gameEvent, extraProps], 'card')).toEqual([
      away.id,
      home.id,
      extraProps.markets[0].id,
      extraProps.markets[1].id,
      extraProps.markets[2].id,
    ]);
  });
});

describe('useEventsWithLiveData', () => {
  beforeEach(() => {
    mockCall.mockClear();
    mockSubscribe.mockReset();
    mockUnsubscribe.mockClear();
    // The throttle starts its cooldown from a microtask at the end of the turn.
    jest.useFakeTimers({ doNotFake: ['queueMicrotask'] });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const endThrottle = () =>
    act(() => {
      jest.advanceTimersByTime(LIVE_UPDATE_THROTTLE_MS);
    });

  it('watches every present Event on mount, with or without a Game', () => {
    renderHook(() => useEventsWithLiveData(venueId, [propsEvent, eventA]));

    expect(watchCalls()).toEqual([
      [WATCH, venueId, [propsEvent.id, eventA.id]],
    ]);
    expect(unwatchCalls()).toEqual([]);
  });

  it('watches only newly added Event ids when the list grows', () => {
    const { rerender } = renderHook(
      ({ events }: { events: readonly PredictEvent[] }) =>
        useEventsWithLiveData(venueId, events),
      { initialProps: { events: [eventA] } },
    );

    rerender({ events: [eventA, eventB] });

    expect(watchCalls()).toEqual([
      [WATCH, venueId, [eventA.id]],
      [WATCH, venueId, [eventB.id]],
    ]);
    expect(unwatchCalls()).toEqual([]);
  });

  it('unwatches only removed Event ids when the list changes', () => {
    const { rerender } = renderHook(
      ({ events }: { events: readonly PredictEvent[] }) =>
        useEventsWithLiveData(venueId, events),
      { initialProps: { events: [eventA] } },
    );

    rerender({ events: [eventB] });

    expect(unwatchCalls()).toEqual([[UNWATCH, venueId, [eventA.id]]]);
    expect(watchCalls()).toEqual([
      [WATCH, venueId, [eventA.id]],
      [WATCH, venueId, [eventB.id]],
    ]);
  });

  it('watches only the visible Event ids and swaps on change', () => {
    const { rerender } = renderHook(
      ({
        events,
        visibleEventIds,
      }: {
        events: readonly PredictEvent[];
        visibleEventIds?: readonly PredictEntityId[];
      }) => useEventsWithLiveData(venueId, events, { visibleEventIds }),
      {
        initialProps: {
          events: [eventA, eventB],
          visibleEventIds: [eventA.id],
        },
      },
    );

    rerender({ events: [eventA, eventB], visibleEventIds: [eventB.id] });

    expect(watchCalls()).toEqual([
      [WATCH, venueId, [eventA.id]],
      [WATCH, venueId, [eventB.id]],
    ]);
    expect(unwatchCalls()).toEqual([[UNWATCH, venueId, [eventA.id]]]);
  });

  it('ignores visible ids that are not present and duplicates', () => {
    renderHook(() =>
      useEventsWithLiveData(venueId, [eventA], {
        visibleEventIds: [eventB.id, eventA.id, eventA.id],
      }),
    );

    expect(watchCalls()).toEqual([[WATCH, venueId, [eventA.id]]]);
  });

  it('releases the old Venue before watching the new one', () => {
    const otherVenueId = 'polymarket' as PredictVenueId;
    const { rerender } = renderHook(
      ({ currentVenueId }: { currentVenueId: PredictVenueId }) =>
        useEventsWithLiveData(currentVenueId, [eventA]),
      { initialProps: { currentVenueId: venueId } },
    );
    mockCall.mockClear();

    rerender({ currentVenueId: otherVenueId });

    expect(unwatchCalls()).toEqual([[UNWATCH, venueId, [eventA.id]]]);
    expect(watchCalls()).toEqual([[WATCH, otherVenueId, [eventA.id]]]);
    // The venue-keyed cleanup must run before the diff effect re-watches,
    // or the new venue's watch would be undone by the old venue's release.
    const [unwatchOrder] = mockCall.mock.calls
      .map((call, index) => ({ call, index }))
      .filter(({ call }) => call[0] === UNWATCH)
      .map(({ index }) => mockCall.mock.invocationCallOrder[index]);
    const [watchOrder] = mockCall.mock.calls
      .map((call, index) => ({ call, index }))
      .filter(({ call }) => call[0] === WATCH)
      .map(({ index }) => mockCall.mock.invocationCallOrder[index]);
    expect(unwatchOrder).toBeLessThan(watchOrder);
  });

  it('holds no watches while the surface is hidden and rewatches on show', () => {
    const { rerender } = renderHook(
      ({ isVisible }: { isVisible: boolean }) =>
        useEventsWithLiveData(venueId, [eventA, eventB], { isVisible }),
      { initialProps: { isVisible: true } },
    );

    rerender({ isVisible: false });
    expect(unwatchCalls()).toEqual([
      [UNWATCH, venueId, [eventA.id, eventB.id]],
    ]);

    rerender({ isVisible: true });
    expect(watchCalls()).toEqual([
      [WATCH, venueId, [eventA.id, eventB.id]],
      [WATCH, venueId, [eventA.id, eventB.id]],
    ]);
  });

  it('applies a snapshot replayed synchronously from watchEvents', () => {
    const replayedGame: PredictGameLive = {
      venueId,
      eventId: eventA.id,
      type: 'football_game',
      status: 'in_progress',
      observedAt: '2026-09-08T13:00:00.000Z' as PredictTimestamp,
    };
    const replayedQuotes: PredictQuote[] = eventA.markets.map(
      (market, index) => ({
        venueId,
        marketId: market.id,
        outcomes: [
          {
            id: market.outcomes[0].id,
            side: 'yes',
            askPrice: `0.6${index + 1}` as PredictDecimal,
          },
          { id: market.outcomes[1].id, side: 'no' },
        ],
        updatedAt: '2026-09-08T13:00:00.000Z' as PredictTimestamp,
      }),
    );
    // The service publishes the last known values inside watchEvents when
    // another surface already holds the Event. Only listeners registered
    // before that call can receive them.
    mockCall.mockImplementation((action: unknown) => {
      if (action !== WATCH) {
        return;
      }
      const subscribed = listeners();
      (
        subscribed.get(`${PREDICT_LIVE_DATA_SERVICE_NAME}:gameLiveUpdated`) as
          | ((live: PredictGameLive) => void)
          | undefined
      )?.(replayedGame);
      const onQuote = subscribed.get(
        `${PREDICT_LIVE_DATA_SERVICE_NAME}:quoteUpdated`,
      ) as ((quote: PredictQuote) => void) | undefined;
      replayedQuotes.forEach((quote) => onQuote?.(quote));
    });

    try {
      const { result } = renderHook(() =>
        useEventsWithLiveData(venueId, [eventA]),
      );

      expect(result.current[0]?.sports?.game?.status).toBe('in_progress');
      expect(result.current[0].markets[0].outcomes[0].askPrice).toBe('0.61');
      expect(result.current[0].markets[1].outcomes[0].askPrice).toBe('0.62');
    } finally {
      mockCall.mockReset();
    }
  });

  it('keeps the collected live values while hidden', () => {
    const { result, rerender } = renderHook(
      ({ isVisible }: { isVisible: boolean }) =>
        useEventsWithLiveData(venueId, [eventA], { isVisible }),
      { initialProps: { isVisible: true } },
    );
    const onUpdate = listeners().get(
      `${PREDICT_LIVE_DATA_SERVICE_NAME}:gameLiveUpdated`,
    ) as (live: PredictGameLive) => void;

    act(() => {
      onUpdate({
        venueId,
        eventId: eventA.id,
        type: 'football_game',
        status: 'in_progress',
        observedAt: '2026-09-08T13:00:00.000Z' as PredictTimestamp,
      });
    });
    rerender({ isVisible: false });

    expect(result.current[0]?.sports?.game?.status).toBe('in_progress');
  });

  it('keeps the newer live Game when an older snapshot arrives later', () => {
    const { result } = renderHook(() =>
      useEventsWithLiveData(venueId, [eventA]),
    );
    const onUpdate = listeners().get(
      `${PREDICT_LIVE_DATA_SERVICE_NAME}:gameLiveUpdated`,
    ) as (live: PredictGameLive) => void;

    act(() => {
      onUpdate({
        venueId,
        eventId: eventA.id,
        type: 'football_game',
        status: 'in_progress',
        score: { away: '17', home: '21' },
        observedAt: '2026-09-08T13:00:00.000Z' as PredictTimestamp,
      });
    });
    act(() => {
      onUpdate({
        venueId,
        eventId: eventA.id,
        type: 'football_game',
        status: 'in_progress',
        score: { away: '14', home: '7' },
        observedAt: '2026-09-08T12:30:00.000Z' as PredictTimestamp,
      });
    });
    endThrottle();

    expect(result.current[0]?.sports?.game?.score).toEqual({
      away: '17',
      home: '21',
    });
    expect(result.current[0]?.sports?.game?.status).toBe('in_progress');
  });

  it('keeps earlier live status and score when a later frame only patches the clock', () => {
    const { result } = renderHook(() =>
      useEventsWithLiveData(venueId, [eventA]),
    );
    const onUpdate = listeners().get(
      `${PREDICT_LIVE_DATA_SERVICE_NAME}:gameLiveUpdated`,
    ) as (live: PredictGameLive) => void;

    act(() => {
      onUpdate({
        venueId,
        eventId: eventA.id,
        type: 'football_game',
        status: 'in_progress',
        score: { away: '17', home: '21' },
        period: 'Q4',
        clock: '08:42',
        observedAt: '2026-09-08T13:00:00.000Z' as PredictTimestamp,
      });
    });
    act(() => {
      onUpdate({
        venueId,
        eventId: eventA.id,
        type: 'football_game',
        clock: '08:10',
        observedAt: '2026-09-08T13:01:00.000Z' as PredictTimestamp,
      });
    });
    endThrottle();

    expect(result.current[0]?.sports?.game).toEqual({
      ...eventA.sports?.game,
      status: 'in_progress',
      score: { away: '17', home: '21' },
      period: 'Q4',
      clock: '08:10',
      observedAt: '2026-09-08T13:01:00.000Z',
    });
  });

  it('keeps a newer REST score after a later clock-only live frame', () => {
    const { result, rerender } = renderHook(
      ({ events }: { events: readonly PredictEvent[] }) =>
        useEventsWithLiveData(venueId, events),
      { initialProps: { events: [eventA] } },
    );
    const onUpdate = listeners().get(
      `${PREDICT_LIVE_DATA_SERVICE_NAME}:gameLiveUpdated`,
    ) as (live: PredictGameLive) => void;

    act(() => {
      onUpdate({
        venueId,
        eventId: eventA.id,
        type: 'football_game',
        status: 'in_progress',
        score: { away: '7', home: '0' },
        observedAt: '2026-09-08T12:30:00.000Z' as PredictTimestamp,
      });
    });

    const restEvent: PredictEvent = {
      ...eventA,
      sports: {
        sport: eventA.sports?.sport ?? {
          id: 'american-football' as PredictEntityId,
          label: 'American football',
        },
        game: {
          status: 'in_progress',
          homeTeam: { name: 'Home' },
          awayTeam: { name: 'Away' },
          score: { away: '14', home: '7' },
          observedAt: '2026-09-08T13:00:00.000Z' as PredictTimestamp,
        },
      },
    };
    rerender({ events: [restEvent] });

    act(() => {
      onUpdate({
        venueId,
        eventId: eventA.id,
        type: 'football_game',
        clock: '09:12',
        observedAt: '2026-09-08T13:01:00.000Z' as PredictTimestamp,
      });
    });
    endThrottle();

    expect(result.current[0]?.sports?.game?.score).toEqual({
      away: '14',
      home: '7',
    });
    expect(result.current[0]?.sports?.game?.clock).toBe('09:12');
    expect(result.current[0]?.sports?.game?.status).toBe('in_progress');
  });

  it('patches streamed prices onto the matching market and keeps the rest', () => {
    const { result } = renderHook(() =>
      useEventsWithLiveData(venueId, [eventA]),
    );
    const onQuote = listeners().get(
      `${PREDICT_LIVE_DATA_SERVICE_NAME}:quoteUpdated`,
    ) as (quote: PredictQuote) => void;
    const [first, second] = eventA.markets;

    act(() => {
      onQuote({
        venueId,
        marketId: second.id,
        outcomes: [
          {
            id: second.outcomes[0].id,
            side: 'yes',
            bidPrice: '0.60' as PredictDecimal,
            askPrice: '0.65' as PredictDecimal,
          },
          {
            id: second.outcomes[1].id,
            side: 'no',
            bidPrice: '0.35' as PredictDecimal,
            askPrice: '0.40' as PredictDecimal,
          },
        ],
        volume: '42.00',
        updatedAt: '2026-09-08T13:00:00.000Z' as PredictTimestamp,
      });
    });

    const [patchedFirst, patchedSecond] = result.current[0].markets;
    expect(patchedFirst).toBe(first);
    expect(patchedSecond).toEqual({
      ...second,
      outcomes: [
        { ...second.outcomes[0], bidPrice: '0.60', askPrice: '0.65' },
        { ...second.outcomes[1], bidPrice: '0.35', askPrice: '0.40' },
      ],
      volume: '42.00',
      updatedAt: '2026-09-08T13:00:00.000Z',
    });
    expect(result.current[0].sports?.game).toBe(eventA.sports?.game);
  });

  it('ignores a quote that is older than the one already applied', () => {
    const { result } = renderHook(() =>
      useEventsWithLiveData(venueId, [eventA]),
    );
    const onQuote = listeners().get(
      `${PREDICT_LIVE_DATA_SERVICE_NAME}:quoteUpdated`,
    ) as (quote: PredictQuote) => void;
    const market = eventA.markets[0];
    const quoteAt = (updatedAt: string, askPrice: string): PredictQuote => ({
      venueId,
      marketId: market.id,
      outcomes: [
        {
          id: market.outcomes[0].id,
          side: 'yes',
          askPrice: askPrice as PredictDecimal,
        },
        { id: market.outcomes[1].id, side: 'no' },
      ],
      updatedAt: updatedAt as PredictTimestamp,
    });

    act(() => onQuote(quoteAt('2026-09-08T13:00:00.000Z', '0.70')));
    act(() => onQuote(quoteAt('2026-09-08T12:30:00.000Z', '0.20')));
    endThrottle();

    expect(result.current[0].markets[0].outcomes[0].askPrice).toBe('0.70');
  });

  it('unwatches remaining Event ids on unmount', () => {
    const { unmount } = renderHook(() =>
      useEventsWithLiveData(venueId, [eventA, eventB]),
    );

    unmount();

    expect(unwatchCalls()).toEqual([
      [UNWATCH, venueId, [eventA.id, eventB.id]],
    ]);
  });

  it('watches with the all scope by default', () => {
    const { unmount } = renderHook(() =>
      useEventsWithLiveData(venueId, [eventA]),
    );

    unmount();

    expect(scopeCalls()).toEqual([
      [WATCH, { marketScope: 'all' }],
      [UNWATCH, { marketScope: 'all' }],
    ]);
  });

  it('carries the card scope on every watch and unwatch', () => {
    const { rerender, unmount } = renderHook(
      ({ events }: { events: readonly PredictEvent[] }) =>
        useEventsWithLiveData(venueId, events, { marketScope: 'card' }),
      { initialProps: { events: [eventA] } },
    );

    rerender({ events: [eventB] });
    unmount();

    expect(scopeCalls()).toEqual([
      [WATCH, { marketScope: 'card' }],
      [WATCH, { marketScope: 'card' }],
      [UNWATCH, { marketScope: 'card' }],
      [UNWATCH, { marketScope: 'card' }],
    ]);
  });

  it('re-issues held watches under the new scope when marketScope changes', () => {
    const initialProps: { marketScope: LiveMarketWatchScope } = {
      marketScope: 'card',
    };
    const { rerender } = renderHook(
      ({ marketScope }: { marketScope: LiveMarketWatchScope }) =>
        useEventsWithLiveData(venueId, [eventA, eventB], { marketScope }),
      { initialProps },
    );

    rerender({ marketScope: 'all' });

    expect(mockCall.mock.calls).toEqual([
      [WATCH, venueId, [eventA.id, eventB.id], { marketScope: 'card' }],
      [WATCH, venueId, [eventA.id, eventB.id], { marketScope: 'all' }],
      [UNWATCH, venueId, [eventA.id, eventB.id], { marketScope: 'card' }],
    ]);
  });

  describe('visible scope', () => {
    const [m1, m2] = marketIds(eventA);
    const visible = (
      ...ids: readonly PredictEntityId[]
    ): LiveMarketWatchScope => ({ type: 'visible', marketIds: ids });
    const renderVisible = (marketScope: LiveMarketWatchScope) =>
      renderHook(
        (props: { marketScope: LiveMarketWatchScope }) =>
          useEventsWithLiveData(venueId, [eventA], props),
        { initialProps: { marketScope } },
      );

    it('carries the visible ids on the watch and the matching unwatch', () => {
      const { unmount } = renderVisible(visible(m1));

      unmount();

      expect(mockCall.mock.calls).toEqual([
        [WATCH, venueId, [eventA.id], { marketScope: visible(m1) }],
        [UNWATCH, venueId, [eventA.id], { marketScope: visible(m1) }],
      ]);
    });

    it('re-scopes by watching the new ids before releasing the old ones', () => {
      const { rerender } = renderVisible(visible(m1));

      rerender({ marketScope: visible(m1, m2) });
      rerender({ marketScope: visible(m2) });

      // Watch first, so the Event never drops to zero watchers between the
      // two calls; the service turns each pair into a Market-level diff.
      expect(mockCall.mock.calls).toEqual([
        [WATCH, venueId, [eventA.id], { marketScope: visible(m1) }],
        [WATCH, venueId, [eventA.id], { marketScope: visible(m1, m2) }],
        [UNWATCH, venueId, [eventA.id], { marketScope: visible(m1) }],
        [WATCH, venueId, [eventA.id], { marketScope: visible(m2) }],
        [UNWATCH, venueId, [eventA.id], { marketScope: visible(m1, m2) }],
      ]);
    });

    it('does not re-scope when a re-render names the same ids', () => {
      const { rerender } = renderVisible(visible(m1, m2));
      mockCall.mockClear();

      rerender({ marketScope: visible(m1, m2) });
      rerender({ marketScope: visible(m2, m1, m2) });

      expect(mockCall).not.toHaveBeenCalled();
    });

    it('keeps an empty visible list distinct from the all scope', () => {
      const { rerender } = renderVisible(visible());

      rerender({ marketScope: 'all' });

      expect(scopeCalls()).toEqual([
        [WATCH, { marketScope: visible() }],
        [WATCH, { marketScope: 'all' }],
        [UNWATCH, { marketScope: visible() }],
      ]);
    });

    it('applies quotes for every Market of the Event, not only the visible ones', () => {
      const { result } = renderVisible(visible(m1));
      const onQuote = listeners().get(
        `${PREDICT_LIVE_DATA_SERVICE_NAME}:quoteUpdated`,
      ) as (quote: PredictQuote) => void;

      act(() => {
        onQuote({
          venueId,
          marketId: m2,
          outcomes: [
            {
              id: eventA.markets[1].outcomes[0].id,
              side: 'yes',
              askPrice: '0.71' as PredictDecimal,
            },
            { id: eventA.markets[1].outcomes[1].id, side: 'no' },
          ],
          updatedAt: '2026-09-08T13:00:00.000Z' as PredictTimestamp,
        });
      });

      // A Market that just left the screen keeps its last live price.
      expect(result.current[0].markets[1].outcomes[0].askPrice).toBe('0.71');
    });
  });

  it('keeps only card-visible quotes when marketScope is card', () => {
    const away = makeMoneylineMarket('live-away', 'away');
    const home = makeMoneylineMarket('live-home', 'home');
    const spread = makeMarket('live-spread');
    const gameEvent: PredictEvent = {
      ...eventA,
      markets: [away, home, spread],
    };
    const { result } = renderHook(() =>
      useEventsWithLiveData(venueId, [gameEvent], { marketScope: 'card' }),
    );
    const onQuote = listeners().get(
      `${PREDICT_LIVE_DATA_SERVICE_NAME}:quoteUpdated`,
    ) as (quote: PredictQuote) => void;
    const quoteFor = (market: PredictMarket): PredictQuote => ({
      venueId,
      marketId: market.id,
      outcomes: [
        {
          id: market.outcomes[0].id,
          side: 'yes',
          askPrice: '0.61' as PredictDecimal,
        },
        { id: market.outcomes[1].id, side: 'no' },
      ],
      updatedAt: '2026-09-08T13:00:00.000Z' as PredictTimestamp,
    });

    act(() => {
      onQuote(quoteFor(away));
      onQuote(quoteFor(spread));
    });

    expect(result.current[0].markets[0].outcomes[0].askPrice).toBe('0.61');
    expect(result.current[0].markets[2]).toBe(spread);
  });

  it('watches the next Up/Down window after a hand-over and prices it from its quote, then from a Feed read', () => {
    const [closedWindow] = parsePredictFeed(cryptoUpDownLiveFeed).events;
    const [closedMarket] = closedWindow.markets;
    const nextId = 'KXBTC15M-26NOV261830' as PredictEntityId;
    const nextMarketId = 'KXBTC15M-26NOV261830-30' as PredictEntityId;
    const nextOutcome = (
      outcome: PredictOutcome,
      askPrice: PredictDecimal | undefined,
    ): PredictOutcome => ({
      ...outcome,
      id: `${nextMarketId}:${outcome.side}` as PredictEntityId,
      bidPrice: undefined,
      askPrice,
    });
    const nextWindow = (askPrice?: PredictDecimal): PredictEvent => ({
      ...closedWindow,
      id: nextId,
      markets: [
        {
          ...closedMarket,
          id: nextMarketId,
          outcomes: [
            nextOutcome(closedMarket.outcomes[0], askPrice),
            nextOutcome(closedMarket.outcomes[1], askPrice),
          ],
        },
      ],
    });
    const { result, rerender } = renderHook(
      ({ events }: { events: readonly PredictEvent[] }) =>
        useEventsWithLiveData(venueId, events, { marketScope: 'card' }),
      { initialProps: { events: [closedWindow] } },
    );

    // The Feed hands over a window read before its Market had prices.
    rerender({ events: [nextWindow()] });

    expect(watchCalls()).toEqual([
      [WATCH, venueId, [closedWindow.id]],
      [WATCH, venueId, [nextId]],
    ]);
    expect(unwatchCalls()).toEqual([[UNWATCH, venueId, [closedWindow.id]]]);
    expect(result.current[0].markets[0].outcomes[0].askPrice).toBeUndefined();

    // A Feed read with prices shows them while no quote has arrived.
    rerender({ events: [nextWindow('0.52' as PredictDecimal)] });
    expect(result.current[0].markets[0].outcomes[0].askPrice).toBe('0.52');

    const onQuote = listeners().get(
      `${PREDICT_LIVE_DATA_SERVICE_NAME}:quoteUpdated`,
    ) as (quote: PredictQuote) => void;
    act(() => {
      onQuote({
        venueId,
        marketId: nextMarketId,
        outcomes: [
          {
            id: `${nextMarketId}:yes` as PredictEntityId,
            side: 'yes',
            askPrice: '0.55' as PredictDecimal,
          },
          {
            id: `${nextMarketId}:no` as PredictEntityId,
            side: 'no',
            askPrice: '0.46' as PredictDecimal,
          },
        ],
        updatedAt: '2026-11-26T23:15:20.000Z' as PredictTimestamp,
      });
    });

    expect(result.current[0].markets[0].outcomes[0].askPrice).toBe('0.55');
    expect(result.current[0].markets[0].outcomes[1].askPrice).toBe('0.46');
  });

  it('keeps an Event that a quote did not touch', () => {
    const { result } = renderHook(() =>
      useEventsWithLiveData(venueId, [eventA, eventB]),
    );
    const onQuote = listeners().get(
      `${PREDICT_LIVE_DATA_SERVICE_NAME}:quoteUpdated`,
    ) as (quote: PredictQuote) => void;
    const market = eventA.markets[0];

    act(() => {
      onQuote({
        venueId,
        marketId: market.id,
        outcomes: [
          {
            id: market.outcomes[0].id,
            side: 'yes',
            askPrice: '0.61' as PredictDecimal,
          },
          { id: market.outcomes[1].id, side: 'no' },
        ],
        updatedAt: '2026-09-08T13:00:00.000Z' as PredictTimestamp,
      });
    });

    expect(result.current[1]).toBe(eventB);
    expect(result.current[0]).not.toBe(eventA);
  });

  it('keeps a previously patched Event when a later quote belongs to another Event', () => {
    const { result } = renderHook(() =>
      useEventsWithLiveData(venueId, [eventA, eventB]),
    );
    const onQuote = listeners().get(
      `${PREDICT_LIVE_DATA_SERVICE_NAME}:quoteUpdated`,
    ) as (quote: PredictQuote) => void;
    const quoteFor = (
      market: PredictMarket,
      askPrice: string,
      updatedAt: string,
    ): PredictQuote => ({
      venueId,
      marketId: market.id,
      outcomes: [
        {
          id: market.outcomes[0].id,
          side: 'yes',
          askPrice: askPrice as PredictDecimal,
        },
        { id: market.outcomes[1].id, side: 'no' },
      ],
      updatedAt: updatedAt as PredictTimestamp,
    });

    act(() =>
      onQuote(quoteFor(eventA.markets[0], '0.61', '2026-09-08T13:00:00.000Z')),
    );
    const afterFirst = result.current[0];
    act(() =>
      onQuote(quoteFor(eventB.markets[0], '0.33', '2026-09-08T13:01:00.000Z')),
    );
    endThrottle();

    expect(result.current[0]).toBe(afterFirst);
    expect(result.current[1]).not.toBe(eventB);
  });

  it('keeps untouched Markets and live Game identity inside the same Event on a subsequent quote tick', () => {
    const { result } = renderHook(() =>
      useEventsWithLiveData(venueId, [eventA]),
    );
    const onGame = listeners().get(
      `${PREDICT_LIVE_DATA_SERVICE_NAME}:gameLiveUpdated`,
    ) as (live: PredictGameLive) => void;
    const onQuote = listeners().get(
      `${PREDICT_LIVE_DATA_SERVICE_NAME}:quoteUpdated`,
    ) as (quote: PredictQuote) => void;
    const [first, second] = eventA.markets;
    const quoteFor = (
      market: PredictMarket,
      askPrice: string,
      updatedAt: string,
    ): PredictQuote => ({
      venueId,
      marketId: market.id,
      outcomes: [
        {
          id: market.outcomes[0].id,
          side: 'yes',
          askPrice: askPrice as PredictDecimal,
        },
        { id: market.outcomes[1].id, side: 'no' },
      ],
      updatedAt: updatedAt as PredictTimestamp,
    });

    act(() => {
      onGame({
        venueId,
        eventId: eventA.id,
        type: 'football_game',
        status: 'in_progress',
        score: { away: '14', home: '7' },
        clock: '09:00',
        observedAt: '2026-09-08T13:00:00.000Z' as PredictTimestamp,
      });
      onQuote(quoteFor(first, '0.61', '2026-09-08T13:00:00.000Z'));
      onQuote(quoteFor(second, '0.41', '2026-09-08T13:00:00.000Z'));
    });
    const afterInitial = result.current[0];

    act(() => {
      onQuote(quoteFor(second, '0.44', '2026-09-08T13:00:05.000Z'));
    });
    endThrottle();

    const afterSecondQuote = result.current[0];
    expect(afterSecondQuote).not.toBe(afterInitial);
    expect(afterSecondQuote.markets[0]).toBe(afterInitial.markets[0]);
    expect(afterSecondQuote.markets[1]).not.toBe(afterInitial.markets[1]);
    expect(afterSecondQuote.markets[1].outcomes[0].askPrice).toBe('0.44');
    expect(afterSecondQuote.sports).toBe(afterInitial.sports);
    expect(afterSecondQuote.sports?.game).toBe(afterInitial.sports?.game);
  });

  it('keeps the patched Markets array identity on a live Game clock tick with no quote changes', () => {
    const { result } = renderHook(() =>
      useEventsWithLiveData(venueId, [eventA]),
    );
    const onGame = listeners().get(
      `${PREDICT_LIVE_DATA_SERVICE_NAME}:gameLiveUpdated`,
    ) as (live: PredictGameLive) => void;
    const onQuote = listeners().get(
      `${PREDICT_LIVE_DATA_SERVICE_NAME}:quoteUpdated`,
    ) as (quote: PredictQuote) => void;
    const [first] = eventA.markets;

    act(() => {
      onGame({
        venueId,
        eventId: eventA.id,
        type: 'football_game',
        status: 'in_progress',
        clock: '09:00',
        observedAt: '2026-09-08T13:00:00.000Z' as PredictTimestamp,
      });
      onQuote({
        venueId,
        marketId: first.id,
        outcomes: [
          {
            id: first.outcomes[0].id,
            side: 'yes',
            askPrice: '0.62' as PredictDecimal,
          },
          { id: first.outcomes[1].id, side: 'no' },
        ],
        updatedAt: '2026-09-08T13:00:00.000Z' as PredictTimestamp,
      });
    });
    const afterInitial = result.current[0];

    act(() => {
      onGame({
        venueId,
        eventId: eventA.id,
        type: 'football_game',
        clock: '08:59',
        observedAt: '2026-09-08T13:00:01.000Z' as PredictTimestamp,
      });
    });
    endThrottle();

    const afterClockTick = result.current[0];
    expect(afterClockTick.sports?.game?.clock).toBe('08:59');
    expect(afterClockTick.markets).toBe(afterInitial.markets);
    expect(afterClockTick.markets[0]).toBe(afterInitial.markets[0]);
  });

  it('reuses structurally-shared live Markets and Game across a REST refetch while re-merging replaced ones', () => {
    const { result, rerender } = renderHook(
      ({ events }: { events: readonly PredictEvent[] }) =>
        useEventsWithLiveData(venueId, events),
      { initialProps: { events: [eventA] } },
    );
    const onGame = listeners().get(
      `${PREDICT_LIVE_DATA_SERVICE_NAME}:gameLiveUpdated`,
    ) as (live: PredictGameLive) => void;
    const onQuote = listeners().get(
      `${PREDICT_LIVE_DATA_SERVICE_NAME}:quoteUpdated`,
    ) as (quote: PredictQuote) => void;
    const [first, second] = eventA.markets;

    act(() => {
      onGame({
        venueId,
        eventId: eventA.id,
        type: 'football_game',
        status: 'in_progress',
        clock: '09:00',
        observedAt: '2026-09-08T13:00:00.000Z' as PredictTimestamp,
      });
      onQuote({
        venueId,
        marketId: first.id,
        outcomes: [
          {
            id: first.outcomes[0].id,
            side: 'yes',
            askPrice: '0.62' as PredictDecimal,
          },
          { id: first.outcomes[1].id, side: 'no' },
        ],
        updatedAt: '2026-09-08T13:00:00.000Z' as PredictTimestamp,
      });
      onQuote({
        venueId,
        marketId: second.id,
        outcomes: [
          {
            id: second.outcomes[0].id,
            side: 'yes',
            askPrice: '0.42' as PredictDecimal,
          },
          { id: second.outcomes[1].id, side: 'no' },
        ],
        updatedAt: '2026-09-08T13:00:00.000Z' as PredictTimestamp,
      });
    });
    const afterInitial = result.current[0];

    const updatedSecondRest: PredictMarket = {
      ...second,
      question: 'Updated question from REST',
    };
    const refreshedEvent: PredictEvent = {
      ...eventA,
      markets: [first, updatedSecondRest],
    };
    rerender({ events: [refreshedEvent] });

    expect(result.current[0].sports).toBe(afterInitial.sports);
    expect(result.current[0].markets[0]).toBe(afterInitial.markets[0]);
    expect(result.current[0].markets[1]).not.toBe(afterInitial.markets[1]);
    expect(result.current[0].markets[1].question).toBe(
      'Updated question from REST',
    );
    expect(result.current[0].markets[1].outcomes[0].askPrice).toBe('0.42');
  });

  it('shows a newer REST Game when sports is replaced while a live Game update is held', () => {
    const { result, rerender } = renderHook(
      ({ events }: { events: readonly PredictEvent[] }) =>
        useEventsWithLiveData(venueId, events),
      { initialProps: { events: [eventA] } },
    );
    const onGame = listeners().get(
      `${PREDICT_LIVE_DATA_SERVICE_NAME}:gameLiveUpdated`,
    ) as (live: PredictGameLive) => void;

    act(() => {
      onGame({
        venueId,
        eventId: eventA.id,
        type: 'football_game',
        status: 'in_progress',
        score: { away: '14', home: '7' },
        clock: '09:00',
        observedAt: '2026-09-08T13:00:00.000Z' as PredictTimestamp,
      });
    });
    expect(result.current[0].sports?.game?.score).toEqual({
      away: '14',
      home: '7',
    });

    if (!eventA.sports?.game) {
      throw new Error('Expected sports.game on eventA fixture');
    }
    const refreshedSports = {
      ...eventA.sports,
      game: {
        ...eventA.sports.game,
        status: 'completed' as const,
        score: { away: '21', home: '14' },
        observedAt: '2026-09-08T13:05:00.000Z' as PredictTimestamp,
      },
    };
    rerender({ events: [{ ...eventA, sports: refreshedSports }] });

    expect(result.current[0].sports).toBe(refreshedSports);
    expect(result.current[0].sports?.game?.status).toBe('completed');
    expect(result.current[0].sports?.game?.score).toEqual({
      away: '21',
      home: '14',
    });
  });

  it('restores the REST Market when a quoted Market leaves card-visible present ids while event.markets keeps its identity', () => {
    const away = makeMoneylineMarket('card-away', 'away');
    const extraA = makeMarket('card-extra-a');
    const extraB = makeMarket('card-extra-b');
    const home = makeMoneylineMarket('card-home', 'home');
    const sharedMarkets = [away, extraA, extraB, home];
    const gameEvent: PredictEvent = {
      ...eventA,
      markets: sharedMarkets,
    };
    const { result, rerender } = renderHook(
      ({ events }: { events: readonly PredictEvent[] }) =>
        useEventsWithLiveData(venueId, events, { marketScope: 'card' }),
      { initialProps: { events: [gameEvent] } },
    );
    const onQuote = listeners().get(
      `${PREDICT_LIVE_DATA_SERVICE_NAME}:quoteUpdated`,
    ) as (quote: PredictQuote) => void;
    const quoteFor = (
      market: PredictMarket,
      askPrice: string,
    ): PredictQuote => ({
      venueId,
      marketId: market.id,
      outcomes: [
        {
          id: market.outcomes[0].id,
          side: 'yes',
          askPrice: askPrice as PredictDecimal,
        },
        { id: market.outcomes[1].id, side: 'no' },
      ],
      updatedAt: '2026-09-08T13:00:00.000Z' as PredictTimestamp,
    });

    act(() => {
      onQuote(quoteFor(away, '0.61'));
      onQuote(quoteFor(home, '0.39'));
    });
    const afterInitial = result.current[0];
    expect(afterInitial.markets[0].outcomes[0].askPrice).toBe('0.61');
    expect(afterInitial.markets[3].outcomes[0].askPrice).toBe('0.39');

    // Dropping sports switches card scope from winner Markets ([away, home])
    // to the first three Markets ([away, extraA, extraB]): home's quote is
    // pruned while away's stays held and event.markets keeps its identity.
    rerender({ events: [{ ...gameEvent, sports: undefined }] });

    expect(result.current[0].markets[0]).toBe(afterInitial.markets[0]);
    expect(result.current[0].markets[3]).toBe(home);
    expect(result.current[0].markets[3].outcomes[0].askPrice).toBe('0.50');
  });

  it('does not re-watch or resubscribe on live quote ticks when inputs are unchanged', () => {
    const scope: LiveMarketWatchScope = {
      type: 'visible',
      marketIds: marketIds(eventA),
    };
    const events = [eventA];
    const { result } = renderHook(() =>
      useEventsWithLiveData(venueId, events, { marketScope: scope }),
    );
    const onQuote = listeners().get(
      `${PREDICT_LIVE_DATA_SERVICE_NAME}:quoteUpdated`,
    ) as (quote: PredictQuote) => void;

    mockCall.mockClear();
    mockSubscribe.mockClear();
    mockUnsubscribe.mockClear();

    act(() => {
      onQuote({
        venueId,
        marketId: eventA.markets[0].id,
        outcomes: [
          {
            id: eventA.markets[0].outcomes[0].id,
            side: 'yes',
            askPrice: '0.67' as PredictDecimal,
          },
          { id: eventA.markets[0].outcomes[1].id, side: 'no' },
        ],
        updatedAt: '2026-09-08T13:00:00.000Z' as PredictTimestamp,
      });
    });

    expect(result.current[0].markets[0].outcomes[0].askPrice).toBe('0.67');
    expect(mockCall).not.toHaveBeenCalled();
    expect(mockSubscribe).not.toHaveBeenCalled();
    expect(mockUnsubscribe).not.toHaveBeenCalled();
  });

  describe('throttling', () => {
    const quoteFor = (
      market: PredictMarket,
      askPrice: string,
    ): PredictQuote => ({
      venueId,
      marketId: market.id,
      outcomes: [
        {
          id: market.outcomes[0].id,
          side: 'yes',
          askPrice: askPrice as PredictDecimal,
        },
        { id: market.outcomes[1].id, side: 'no' },
      ],
      updatedAt: '2026-09-08T13:00:00.000Z' as PredictTimestamp,
    });
    const askPrices = (events: readonly PredictEvent[]) =>
      events.flatMap((event) =>
        event.markets.map((market) => market.outcomes[0].askPrice),
      );

    it('applies the first frame at once and later frames inside the window in one render', async () => {
      let renders = 0;
      const { result } = renderHook(() => {
        renders += 1;
        return useEventsWithLiveData(venueId, [eventA, eventB]);
      });
      const onQuote = listeners().get(
        `${PREDICT_LIVE_DATA_SERVICE_NAME}:quoteUpdated`,
      ) as (quote: PredictQuote) => void;

      await act(async () => onQuote(quoteFor(eventA.markets[0], '0.61')));
      expect(askPrices(result.current)).toEqual([
        '0.61',
        '0.50',
        '0.50',
        '0.50',
      ]);

      const rendersBeforeBurst = renders;
      act(() => onQuote(quoteFor(eventA.markets[1], '0.62')));
      act(() => onQuote(quoteFor(eventB.markets[0], '0.63')));
      act(() => onQuote(quoteFor(eventB.markets[1], '0.64')));
      expect(renders).toBe(rendersBeforeBurst);
      expect(askPrices(result.current)).toEqual([
        '0.61',
        '0.50',
        '0.50',
        '0.50',
      ]);

      endThrottle();
      expect(renders).toBe(rendersBeforeBurst + 1);
      expect(askPrices(result.current)).toEqual([
        '0.61',
        '0.62',
        '0.63',
        '0.64',
      ]);
    });

    it('applies a held frame when the Event list changes before the window ends', async () => {
      const { result, rerender } = renderHook(
        ({ events }: { events: readonly PredictEvent[] }) =>
          useEventsWithLiveData(venueId, events),
        { initialProps: { events: [eventA] } },
      );
      const onQuote = listeners().get(
        `${PREDICT_LIVE_DATA_SERVICE_NAME}:quoteUpdated`,
      ) as (quote: PredictQuote) => void;

      await act(async () => onQuote(quoteFor(eventA.markets[0], '0.61')));
      act(() => onQuote(quoteFor(eventA.markets[1], '0.62')));
      rerender({ events: [eventA, eventB] });

      expect(askPrices(result.current).slice(0, 2)).toEqual(['0.61', '0.62']);
    });
  });
});
