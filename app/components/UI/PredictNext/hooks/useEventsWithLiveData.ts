import { useEffect, useMemo, useRef, useState } from 'react';
import Engine from '../../../../core/Engine';
import type { PredictGameLive, PredictQuote } from '../contracts/v1/liveData';
// Not the cards index: see LiveEventSubscriptions.
import { getEventCardLiveMarketIds } from '../events/cards/getEventCardLiveMarketIds';
import {
  PREDICT_LIVE_DATA_SERVICE_NAME,
  type PredictLiveMarketScope,
} from '../services/PredictLiveDataService';
import type {
  PredictEntityId,
  PredictEvent,
  PredictMarket,
  PredictVenueId,
} from '../types';
import {
  isOlderLiveFrame,
  mergeGameLiveFrames,
  mergeGameLiveUpdate,
  mergeMarketQuote,
} from '../utils/mergeLiveData';

const NO_IDS: readonly PredictEntityId[] = [];

const idsKey = (ids: readonly PredictEntityId[]) => JSON.stringify(ids);

const uniqueIds = (ids: readonly PredictEntityId[]): PredictEntityId[] => [
  ...new Set(ids),
];

/** Which Markets a screen should hold live prices for. */
export type LiveMarketWatchScope = PredictLiveMarketScope;

/**
 * Code-unit order, so the key never depends on the device locale.
 */
const compareIds = (a: PredictEntityId, b: PredictEntityId): number => {
  if (a === b) return 0;
  return a < b ? -1 : 1;
};

/**
 * A scope as a string that is equal for equal scopes: `all`, `card`, or the
 * sorted, de-duplicated `visible` ids as JSON. The service orders a `visible`
 * list by the Event's own Markets, so order here carries no meaning and a
 * reorder must not re-issue the watch.
 */
const scopeKeyOf = (scope: LiveMarketWatchScope): string =>
  typeof scope === 'string'
    ? scope
    : JSON.stringify([...new Set(scope.marketIds)].sort(compareIds));

const scopeFromKey = (key: string): LiveMarketWatchScope =>
  key === 'all' || key === 'card'
    ? key
    : { type: 'visible', marketIds: JSON.parse(key) as PredictEntityId[] };

/**
 * Market ids present in the given Events that can receive live price patches.
 * `card` narrows each Event to the Markets a list card prices. `visible` keeps
 * every Market: frames only arrive for the subscribed ones, and a Market that
 * leaves the screen keeps its last live price instead of falling back to the
 * REST read.
 */
export const getPresentMarketIds = (
  events: readonly PredictEvent[],
  marketScope: LiveMarketWatchScope = 'all',
): PredictEntityId[] =>
  events.flatMap((event) =>
    marketScope === 'card'
      ? getEventCardLiveMarketIds(event)
      : event.markets.map((market) => market.id),
  );

type Listener<TLive> = (live: TLive) => void;

/**
 * One live-data topic as the hook sees it. The messenger calls are closed over
 * here, with literal event names, so each topic type-checks against the
 * service's own event declarations.
 */
interface LiveTopic<TLive extends { venueId: PredictVenueId }> {
  subscribe: (listener: Listener<TLive>) => void;
  unsubscribe: (listener: Listener<TLive>) => void;
  keyOf: (live: TLive) => PredictEntityId;
  merge: (previous: TLive | undefined, incoming: TLive) => TLive | undefined;
}

const GAME_TOPIC: LiveTopic<PredictGameLive> = {
  subscribe: (listener) =>
    Engine.controllerMessenger.subscribe(
      `${PREDICT_LIVE_DATA_SERVICE_NAME}:gameLiveUpdated`,
      listener,
    ),
  unsubscribe: (listener) =>
    Engine.controllerMessenger.unsubscribe(
      `${PREDICT_LIVE_DATA_SERVICE_NAME}:gameLiveUpdated`,
      listener,
    ),
  keyOf: (live) => live.eventId,
  merge: mergeGameLiveFrames,
};

const MARKET_TOPIC: LiveTopic<PredictQuote> = {
  subscribe: (listener) =>
    Engine.controllerMessenger.subscribe(
      `${PREDICT_LIVE_DATA_SERVICE_NAME}:quoteUpdated`,
      listener,
    ),
  unsubscribe: (listener) =>
    Engine.controllerMessenger.unsubscribe(
      `${PREDICT_LIVE_DATA_SERVICE_NAME}:quoteUpdated`,
      listener,
    ),
  keyOf: (live) => live.marketId,
  merge: (previous, incoming) => {
    if (
      previous &&
      isOlderLiveFrame(
        { observedAt: incoming.updatedAt },
        { observedAt: previous.updatedAt },
      )
    ) {
      return undefined;
    }
    return incoming;
  },
};

const watchEvents = (
  venueId: PredictVenueId,
  eventIds: readonly PredictEntityId[],
  marketScope: LiveMarketWatchScope,
) =>
  Engine.controllerMessenger.call(
    `${PREDICT_LIVE_DATA_SERVICE_NAME}:watchEvents`,
    venueId,
    eventIds,
    { marketScope },
  );

const unwatchEvents = (
  venueId: PredictVenueId,
  eventIds: readonly PredictEntityId[],
  marketScope: LiveMarketWatchScope,
) =>
  Engine.controllerMessenger.call(
    `${PREDICT_LIVE_DATA_SERVICE_NAME}:unwatchEvents`,
    venueId,
    eventIds,
    { marketScope },
  );

/**
 * Holds live-data watches for exactly the given Event ids: newly listed ids
 * are watched, ids that drop off the list are released, and unmounting
 * releases whatever is still held. Only the diff travels to the service, so a
 * card that stays on screen across re-renders never resubscribes. A retryable
 * resolution failure is retried by the service while these ids stay listed;
 * this effect does not call `watch` again for them. A change of `marketScope`
 * (including a new `visible` id list) re-issues every watch under the new
 * scope before releasing the old one, since the service ref-counts per scope:
 * the Event never drops to zero watchers, and the service subscribes and
 * releases only the Markets that differ.
 */
const useLiveEventWatches = (
  venueId: PredictVenueId,
  eventIds: readonly PredictEntityId[],
  marketScope: LiveMarketWatchScope,
): void => {
  const watchKey = useMemo(() => idsKey(eventIds), [eventIds]);
  const scopeKey = useMemo(() => scopeKeyOf(marketScope), [marketScope]);
  const watchedRef = useRef<{
    ids: PredictEntityId[];
    scopeKey: string;
  }>({ ids: [], scopeKey });

  useEffect(() => {
    const ids = JSON.parse(watchKey) as PredictEntityId[];
    const previous = watchedRef.current;
    const scopeChanged = previous.scopeKey !== scopeKey;
    const previousSet = new Set(scopeChanged ? [] : previous.ids);
    const nextSet = new Set(scopeChanged ? [] : ids);
    const added = ids.filter((id) => !previousSet.has(id));
    const removed = previous.ids.filter((id) => !nextSet.has(id));

    if (added.length > 0) {
      watchEvents(venueId, added, scopeFromKey(scopeKey));
    }
    if (removed.length > 0) {
      unwatchEvents(venueId, removed, scopeFromKey(previous.scopeKey));
    }
    watchedRef.current = { ids, scopeKey };
  }, [watchKey, venueId, scopeKey]);

  // Keyed on venueId only. When the venue changes React runs this cleanup
  // (releasing the old venue's ids and emptying the ref) before re-running the
  // diff effect above, which then sees an empty previous set and re-watches
  // every id under the new venue. Do not add deps here: a cleanup on every
  // ids change would release and reacquire the whole set on each scroll tick.
  useEffect(
    () => () => {
      const { ids, scopeKey: heldScopeKey } = watchedRef.current;
      watchedRef.current = { ids: [], scopeKey: heldScopeKey };
      if (ids.length > 0) {
        unwatchEvents(venueId, ids, scopeFromKey(heldScopeKey));
      }
    },
    [venueId],
  );
};

/**
 * Minimum gap between two live-data state updates on one surface. Frames that
 * arrive inside the gap are applied together when it ends.
 */
export const LIVE_UPDATE_THROTTLE_MS = 250;

/**
 * Collects one topic's accumulated value per id for everything rendered
 * (`presentIds`), so a frame for a row that scrolled out of the viewport still
 * lands when it scrolls back. Game frames fold as patches; quotes replace as
 * snapshots.
 *
 * Each frame arrives as its own socket message, so applying them one by one
 * re-renders the whole list per frame. After a quiet period, every frame in the
 * current JS turn applies at once, so a replay from `watchEvents` (one frame
 * per cached id, published synchronously) shows without delay. The cooldown
 * starts when that turn ends; later frames are held and applied in one update
 * at most every `LIVE_UPDATE_THROTTLE_MS`.
 */
const useLiveTopicUpdates = <TLive extends { venueId: PredictVenueId }>(
  topic: LiveTopic<TLive>,
  venueId: PredictVenueId,
  presentIds: readonly PredictEntityId[],
): ReadonlyMap<PredictEntityId, TLive> => {
  const [updates, setUpdates] = useState(
    () => new Map<PredictEntityId, TLive>(),
  );
  const presentKey = useMemo(() => idsKey(presentIds), [presentIds]);

  useEffect(() => {
    const present = new Set(JSON.parse(presentKey) as PredictEntityId[]);
    let pending: TLive[] = [];
    let cooldown: ReturnType<typeof setTimeout> | undefined;
    let turnOpen = false;
    let disposed = false;

    const flush = () => {
      if (pending.length === 0) {
        return;
      }
      const frames = pending;
      pending = [];
      setUpdates((current) => {
        let next: Map<PredictEntityId, TLive> | undefined;
        frames.forEach((live) => {
          const key = topic.keyOf(live);
          const previous = (next ?? current).get(key);
          if (previous === live) {
            return;
          }
          const merged = topic.merge(previous, live);
          if (!merged || merged === previous) {
            return;
          }
          next ??= new Map(current);
          next.set(key, merged);
        });
        return next ?? current;
      });
    };

    const endCooldown = () => {
      if (pending.length === 0) {
        cooldown = undefined;
        return;
      }
      flush();
      cooldown = setTimeout(endCooldown, LIVE_UPDATE_THROTTLE_MS);
    };

    const onUpdate = (live: TLive) => {
      if (live.venueId !== venueId || !present.has(topic.keyOf(live))) {
        return;
      }
      pending.push(live);
      if (cooldown !== undefined) {
        return;
      }
      flush();
      if (!turnOpen) {
        turnOpen = true;
        queueMicrotask(() => {
          turnOpen = false;
          if (!disposed) {
            cooldown = setTimeout(endCooldown, LIVE_UPDATE_THROTTLE_MS);
          }
        });
      }
    };

    topic.subscribe(onUpdate);
    return () => {
      disposed = true;
      topic.unsubscribe(onUpdate);
      clearTimeout(cooldown);
      // The Venue does not resend a held frame, so apply it rather than drop it.
      flush();
    };
  }, [presentKey, venueId, topic]);

  useEffect(() => {
    const present = new Set(JSON.parse(presentKey) as PredictEntityId[]);
    setUpdates((current) => {
      let changed = false;
      const next = new Map(current);
      current.forEach((_live, id) => {
        if (!present.has(id)) {
          next.delete(id);
          changed = true;
        }
      });
      return changed ? next : current;
    });
  }, [presentKey]);

  return updates;
};

interface PreviousEventLive {
  rest: PredictEvent;
  live: PredictEvent;
  gameUpdates: ReadonlyMap<PredictEntityId, PredictGameLive>;
  quoteUpdates: ReadonlyMap<PredictEntityId, PredictQuote>;
}

const resolveMarket = (
  market: PredictMarket,
  nextQuote: PredictQuote | undefined,
  previousLiveMarket: PredictMarket | undefined,
  previousQuote: PredictQuote | undefined,
): PredictMarket => {
  if (previousLiveMarket && previousQuote === nextQuote) {
    return previousLiveMarket;
  }
  return nextQuote ? mergeMarketQuote(market, nextQuote) : market;
};

const patchMarkets = (
  markets: readonly PredictMarket[],
  quotes: ReadonlyMap<PredictEntityId, PredictQuote>,
  previous: PreviousEventLive | undefined,
): readonly PredictMarket[] => {
  if (quotes.size === 0) {
    return markets;
  }

  if (
    previous?.rest.markets === markets &&
    previous.live.markets.length === markets.length
  ) {
    let patched: PredictMarket[] | undefined;
    let differsFromRest = false;
    for (let index = 0; index < markets.length; index += 1) {
      const market = markets[index];
      const previousLiveMarket = previous.live.markets[index];
      const next = resolveMarket(
        market,
        quotes.get(market.id),
        previousLiveMarket,
        previous.quoteUpdates.get(market.id),
      );
      if (next !== market) {
        differsFromRest = true;
      }
      if (patched) {
        patched.push(next);
      } else if (next !== previousLiveMarket) {
        patched = previous.live.markets.slice(0, index);
        patched.push(next);
      }
    }
    if (!patched) {
      return previous.live.markets;
    }
    return differsFromRest ? patched : markets;
  }

  let previousLiveByRest: Map<PredictMarket, PredictMarket> | undefined;
  if (
    previous &&
    previous.live.markets.length === previous.rest.markets.length
  ) {
    previousLiveByRest = new Map<PredictMarket, PredictMarket>();
    for (let index = 0; index < previous.rest.markets.length; index += 1) {
      previousLiveByRest.set(
        previous.rest.markets[index],
        previous.live.markets[index],
      );
    }
  }

  let changed = false;
  let matchesPreviousLive =
    previous !== undefined && previous.live.markets.length === markets.length;
  const patched = markets.map((market, index) => {
    const next = resolveMarket(
      market,
      quotes.get(market.id),
      previousLiveByRest?.get(market),
      previous?.quoteUpdates.get(market.id),
    );
    if (next !== market) {
      changed = true;
    }
    if (matchesPreviousLive && next !== previous?.live.markets[index]) {
      matchesPreviousLive = false;
    }
    return next;
  });
  if (!changed) {
    return markets;
  }
  return matchesPreviousLive && previous ? previous.live.markets : patched;
};

export interface UseEventsWithLiveDataOptions {
  /**
   * The Events currently on screen. Defaults to every Event in `events`.
   * Ids not present in `events` are ignored.
   */
  visibleEventIds?: readonly PredictEntityId[];
  /**
   * Whether the surface is showing at all (navigation focus). While `false`
   * nothing is watched; the collected values stay so the surface re-renders
   * from them the moment it comes back.
   */
  isVisible?: boolean;
  /**
   * Which Markets of each visible Event to hold live prices for. Defaults to
   * `all`. Home and Feed use `card` so hidden lines stay off the wire; the
   * Event Screen passes `{ type: 'visible', marketIds }` with the Markets it
   * renders. Changing the `visible` ids re-scopes without resubscribing the
   * Markets both lists share.
   */
  marketScope?: LiveMarketWatchScope;
}

const patchEventSports = (
  event: PredictEvent,
  gameUpdates: ReadonlyMap<PredictEntityId, PredictGameLive>,
  previous: PreviousEventLive | undefined,
): PredictEvent['sports'] => {
  const gameUpdate = gameUpdates.get(event.id);
  if (
    previous &&
    previous.rest.sports === event.sports &&
    previous.gameUpdates.get(event.id) === gameUpdate
  ) {
    return previous.live.sports;
  }

  const sports = event.sports;
  const currentGame = sports?.game;
  const game =
    sports && currentGame && gameUpdate
      ? mergeGameLiveUpdate(currentGame, gameUpdate)
      : undefined;
  return game && sports ? { ...sports, game } : sports;
};

const applyLiveData = (
  event: PredictEvent,
  gameUpdates: ReadonlyMap<PredictEntityId, PredictGameLive>,
  quoteUpdates: ReadonlyMap<PredictEntityId, PredictQuote>,
  previous: PreviousEventLive | undefined,
): PredictEvent => {
  const sports = patchEventSports(event, gameUpdates, previous);
  const markets = patchMarkets(event.markets, quoteUpdates, previous);

  if (
    previous?.rest === event &&
    sports === previous.live.sports &&
    markets === previous.live.markets
  ) {
    return previous.live;
  }

  if (sports === event.sports && markets === event.markets) {
    return event;
  }

  return {
    ...event,
    ...(sports !== event.sports ? { sports } : {}),
    markets,
  };
};

/**
 * Watches live Game and market-price updates for the visible Events and
 * returns the same Events with Game fields and outcome prices patched.
 *
 * Subscriptions follow the user's eyes: an Event is watched while it is in
 * `visibleEventIds` and the surface `isVisible`, and released as soon as it
 * scrolls out, the surface hides, or the component unmounts. The live-data
 * service resolves which Markets (and, for live Games, which `game` subject)
 * each Event needs and shares one upstream subscription across surfaces.
 * `marketScope: 'card'` asks it for only the Markets a list card prices.
 */
export const useEventsWithLiveData = (
  venueId: PredictVenueId,
  events: readonly PredictEvent[],
  {
    visibleEventIds,
    isVisible = true,
    marketScope = 'all',
  }: UseEventsWithLiveDataOptions = {},
): readonly PredictEvent[] => {
  const presentEventIds = useMemo(() => events.map(({ id }) => id), [events]);
  const listsCardMarkets = marketScope === 'card';
  const presentMarketIds = useMemo(
    () => getPresentMarketIds(events, listsCardMarkets ? 'card' : 'all'),
    [events, listsCardMarkets],
  );
  const eventIdsToWatch = useMemo(() => {
    if (!isVisible) {
      return NO_IDS;
    }
    if (!visibleEventIds) {
      return presentEventIds;
    }
    const present = new Set(presentEventIds);
    return uniqueIds(visibleEventIds.filter((id) => present.has(id)));
  }, [isVisible, visibleEventIds, presentEventIds]);

  // Subscribe before watching. React runs these effects in call order, and
  // `watchEvents` replays the last known Game and quotes synchronously when
  // another surface already holds the Event. Listeners registered afterwards
  // miss that snapshot, and the Venue sends no other until the next frame.
  const gameUpdates = useLiveTopicUpdates(GAME_TOPIC, venueId, presentEventIds);
  const quoteUpdates = useLiveTopicUpdates(
    MARKET_TOPIC,
    venueId,
    presentMarketIds,
  );
  useLiveEventWatches(venueId, eventIdsToWatch, marketScope);
  const previousLiveRef = useRef<{
    events: readonly PredictEvent[];
    gameUpdates: ReadonlyMap<PredictEntityId, PredictGameLive>;
    quoteUpdates: ReadonlyMap<PredictEntityId, PredictQuote>;
    result: readonly PredictEvent[];
  }>({
    events,
    gameUpdates: new Map<PredictEntityId, PredictGameLive>(),
    quoteUpdates: new Map<PredictEntityId, PredictQuote>(),
    result: events,
  });

  return useMemo(() => {
    const previous = previousLiveRef.current;
    const sameEventsArray =
      events === previous.events && previous.result.length === events.length;
    const previousRestById = sameEventsArray
      ? undefined
      : new Map(previous.events.map((event) => [event.id, event]));
    const previousResultById = sameEventsArray
      ? undefined
      : new Map(previous.result.map((event) => [event.id, event]));

    let changed = false;
    const next = events.map((event, index) => {
      const previousRest = sameEventsArray
        ? previous.events[index]
        : previousRestById?.get(event.id);
      const previousLive = sameEventsArray
        ? previous.result[index]
        : previousResultById?.get(event.id);
      const patched = applyLiveData(
        event,
        gameUpdates,
        quoteUpdates,
        previousRest && previousLive
          ? {
              rest: previousRest,
              live: previousLive,
              gameUpdates: previous.gameUpdates,
              quoteUpdates: previous.quoteUpdates,
            }
          : undefined,
      );
      if (patched !== previousLive) {
        changed = true;
      }
      return patched;
    });

    const result =
      !changed &&
      next.length === previous.result.length &&
      next.every((event, index) => event === previous.result[index])
        ? previous.result
        : next;

    previousLiveRef.current = {
      events,
      gameUpdates,
      quoteUpdates,
      result,
    };
    return result;
  }, [events, gameUpdates, quoteUpdates]);
};
