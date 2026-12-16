import Logger from '../../../../../util/Logger';
import type { PredictLiveDataTopic } from '../../contracts/v1/liveData';
// Not the cards index: the Up/Down card imports the live-data hooks, which
// import this service, so the index would load back into this module.
import { getEventCardLiveMarketIds } from '../../events/cards/getEventCardLiveMarketIds';
import { isRetryablePredictError } from '../servicePolicy';
import type {
  PredictEntityId,
  PredictEvent,
  PredictGameStatus,
} from '../../types';

/**
 * How far ahead of a scheduled kickoff a visible Game also holds a `game`
 * subscription, so pre-game status changes (delays, early starts) arrive
 * without subscribing every scheduled Game in a Feed.
 */
export const PREDICT_LIVE_GAME_WINDOW_MS = 60 * 60 * 1000;

/**
 * Largest delay `setTimeout` can hold. Anything above it overflows the 32-bit
 * counter and fires immediately, so a kickoff further out than this is left to
 * the next watch instead.
 */
const MAX_TIMEOUT_MS = 0x7fffffff;

/**
 * Backoff for a resolution that failed with a retryable read error while the
 * Event is still watched. The first retry waits the base delay; each further
 * failure doubles it up to the max. Retries continue at the max rather than
 * stopping: surfaces only send id diffs, so giving up would leave a mounted
 * screen without live prices until its ids change.
 */
export const PREDICT_LIVE_RESOLVE_RETRY_BASE_MS = 1000;
export const PREDICT_LIVE_RESOLVE_RETRY_MAX_MS = 30_000;

/**
 * Gap between resolve retries scheduled in one burst. A Feed page resolves one
 * Event per card; spacing them keeps a rate limit from being retried as a
 * single stampede.
 */
export const PREDICT_LIVE_RESOLVE_RETRY_GAP_MS = 200;

type TimerId = ReturnType<typeof setTimeout>;

/**
 * Markets an Event Screen actually renders, named by id. The ids travel with
 * the scope, so an empty list means "no Markets", never "every Market". Ids
 * that are not Markets of the watched Event are ignored.
 */
export interface VisibleLiveMarketScope {
  type: 'visible';
  marketIds: readonly PredictEntityId[];
}

/**
 * Which of an Event's Markets a watcher needs live prices for. `all` is every
 * Market; `card` is only the Markets a Home/Feed card prices, so hidden props
 * and grouped lines stay off the wire until the Event opens; `visible` is the
 * explicit list of Markets the Event Screen shows in its current state.
 */
export type LiveMarketScope = 'all' | 'card' | VisibleLiveMarketScope;

type LiveMarketScopeKind = 'all' | 'card' | 'visible';

const LIVE_MARKET_SCOPE_KINDS: readonly LiveMarketScopeKind[] = [
  'all',
  'card',
  'visible',
];

const scopeKindOf = (scope: LiveMarketScope): LiveMarketScopeKind =>
  typeof scope === 'string' ? scope : scope.type;

const LIVE_GAME_STATUSES: ReadonlySet<PredictGameStatus> = new Set([
  'in_progress',
  'delayed',
  'suspended',
]);

/**
 * Whether a visible Event should also hold a `game` subscription: the Game is
 * live, or it is scheduled to start within {@link PREDICT_LIVE_GAME_WINDOW_MS}
 * (including a scheduled Game whose kickoff has already passed).
 */
export const shouldWatchGame = (event: PredictEvent, now: number): boolean => {
  const game = event.sports?.game;
  if (!game) {
    return false;
  }
  if (LIVE_GAME_STATUSES.has(game.status)) {
    return true;
  }
  if (game.status !== 'scheduled' || !event.startsAt) {
    return false;
  }
  const startsAt = Date.parse(event.startsAt);
  return (
    Number.isFinite(startsAt) && startsAt - now <= PREDICT_LIVE_GAME_WINDOW_MS
  );
};

/**
 * Milliseconds until a scheduled Game enters the game window, or `undefined`
 * when it never will (no Game, not scheduled, missing or unparsable
 * `startsAt`) or already has ({@link shouldWatchGame} is already true).
 *
 * Gating is decided once per resolution, so an Event that sits on screen while
 * kickoff approaches would otherwise never pick up its `game` subscription.
 * The caller arms a timer for this delay and re-gates when it fires.
 */
export const msUntilGameWindow = (
  event: PredictEvent,
  now: number,
): number | undefined => {
  const game = event.sports?.game;
  if (game?.status !== 'scheduled' || !event.startsAt) {
    return undefined;
  }
  const startsAt = Date.parse(event.startsAt);
  if (!Number.isFinite(startsAt)) {
    return undefined;
  }
  const delay = startsAt - PREDICT_LIVE_GAME_WINDOW_MS - now;
  return delay > 0 ? delay : undefined;
};

/**
 * Market ids one scope needs, in the order they should be subscribed. A
 * `visible` list is resolved against the Event's own Markets: ids the Event
 * does not have are dropped, duplicates collapse, and the result follows the
 * Event's `markets` order whatever order the list came in.
 */
export const getScopedMarketIds = (
  event: PredictEvent,
  scope: LiveMarketScope,
): PredictEntityId[] => {
  if (scope === 'card') {
    return getEventCardLiveMarketIds(event);
  }
  const eventMarketIds = [...new Set(event.markets.map(({ id }) => id))];
  if (scope === 'all') {
    return eventMarketIds;
  }
  const wanted = new Set(scope.marketIds);
  return eventMarketIds.filter((marketId) => wanted.has(marketId));
};

interface ResolvedEventSubscription {
  event: PredictEvent;
  /** Market ids currently held upstream for this Event, in subscribe order. */
  marketIds: readonly PredictEntityId[];
  watchGame: boolean;
  /**
   * False when resolved with `allowListSnapshot` for a `card`-only watch:
   * a Feed Game Event may omit sibling Markets that a later `all` or `visible`
   * watcher needs from the full detail read.
   */
  isFullEvent: boolean;
}

interface EventSubscriptionEntry {
  watchers: Record<LiveMarketScopeKind, number>;
  /**
   * Ref counts of the Market ids `visible` watchers asked for. Each `visible`
   * watch adds its ids and the matching unwatch removes them, so a surface
   * that re-scopes (watch the new list, then unwatch the old one) changes
   * only the ids that differ.
   */
  visibleMarketIds: Map<PredictEntityId, number>;
  /**
   * Visible ids a membership re-read looked for and did not find: they belong
   * to another Event. Remembered so a re-scope that keeps naming them does
   * not read the Event again; forgotten once no watcher names them.
   */
  absentMarketIds: Set<PredictEntityId>;
  /** A membership re-read of the resolved Event is in flight. */
  refreshing: boolean;
  /** A visible watch named a new unknown id while the re-read was in flight. */
  refreshAgain: boolean;
  resolving: boolean;
  resolved?: ResolvedEventSubscription;
  /**
   * Armed for a resolved Event whose scheduled Game is still outside the game
   * window; fires when it enters and upgrades the Event to a `game` watcher.
   */
  gameWindowTimer?: TimerId;
  /**
   * Armed after a retryable resolution failure while this Event still has
   * watchers. Fires the next `getEvent`; cleared when the Event is released
   * or a new resolution starts.
   */
  resolveRetryTimer?: TimerId;
  /** Consecutive retryable resolution failures; drives the backoff. */
  resolveFailures: number;
}

const totalWatchers = (entry: EventSubscriptionEntry): number =>
  LIVE_MARKET_SCOPE_KINDS.reduce((sum, kind) => sum + entry.watchers[kind], 0);

/** A `visible` scope's ids, each once, so watch and unwatch count alike. */
const visibleIdsOf = (scope: LiveMarketScope): readonly PredictEntityId[] =>
  typeof scope === 'string' ? [] : [...new Set(scope.marketIds)];

export interface ResolveEventOptions {
  /**
   * True when only `card` watchers hold the Event, so a fresh Feed or Search
   * snapshot is enough without issuing a per-Event detail read.
   */
  allowListSnapshot?: boolean;
}

export interface LiveEventSubscriptionsOptions {
  /** Cached REST Event read; the Event's `markets[].id` are what get subscribed. */
  resolveEvent: (
    eventId: PredictEntityId,
    options?: ResolveEventOptions,
  ) => Promise<PredictEvent>;
  subscribe: (
    topic: PredictLiveDataTopic,
    ids: readonly PredictEntityId[],
  ) => void;
  unsubscribe: (
    topic: PredictLiveDataTopic,
    ids: readonly PredictEntityId[],
  ) => void;
  /**
   * Called when a watch arrives for an Event whose subscriptions already
   * exist, so the new surface can be handed the current values: the Venue
   * only snapshots on first subscribe.
   */
  replay: (
    topic: PredictLiveDataTopic,
    ids: readonly PredictEntityId[],
  ) => void;
  now?: () => number;
}

/**
 * Ref-counted live-data subscriptions keyed by Event id and market scope.
 *
 * Every surface that has an Event on screen calls `watch`; the first watcher
 * resolves the Event through the cached REST read, subscribes the Markets its
 * scope needs (in the Event's own `markets` order) and, when
 * {@link shouldWatchGame} says so, the Event's `game` subject. Further
 * watchers only widen the Market set (a `card` Feed row under an Event Screen
 * holds its card Markets plus whatever the screen shows); releasing a watcher
 * narrows it back to what the remaining scopes need, and the last watcher
 * releases everything. List surfaces never see Market ids, so Home and Feed
 * showing the same Event share one upstream subscription per Market. The
 * Event Screen is the exception: it names the Markets it renders through a
 * `visible` scope, and changes that list by watching the new scope before
 * unwatching the old one, so only the difference reaches the transport.
 * A `visible` watcher that names a Market missing from the resolved snapshot
 * (added by a later REST refresh) makes the manager read the Event again and
 * adopt its Markets; ids the fresh Event does not list stay dropped.
 *
 * A watch released before its resolution settles subscribes nothing. A
 * retryable failure is retried with backoff while the Event stays watched,
 * because surfaces only send id diffs and a still-visible Event never calls
 * `watch` again. Any other failure waits for the next `watch`.
 *
 * Game gating is decided at resolution, with one exception: a scheduled Game
 * still outside {@link PREDICT_LIVE_GAME_WINDOW_MS} arms a timer for the
 * moment it enters the window, so an Event that stays on screen as kickoff
 * approaches upgrades itself to a `game` watcher.
 */
export class LiveEventSubscriptions {
  readonly #entries = new Map<PredictEntityId, EventSubscriptionEntry>();
  readonly #resolveEvent: LiveEventSubscriptionsOptions['resolveEvent'];
  readonly #subscribe: LiveEventSubscriptionsOptions['subscribe'];
  readonly #unsubscribe: LiveEventSubscriptionsOptions['unsubscribe'];
  readonly #replay: LiveEventSubscriptionsOptions['replay'];
  readonly #now: () => number;
  /** Earliest `now()` at which another failed Event may retry. */
  #retryNotBefore = 0;

  constructor({
    resolveEvent,
    subscribe,
    unsubscribe,
    replay,
    now = Date.now,
  }: LiveEventSubscriptionsOptions) {
    this.#resolveEvent = resolveEvent;
    this.#subscribe = subscribe;
    this.#unsubscribe = unsubscribe;
    this.#replay = replay;
    this.#now = now;
  }

  watch(
    eventIds: readonly PredictEntityId[],
    scope: LiveMarketScope = 'all',
  ): void {
    eventIds.forEach((eventId) => {
      let entry = this.#entries.get(eventId);
      if (!entry) {
        entry = {
          watchers: { all: 0, card: 0, visible: 0 },
          visibleMarketIds: new Map(),
          absentMarketIds: new Set(),
          refreshing: false,
          refreshAgain: false,
          resolving: false,
          resolveFailures: 0,
        };
        this.#entries.set(eventId, entry);
      }
      entry.watchers[scopeKindOf(scope)] += 1;
      visibleIdsOf(scope).forEach((marketId) => {
        entry.visibleMarketIds.set(
          marketId,
          (entry.visibleMarketIds.get(marketId) ?? 0) + 1,
        );
      });
      if (entry.resolved) {
        this.#join(eventId, entry, entry.resolved, scope);
        return;
      }
      if (!entry.resolving) {
        this.#resolve(eventId, entry);
      }
    });
  }

  unwatch(
    eventIds: readonly PredictEntityId[],
    scope: LiveMarketScope = 'all',
  ): void {
    eventIds.forEach((eventId) => {
      const entry = this.#entries.get(eventId);
      const kind = scopeKindOf(scope);
      if (!entry || entry.watchers[kind] === 0) {
        // Releasing what was never held is harmless here, but it means a
        // surface's watch/unwatch pairs have drifted apart; the subscription
        // it thinks it dropped belongs to someone else.
        Logger.log(
          'LiveEventSubscriptions: unwatch without a matching watch',
          eventId,
          kind,
        );
        return;
      }
      entry.watchers[kind] -= 1;
      visibleIdsOf(scope).forEach((marketId) => {
        const held = entry.visibleMarketIds.get(marketId);
        if (held === undefined) {
          return;
        }
        if (held > 1) {
          entry.visibleMarketIds.set(marketId, held - 1);
          return;
        }
        entry.visibleMarketIds.delete(marketId);
        entry.absentMarketIds.delete(marketId);
      });
      if (totalWatchers(entry) > 0) {
        if (entry.resolved) {
          this.#syncMarkets(entry, entry.resolved);
          if (
            entry.watchers.all === 0 &&
            this.#unknownVisibleIds(entry, entry.resolved).length === 0
          ) {
            this.#clearResolveRetry(entry);
          }
        }
        return;
      }
      this.#entries.delete(eventId);
      this.#clearGameWindowTimer(entry);
      this.#clearResolveRetry(entry);
      this.#release(eventId, entry.resolved);
    });
  }

  /** Event ids with at least one watcher, in first-watched order. */
  get watchedEventIds(): readonly PredictEntityId[] {
    return [...this.#entries.keys()];
  }

  clear(): void {
    const entries = [...this.#entries.entries()];
    this.#entries.clear();
    entries.forEach(([eventId, entry]) => {
      this.#clearGameWindowTimer(entry);
      this.#clearResolveRetry(entry);
      this.#release(eventId, entry.resolved);
    });
  }

  #resolve(eventId: PredictEntityId, entry: EventSubscriptionEntry): void {
    this.#clearResolveRetry(entry);
    entry.resolving = true;
    const allowListSnapshot =
      entry.watchers.all === 0 && entry.watchers.visible === 0;
    const request = allowListSnapshot
      ? this.#resolveEvent(eventId, { allowListSnapshot: true })
      : this.#resolveEvent(eventId);
    request.then(
      (event) => {
        entry.resolving = false;
        // Released, or replaced by a later watch cycle, while resolving.
        if (this.#entries.get(eventId) !== entry) {
          this.#clearGameWindowTimer(entry);
          return;
        }
        entry.resolveFailures = 0;
        const watchGame = shouldWatchGame(event, this.#now());
        const resolved: ResolvedEventSubscription = {
          event,
          marketIds: [],
          watchGame,
          isFullEvent: !allowListSnapshot,
        };
        entry.resolved = resolved;
        this.#syncMarkets(entry, resolved);
        if (watchGame) {
          this.#subscribe('game', [eventId]);
        } else {
          this.#armGameWindowTimer(eventId, entry, event);
        }
        this.#refreshMembership(eventId, entry, resolved);
      },
      (error: unknown) => {
        entry.resolving = false;
        Logger.log(
          'PredictLiveDataService: could not resolve Event for live data',
          eventId,
          error instanceof Error ? error.message : error,
        );
        // The hook will not send this id again while it stays visible, so a
        // retryable failure has to retry itself. Released, or replaced by a
        // later watch cycle, while resolving.
        if (this.#entries.get(eventId) !== entry) {
          return;
        }
        if (!isRetryablePredictError(error)) {
          return;
        }
        this.#scheduleResolveRetry(eventId, entry);
      },
    );
  }

  /**
   * Schedules another resolution for an Event that is still watched. Events
   * that fail in one burst take successive slots {@link PREDICT_LIVE_RESOLVE_RETRY_GAP_MS}
   * apart so their retries do not land on the same tick.
   */
  #scheduleResolveRetry(
    eventId: PredictEntityId,
    entry: EventSubscriptionEntry,
  ): void {
    this.#clearResolveRetry(entry);
    entry.resolveFailures += 1;
    const backoff = Math.min(
      PREDICT_LIVE_RESOLVE_RETRY_MAX_MS,
      PREDICT_LIVE_RESOLVE_RETRY_BASE_MS * 2 ** (entry.resolveFailures - 1),
    );
    const now = this.#now();
    const at = Math.max(now + backoff, this.#retryNotBefore);
    this.#retryNotBefore = at + PREDICT_LIVE_RESOLVE_RETRY_GAP_MS;
    entry.resolveRetryTimer = setTimeout(() => {
      entry.resolveRetryTimer = undefined;
      if (
        this.#entries.get(eventId) !== entry ||
        entry.resolving ||
        totalWatchers(entry) === 0
      ) {
        return;
      }
      if (!entry.resolved) {
        this.#resolve(eventId, entry);
        return;
      }
      if (!entry.refreshing) {
        this.#refreshMembership(eventId, entry, entry.resolved);
      }
    }, at - now);
  }

  #clearResolveRetry(entry: EventSubscriptionEntry): void {
    if (entry.resolveRetryTimer !== undefined) {
      clearTimeout(entry.resolveRetryTimer);
      entry.resolveRetryTimer = undefined;
    }
  }

  /**
   * Arms the game-window timer for a resolved Event whose scheduled Game has
   * not entered the window yet, so an Event that stays on screen across
   * kickoff-minus-{@link PREDICT_LIVE_GAME_WINDOW_MS} starts receiving Game
   * frames without waiting to be re-watched.
   */
  #armGameWindowTimer(
    eventId: PredictEntityId,
    entry: EventSubscriptionEntry,
    event: PredictEvent,
  ): void {
    this.#clearGameWindowTimer(entry);
    const delay = msUntilGameWindow(event, this.#now());
    if (delay === undefined || delay > MAX_TIMEOUT_MS) {
      return;
    }
    entry.gameWindowTimer = setTimeout(
      () => this.#enterGameWindow(eventId, entry),
      delay,
    );
  }

  /** The scheduled Game entered the window while its Event stayed watched. */
  #enterGameWindow(
    eventId: PredictEntityId,
    entry: EventSubscriptionEntry,
  ): void {
    entry.gameWindowTimer = undefined;
    if (
      this.#entries.get(eventId) !== entry ||
      !entry.resolved ||
      entry.resolved.watchGame
    ) {
      return;
    }
    entry.resolved.watchGame = true;
    this.#subscribe('game', [eventId]);
  }

  #clearGameWindowTimer(entry: EventSubscriptionEntry): void {
    if (entry.gameWindowTimer !== undefined) {
      clearTimeout(entry.gameWindowTimer);
      entry.gameWindowTimer = undefined;
    }
  }

  /**
   * Market ids the Event's current watchers need. `all` covers everything;
   * otherwise the union of what `card` and `visible` watchers ask for, in the
   * Event's `markets` order so cap degradation keeps display order.
   */
  #desiredMarketIds(
    entry: EventSubscriptionEntry,
    event: PredictEvent,
  ): PredictEntityId[] {
    if (entry.watchers.all > 0) {
      return getScopedMarketIds(event, 'all');
    }
    const cardIds =
      entry.watchers.card > 0 ? getScopedMarketIds(event, 'card') : [];
    if (entry.watchers.visible === 0) {
      return cardIds;
    }
    return getScopedMarketIds(event, {
      type: 'visible',
      marketIds: [...cardIds, ...entry.visibleMarketIds.keys()],
    });
  }

  /**
   * Brings the upstream Market set in line with what the Event's watchers
   * need: subscribes ids that are now wanted and releases ids no scope still
   * asks for. Returns the ids that were already held before the sync.
   */
  #syncMarkets(
    entry: EventSubscriptionEntry,
    resolved: ResolvedEventSubscription,
  ): ReadonlySet<PredictEntityId> {
    const held = new Set(resolved.marketIds);
    const desired = this.#desiredMarketIds(entry, resolved.event);
    const desiredSet = new Set(desired);
    const added = desired.filter((id) => !held.has(id));
    const removed = resolved.marketIds.filter((id) => !desiredSet.has(id));

    resolved.marketIds = desired;
    if (added.length > 0) {
      this.#subscribe('market', added);
    }
    if (removed.length > 0) {
      this.#unsubscribe('market', removed);
    }
    return held;
  }

  /**
   * A watcher joined an already-resolved Event: widen the Market set if its
   * scope needs more, and replay the values it needs that were already held.
   */
  #join(
    eventId: PredictEntityId,
    entry: EventSubscriptionEntry,
    resolved: ResolvedEventSubscription,
    scope: LiveMarketScope,
  ): void {
    const held = this.#syncMarkets(entry, resolved);
    this.#refreshMembership(eventId, entry, resolved);
    const replayIds = getScopedMarketIds(resolved.event, scope).filter((id) =>
      held.has(id),
    );
    if (replayIds.length > 0) {
      this.#replay('market', replayIds);
    }
    if (resolved.watchGame) {
      this.#replay('game', [eventId]);
    }
  }

  /**
   * Visible ids the resolved snapshot does not list and no re-read has ruled
   * out yet.
   */
  #unknownVisibleIds(
    entry: EventSubscriptionEntry,
    resolved: ResolvedEventSubscription,
  ): PredictEntityId[] {
    const known = new Set(resolved.event.markets.map(({ id }) => id));
    return [...entry.visibleMarketIds.keys()].filter(
      (marketId) =>
        !known.has(marketId) && !entry.absentMarketIds.has(marketId),
    );
  }

  /**
   * The resolved snapshot is the Event as the first watcher read it, and later
   * watchers join without reading it again. When a `visible` watcher names a
   * Market the snapshot does not list (one a REST refresh added since), read
   * the Event again through the same cached read the screen renders from,
   * adopt its Markets and sync. Ids the fresh Event still does not list belong
   * to another Event: they stay dropped and do not trigger another read.
   */
  #refreshMembership(
    eventId: PredictEntityId,
    entry: EventSubscriptionEntry,
    resolved: ResolvedEventSubscription,
  ): void {
    const needsFullForAll = !resolved.isFullEvent && entry.watchers.all > 0;
    const unknownIds = this.#unknownVisibleIds(entry, resolved);
    if (!needsFullForAll && unknownIds.length === 0) {
      return;
    }
    if (entry.refreshing) {
      entry.refreshAgain = true;
      return;
    }
    this.#clearResolveRetry(entry);
    entry.refreshing = true;
    entry.refreshAgain = false;
    // Whether the read still applies: the Event was not released or
    // re-resolved while it was in flight.
    const settle = (): boolean => {
      entry.refreshing = false;
      return (
        this.#entries.get(eventId) === entry && entry.resolved === resolved
      );
    };
    this.#resolveEvent(eventId).then(
      (event) => {
        if (!settle()) {
          return;
        }
        resolved.event = event;
        resolved.isFullEvent = true;
        entry.resolveFailures = 0;
        const known = new Set(event.markets.map(({ id }) => id));
        unknownIds.forEach((marketId) => {
          if (!known.has(marketId) && entry.visibleMarketIds.has(marketId)) {
            entry.absentMarketIds.add(marketId);
          }
        });
        this.#syncMarkets(entry, resolved);
        if (!resolved.watchGame) {
          if (shouldWatchGame(event, this.#now())) {
            this.#clearGameWindowTimer(entry);
            resolved.watchGame = true;
            this.#subscribe('game', [eventId]);
          } else {
            this.#armGameWindowTimer(eventId, entry, event);
          }
        }
        if (entry.refreshAgain) {
          this.#refreshMembership(eventId, entry, resolved);
        }
      },
      (error: unknown) => {
        // The ids stay unknown, so the next visible watch reads again.
        entry.refreshAgain = false;
        if (!settle()) {
          return;
        }
        Logger.log(
          'PredictLiveDataService: could not refresh Event Markets for live data',
          eventId,
          error instanceof Error ? error.message : error,
        );
        if (
          !resolved.isFullEvent &&
          (entry.watchers.all > 0 ||
            this.#unknownVisibleIds(entry, resolved).length > 0) &&
          isRetryablePredictError(error)
        ) {
          this.#scheduleResolveRetry(eventId, entry);
        }
      },
    );
  }

  #release(
    eventId: PredictEntityId,
    resolved: ResolvedEventSubscription | undefined,
  ): void {
    if (!resolved) {
      return;
    }
    if (resolved.marketIds.length > 0) {
      this.#unsubscribe('market', resolved.marketIds);
    }
    if (resolved.watchGame) {
      this.#unsubscribe('game', [eventId]);
    }
  }
}
