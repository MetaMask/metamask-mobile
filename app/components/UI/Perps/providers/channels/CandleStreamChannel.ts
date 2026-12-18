import Engine from '../../../../../core/Engine';
import {
  CandlePeriod,
  TimeDuration,
  calculateCandleCount,
  PERPS_CONSTANTS,
  PERFORMANCE_CONFIG,
  isAbortError,
  type CandleData,
  type PerpsProviderType,
} from '@metamask/perps-controller';
import { buildVenueSymbolKey, parseVenueSymbolKey } from '../venueKeys';
import DevLogger from '../../../../../core/SDKConnect/utils/DevLogger';
import Logger from '../../../../../util/Logger';
import { ensureError } from '../../../../../util/errorUtils';

// Generic subscription parameters
type CandleDeliverySource =
  | 'cache'
  | 'fresh'
  | 'historical'
  | 'prewarm'
  | 'cleared';

interface StreamSubscription<T> {
  id: string;
  cacheKey: string; // Associated cacheKey (symbol-interval) for filtering
  callback: (data: T) => void;
  onDelivery?: (source: CandleDeliverySource) => void;
  throttleMs?: number;
  timer?: NodeJS.Timeout;
  pendingUpdate?: T;
  pendingSource?: CandleDeliverySource;
  hasReceivedFirstUpdate?: boolean;
  onError?: (error: Error) => void;
}

// Base class for stream channel (simplified version)
abstract class StreamChannel<T> {
  protected cache = new Map<string, T>();
  protected subscribers = new Map<string, StreamSubscription<T>>();
  protected wsSubscriptions = new Map<string, () => void>();
  protected isPaused = false;
  readonly #onDataPersist?: () => void;

  constructor(onDataPersist?: () => void) {
    this.#onDataPersist = onDataPersist;
  }

  protected triggerPersist(): void {
    this.#onDataPersist?.();
  }

  protected notifySubscribers(
    cacheKey: string,
    updates: T,
    source: CandleDeliverySource = 'fresh',
  ) {
    if (this.isPaused) {
      return;
    }

    // Filter subscribers to only those matching this cacheKey
    const matchingSubscribers = Array.from(this.subscribers.values()).filter(
      (sub) => sub.cacheKey === cacheKey,
    );

    matchingSubscribers.forEach((subscriber) => {
      // Check if this is the first update for this subscriber
      if (!subscriber.hasReceivedFirstUpdate) {
        subscriber.callback(updates);
        subscriber.onDelivery?.(source);
        subscriber.hasReceivedFirstUpdate = true;
        return;
      }

      // If no throttling, notify immediately
      if (!subscriber.throttleMs) {
        subscriber.callback(updates);
        subscriber.onDelivery?.(source);
        return;
      }

      // Store pending update
      subscriber.pendingUpdate = updates;
      subscriber.pendingSource = source;

      // Throttle pattern
      if (!subscriber.timer) {
        subscriber.timer = setTimeout(() => {
          if (subscriber.pendingUpdate) {
            const pendingSource = subscriber.pendingSource ?? 'fresh';
            subscriber.callback(subscriber.pendingUpdate);
            subscriber.onDelivery?.(pendingSource);
            subscriber.pendingUpdate = undefined;
            subscriber.pendingSource = undefined;
          }
          subscriber.timer = undefined;
        }, subscriber.throttleMs);
      }
    });
  }

  public pause(): void {
    this.isPaused = true;
  }

  public resume(): void {
    this.isPaused = false;
  }

  public clearCache(): void {
    this.subscribers.forEach((subscriber) => {
      if (subscriber.timer) {
        clearTimeout(subscriber.timer);
        subscriber.timer = undefined;
      }
      subscriber.pendingUpdate = undefined;
      subscriber.pendingSource = undefined;
    });

    // Disconnect all WebSocket subscriptions
    this.wsSubscriptions.forEach((unsubscribe) => {
      unsubscribe();
    });
    this.wsSubscriptions.clear();

    this.cache.clear();

    // Notify subscribers with cleared data
    this.subscribers.forEach((subscriber) => {
      subscriber.callback(this.getClearedData());
      subscriber.onDelivery?.('cleared');
    });
  }

  protected abstract getClearedData(): T;
}

// CandleStreamChannel - specific channel for candle data
export class CandleStreamChannel extends StreamChannel<CandleData> {
  // Timer handles for deferred connect so they can be cancelled on disconnect
  private deferConnectTimers = new Map<string, ReturnType<typeof setTimeout>>();
  // Timer handles for deferred WS teardown; a resubscribe inside the window
  // cancels the teardown instead of churning the connection.
  private pendingTeardownTimers = new Map<
    string,
    ReturnType<typeof setTimeout>
  >();
  private connectRetryCounts = new Map<string, number>();
  private readonly prewarmRequests = new Map<
    string,
    { force: boolean; promise: Promise<void> }
  >();
  private prewarmGeneration = 0;
  private generation = 0;
  private contextGeneration = 0;
  private readonly activeSubscriptionGenerations = new Map<string, number>();
  // Keys whose controller subscription reported an error with no candles
  // delivered since.
  private readonly failedSubscriptions = new Set<string>();
  // Duration each controller subscription was opened with; the controller
  // keys its sources on it.
  private readonly subscriptionDurations = new Map<string, TimeDuration>();
  private static readonly MAX_CONNECT_RETRIES = 50;
  // Upper bound on cached candles per cacheKey. Matches fetchHistoricalCandles
  // so merge-on-update can't cause unbounded memory growth.
  private static readonly MAX_CACHED_CANDLES = 1000;
  private static readonly INTERVAL_MS: Partial<Record<string, number>> = {
    '1m': 60_000,
    '3m': 3 * 60_000,
    '5m': 5 * 60_000,
    '15m': 15 * 60_000,
    '30m': 30 * 60_000,
    '1h': 60 * 60_000,
    '2h': 2 * 60 * 60_000,
    '4h': 4 * 60 * 60_000,
    '8h': 8 * 60 * 60_000,
    '12h': 12 * 60 * 60_000,
    '1d': 24 * 60 * 60_000,
    '3d': 3 * 24 * 60 * 60_000,
    '1w': 7 * 24 * 60 * 60_000,
  };
  private readonly getIsInitialized: () => boolean;

  /**
   * Merge incoming candle data into existing cached candles by timestamp.
   *
   * Incoming candles take precedence for overlapping timestamps (fresher OHLC
   * for in-progress bars and final values for closed bars). Older cached
   * candles outside the incoming range are preserved so a light refetch
   * (e.g. OneDay on revisit) does not shrink the dataset that previously
   * contained a longer history (e.g. OneWeek).
   *
   * Without this merge, `cache.set(cacheKey, incoming)` on revisit drops every
   * candle older than the refetch window — the "candles before the visible
   * range disappear" bug when switching between intervals.
   */
  private static mergeCandleData(
    existing: CandleData | undefined,
    incoming: CandleData,
  ): CandleData {
    if (!existing || existing.candles.length === 0) {
      return incoming;
    }

    // Symbol/interval mismatches should never happen (cache is keyed by them),
    // but if they do we trust the incoming data and discard the stale cache.
    if (
      existing.symbol !== incoming.symbol ||
      existing.interval !== incoming.interval
    ) {
      return incoming;
    }

    const byTime = new Map<number, CandleData['candles'][number]>();
    for (const candle of existing.candles) {
      byTime.set(candle.time, candle);
    }
    for (const candle of incoming.candles) {
      byTime.set(candle.time, candle); // incoming wins on overlap
    }

    const merged = Array.from(byTime.values()).sort((a, b) => a.time - b.time);
    const capped =
      merged.length > CandleStreamChannel.MAX_CACHED_CANDLES
        ? merged.slice(-CandleStreamChannel.MAX_CACHED_CANDLES)
        : merged;

    return {
      symbol: incoming.symbol,
      interval: incoming.interval,
      candles: capped,
    };
  }

  private static isCacheFresh(data: CandleData, nowMs = Date.now()): boolean {
    const latestCandle = data.candles.at(-1);
    const intervalMs = CandleStreamChannel.INTERVAL_MS[data.interval as string];
    if (!latestCandle || intervalMs === undefined) {
      return false;
    }

    // Allow one missed candle plus transport jitter before treating the cache as stale.
    return nowMs - latestCandle.time <= intervalMs * 2.5;
  }

  /**
   * Whether a cached candle series is still the live chart price.
   * Allows one missed candle plus transport jitter before treating it as stale.
   *
   * Intervals without an `INTERVAL_MS` entry (currently `1M`) have no fixed
   * duration, so they are never fresh and callers fall back to the live mid.
   */
  public isChartCacheFresh(data: CandleData, nowMs = Date.now()): boolean {
    return CandleStreamChannel.isCacheFresh(data, nowMs);
  }

  /**
   * @param getIsInitialized - Getter for connection initialized state.
   * Injected to avoid circular dependency:
   * CandleStreamChannel → PerpsConnectionManager → PerpsStreamManager → CandleStreamChannel
   */
  constructor(getIsInitialized: () => boolean, onDataPersist?: () => void) {
    super(onDataPersist);
    this.getIsInitialized = getIsInitialized;
  }

  public override clearCache(): void {
    this.contextGeneration = ++this.generation;
    this.activeSubscriptionGenerations.clear();
    this.failedSubscriptions.clear();
    this.subscriptionDurations.clear();
    this.prewarmGeneration += 1;
    this.deferConnectTimers.forEach((timer) => {
      clearTimeout(timer);
    });
    this.deferConnectTimers.clear();
    this.pendingTeardownTimers.forEach((timer) => {
      clearTimeout(timer);
    });
    this.pendingTeardownTimers.clear();
    this.connectRetryCounts.clear();
    this.prewarmRequests.clear();
    super.clearCache();
  }

  /**
   * Cancel a pending deferred teardown for a cacheKey if one is scheduled.
   * Called when a new subscriber arrives for a cacheKey whose WS is still
   * alive in the teardown window — avoids unsubscribe/resubscribe churn
   * during rapid market switching.
   */
  private cancelPendingTeardown(cacheKey: string): boolean {
    const timer = this.pendingTeardownTimers.get(cacheKey);
    if (!timer) {
      return false;
    }
    clearTimeout(timer);
    this.pendingTeardownTimers.delete(cacheKey);
    return true;
  }

  /**
   * Schedule a deferred connect() retry with safety checks.
   * Aborts if no subscribers remain for the given cacheKey or max retries exceeded.
   */
  private deferConnect(
    symbol: string,
    interval: CandlePeriod,
    cacheKey: string,
    delayMs: number,
    providerId?: PerpsProviderType,
  ): void {
    const hasActiveSubscribers = Array.from(this.subscribers.values()).some(
      (sub) => sub.cacheKey === cacheKey,
    );
    if (!hasActiveSubscribers) {
      this.connectRetryCounts.delete(cacheKey);
      return;
    }

    const retryCount = this.connectRetryCounts.get(cacheKey) ?? 0;
    if (retryCount >= CandleStreamChannel.MAX_CONNECT_RETRIES) {
      DevLogger.log(
        `CandleStreamChannel: Max connect retries exceeded (${CandleStreamChannel.MAX_CONNECT_RETRIES}), giving up`,
        { cacheKey },
      );
      this.connectRetryCounts.delete(cacheKey);
      return;
    }

    this.connectRetryCounts.set(cacheKey, retryCount + 1);
    const existingTimer = this.deferConnectTimers.get(cacheKey);
    if (existingTimer) {
      clearTimeout(existingTimer);
    }
    this.deferConnectTimers.set(
      cacheKey,
      setTimeout(() => {
        this.deferConnectTimers.delete(cacheKey);
        this.connectNow(symbol, interval, cacheKey, providerId);
      }, delayMs),
    );
  }

  /**
   * Get cache key for a specific symbol and interval
   */
  private getCacheKey(
    symbol: string,
    interval: CandlePeriod,
    providerId?: PerpsProviderType,
  ): string {
    // Venue-scoped cache key (TAT-4407): candles for the same symbol from two
    // venues are different data. Untagged keys keep the legacy format.
    return `${buildVenueSymbolKey(symbol, providerId)}-${interval}`;
  }

  /**
   * Subscribe to candle updates for a specific symbol and interval.
   * Note: The duration parameter is accepted for API compatibility but ignored -
   * we always fetch maximum candles (YEAR_TO_DATE = 500) to avoid complex caching issues.
   */
  public subscribe(params: {
    symbol: string;
    interval: CandlePeriod;
    duration: TimeDuration;
    providerId?: PerpsProviderType;
    callback: (data: CandleData) => void;
    onDelivery?: (source: CandleDeliverySource) => void;
    throttleMs?: number;
    onError?: (error: Error) => void;
  }): () => void {
    const {
      symbol,
      interval,
      providerId,
      callback,
      onDelivery,
      throttleMs,
      onError,
    } = params;
    const cacheKey = this.getCacheKey(symbol, interval, providerId);
    const id = Math.random().toString(36);

    const subscription: StreamSubscription<CandleData> = {
      id,
      cacheKey,
      callback,
      onDelivery,
      throttleMs,
      hasReceivedFirstUpdate: false,
      onError,
    };
    this.subscribers.set(id, subscription);

    // A pending teardown for this cacheKey means the WS is still alive from
    // the previous subscriber — cancel the scheduled disconnect and reuse it.
    const cancelled = this.cancelPendingTeardown(cacheKey);
    if (cancelled) {
      DevLogger.log(
        'CandleStreamChannel: Cancelled pending teardown (resubscribe within window)',
        { cacheKey },
      );
    }

    // Give immediate cached data if available
    const cached = this.cache.get(cacheKey);
    if (cached && CandleStreamChannel.isCacheFresh(cached)) {
      callback(cached);
      onDelivery?.('cache');
      subscription.hasReceivedFirstUpdate = true;
    } else if (cached) {
      this.prewarmCandles(
        symbol,
        interval,
        params.duration,
        false,
        providerId,
      ).catch((error) => {
        DevLogger.log('CandleStreamChannel: Failed to refresh stale cache', {
          symbol,
          interval,
          error: error instanceof Error ? error.message : String(error),
        });
      });
    }

    // Ensure WebSocket connected for this symbol+interval
    this.connect(symbol, interval, cacheKey, providerId);

    // Return unsubscribe function
    return () => {
      const sub = this.subscribers.get(id);
      if (sub?.timer) {
        clearTimeout(sub.timer);
        sub.timer = undefined;
      }
      this.subscribers.delete(id);

      // Count remaining subscribers for THIS specific cacheKey
      const remainingForThisKey = Array.from(this.subscribers.values()).filter(
        (s) => s.cacheKey === cacheKey,
      ).length;

      // Defer WS teardown so a rapid resubscribe (e.g. back-and-forth market
      // switch) reuses the connection instead of tearing it down and redialing.
      if (remainingForThisKey === 0) {
        // Idempotent: clear any prior teardown for this cacheKey first
        this.cancelPendingTeardown(cacheKey);
        this.pendingTeardownTimers.set(
          cacheKey,
          setTimeout(() => {
            this.pendingTeardownTimers.delete(cacheKey);
            // Re-check subscriber count at teardown time — a resubscribe
            // during the window may have re-added subscribers without
            // cancelling the teardown (defensive).
            const stillRemaining = Array.from(this.subscribers.values()).filter(
              (s) => s.cacheKey === cacheKey,
            ).length;
            if (stillRemaining > 0) {
              return;
            }
            DevLogger.log(
              'CandleStreamChannel: Disconnecting WebSocket (deferred teardown elapsed, no subscribers)',
              { cacheKey },
            );
            this.disconnect(cacheKey);
          }, PERFORMANCE_CONFIG.CandleTeardownDelayMs),
        );
      }
    };
  }

  /**
   * Schedule a WebSocket connection for specific symbol and interval.
   * Always defers via a short debounce to avoid subscription churn
   * during rapid market switching (#28141).
   */
  private connect(
    symbol: string,
    interval: CandlePeriod,
    cacheKey: string,
    providerId?: PerpsProviderType,
  ): void {
    const failedUnsubscribe = this.failedSubscriptions.has(cacheKey)
      ? this.wsSubscriptions.get(cacheKey)
      : undefined;
    if (failedUnsubscribe && this.isReadyToSubscribe()) {
      // New demand on a failed key: the controller may have spent its
      // retries, and a new reader is what makes it reopen the source.
      // Join the same source (same duration) before releasing the old
      // reader. When not ready, the old reader stays until a reconnect.
      this.wsSubscriptions.delete(cacheKey);
      this.failedSubscriptions.delete(cacheKey);
      this.connectNow(
        symbol,
        interval,
        cacheKey,
        providerId,
        this.subscriptionDurations.get(cacheKey),
      );
      failedUnsubscribe();
      return;
    }

    // Skip if already connected for this symbol+interval
    if (this.wsSubscriptions.has(cacheKey)) {
      return;
    }

    let delay: number = PERFORMANCE_CONFIG.CandleConnectDebounceMs;
    if (Engine.context.PerpsController.isCurrentlyReinitializing()) {
      delay = PERPS_CONSTANTS.ReconnectionCleanupDelayMs;
    } else if (!this.getIsInitialized()) {
      delay = PERFORMANCE_CONFIG.NavigationParamsDelayMs;
    }

    this.deferConnect(symbol, interval, cacheKey, delay, providerId);
  }

  /**
   * Execute the actual WebSocket subscription (called after debounce/defer).
   * Always uses YEAR_TO_DATE duration to fetch maximum candles (500) on initial load.
   */
  private isReadyToSubscribe(): boolean {
    return (
      this.getIsInitialized() &&
      !Engine.context.PerpsController.isCurrentlyReinitializing()
    );
  }

  private connectNow(
    symbol: string,
    interval: CandlePeriod,
    cacheKey: string,
    providerId?: PerpsProviderType,
    durationOverride?: TimeDuration,
  ): void {
    // Re-check guards: state may have changed during the debounce window
    if (this.wsSubscriptions.has(cacheKey)) {
      return;
    }
    if (!this.isReadyToSubscribe()) {
      // Not ready yet — re-defer
      this.deferConnect(
        symbol,
        interval,
        cacheKey,
        PERPS_CONSTANTS.ConnectRetryDelayMs,
        providerId,
      );
      return;
    }

    this.connectRetryCounts.delete(cacheKey);

    // Use a light initial fetch to conserve rate limit budget (#28141).
    // OneWeek provides enough candles for the visible chart area; users
    // can lazy-load more history via fetchHistoricalCandles on scroll.
    // When cache already has data (revisit), use an even lighter fetch.
    const hasCachedData = this.cache.has(cacheKey);
    const duration =
      durationOverride ??
      (hasCachedData ? TimeDuration.OneDay : TimeDuration.OneWeek);
    this.subscriptionDurations.set(cacheKey, duration);
    let deliveryCount = 0;
    const subscribedNetwork = Engine.context.PerpsController.state?.isTestnet
      ? 'testnet'
      : 'mainnet';
    const subscriptionGeneration = ++this.generation;
    this.activeSubscriptionGenerations.set(cacheKey, subscriptionGeneration);

    const unsubscribe = Engine.context.PerpsController.subscribeToCandles({
      symbol,
      interval,
      duration,
      // Pin an explicit route to its venue (TAT-4407): without this the stream
      // follows the default provider and rebinds if it changes.
      ...(providerId ? { providerId } : {}),
      callback: (candleData: CandleData) => {
        if (
          this.activeSubscriptionGenerations.get(cacheKey) !==
          subscriptionGeneration
        ) {
          return;
        }
        this.failedSubscriptions.delete(cacheKey);

        if (__DEV__) {
          deliveryCount += 1;
          if (deliveryCount === 2) {
            Logger.log(
              `CandleStreamChannel: Live candle data confirmed ${subscribedNetwork} ${cacheKey}`,
            );
          }
        }

        // Merge incoming candles into the existing cache instead of replacing.
        // This preserves older candles on revisit (when we intentionally fetch
        // a lighter OneDay window) and keeps live-tick updates idempotent.
        const existing = this.cache.get(cacheKey);
        const merged = CandleStreamChannel.mergeCandleData(
          existing,
          candleData,
        );
        this.cache.set(cacheKey, merged);

        // Notify all subscribers with the merged dataset so consumers see a
        // stable, monotonic candle history across interval revisits.
        this.notifySubscribers(cacheKey, merged);
      },
      onError: (error: Error) => {
        if (
          this.activeSubscriptionGenerations.get(cacheKey) !==
          subscriptionGeneration
        ) {
          return;
        }

        // Log initialization failure
        DevLogger.log(
          'CandleStreamChannel: Subscription initialization failed',
          {
            symbol,
            interval,
            cacheKey,
            error: error.message,
          },
        );

        // The controller reports every failed retry; subscribers hear one
        // error until candles arrive again. Any delivery counts, so a source
        // whose history loads but whose socket fails reports each attempt.
        if (this.failedSubscriptions.has(cacheKey)) {
          return;
        }
        this.failedSubscriptions.add(cacheKey);

        // Notify all subscribers for this cacheKey of the error
        const matchingSubscribers = Array.from(
          this.subscribers.values(),
        ).filter((sub) => sub.cacheKey === cacheKey);
        matchingSubscribers.forEach((subscriber) => {
          subscriber.onError?.(error);
        });

        // Keep the subscription: the controller keeps this reader attached
        // and retries the source, so the candles it delivers next must still
        // reach the chart. Explicit disconnects release it.
      },
    });

    // Log subscription establishment (once per subscription)
    DevLogger.log('CandleStreamChannel: WebSocket subscription established', {
      symbol,
      interval,
      cacheKey,
    });

    // Store cleanup function
    this.wsSubscriptions.set(cacheKey, unsubscribe);
  }

  /**
   * Disconnect from WebSocket for specific coin+interval, or all subscriptions if no cacheKey provided
   * @param cacheKey - Optional cache key for specific coin+interval. If omitted, disconnects all subscriptions.
   */
  public disconnect(cacheKey?: string): void {
    if (cacheKey === undefined) {
      // Disconnect all subscriptions
      this.disconnectAll();
      return;
    }
    this.activeSubscriptionGenerations.delete(cacheKey);
    this.failedSubscriptions.delete(cacheKey);
    this.subscriptionDurations.delete(cacheKey);
    // Cancel any pending deferred connect for this cacheKey
    const timer = this.deferConnectTimers.get(cacheKey);
    if (timer) {
      clearTimeout(timer);
      this.deferConnectTimers.delete(cacheKey);
    }
    // Cancel any pending deferred teardown — explicit disconnect supersedes it
    this.cancelPendingTeardown(cacheKey);
    this.connectRetryCounts.delete(cacheKey);
    // Disconnect specific subscription
    const unsubscribe = this.wsSubscriptions.get(cacheKey);
    if (unsubscribe) {
      unsubscribe();
      this.wsSubscriptions.delete(cacheKey);
    }
  }

  /**
   * Get cached data for specific symbol and interval
   */
  public getCachedData(
    symbol: string,
    interval: CandlePeriod,
    providerId?: PerpsProviderType,
  ): CandleData | null {
    const cacheKey = this.getCacheKey(symbol, interval, providerId);
    return this.cache.get(cacheKey) || null;
  }

  /**
   * Get cleared data (empty candle array)
   */
  protected getClearedData(): CandleData {
    return {
      symbol: '',
      interval: CandlePeriod.OneHour,
      candles: [],
    };
  }

  /**
   * Fetch additional historical candles before the current oldest candle
   * Used for loading more history when user scrolls to the left edge of the chart
   * Dynamically calculates fetch size based on duration and interval
   * @param symbol - The asset symbol
   * @param interval - The candle interval
   * @param duration - The time duration (used to calculate dynamic fetch size)
   * @returns Promise that resolves when fetch completes
   */
  public async fetchHistoricalCandles(
    symbol: string,
    interval: CandlePeriod,
    duration: TimeDuration,
    providerId?: PerpsProviderType,
  ): Promise<void> {
    const cacheKey = this.getCacheKey(symbol, interval, providerId);
    const cachedData = this.cache.get(cacheKey);
    const contextGeneration = this.contextGeneration;

    // If no cached data or no candles, nothing to extend
    if (!cachedData || cachedData.candles.length === 0) {
      DevLogger.log(
        'CandleStreamChannel: No cached data to extend, skipping historical fetch',
        { symbol, interval },
      );
      return;
    }

    // Get the oldest candle timestamp
    const oldestCandle = cachedData.candles[0];
    if (!oldestCandle) {
      return;
    }

    const oldestTime = oldestCandle.time;
    const endTime = oldestTime - 1; // Fetch candles ending just before the oldest

    // Calculate dynamic limit based on duration and interval
    const dynamicLimit = calculateCandleCount(duration, interval);

    // Apply min/max safeguards
    const FETCH_SIZE = {
      MIN: 50, // Minimum for long intervals (1w, 1M)
      MAX: 500, // Maximum to prevent huge fetches
    };

    const limit = Math.min(
      Math.max(dynamicLimit, FETCH_SIZE.MIN),
      FETCH_SIZE.MAX,
    );

    try {
      DevLogger.log(
        'CandleStreamChannel: Fetching additional historical candles',
        {
          symbol,
          interval,
          duration,
          oldestTime,
          endTime,
          dynamicLimit,
          limit,
        },
      );

      // Fetch historical candles via controller
      const newCandleData =
        await Engine.context.PerpsController.fetchHistoricalCandles({
          symbol,
          interval,
          limit,
          endTime,
          ...(providerId ? { providerId } : {}),
        });

      if (contextGeneration !== this.contextGeneration) {
        return;
      }

      if (!newCandleData || newCandleData.candles.length === 0) {
        DevLogger.log(
          'CandleStreamChannel: No additional historical candles available',
          { symbol, interval },
        );
        return;
      }

      // Merge new candles with existing (prepend older candles)
      // Filter out duplicates based on timestamp
      const existingTimes = new Set(cachedData.candles.map((c) => c.time));
      const newUnique = newCandleData.candles.filter(
        (c) => !existingTimes.has(c.time),
      );

      // Combine and sort by time ascending
      const mergedCandles = [...newUnique, ...cachedData.candles].sort(
        (a, b) => a.time - b.time,
      );

      // Limit to max 1000 candles to prevent memory issues
      // Keep newest candles to preserve live updates
      const MAX_CANDLES = 1000;
      const finalCandles =
        mergedCandles.length > MAX_CANDLES
          ? mergedCandles.slice(-MAX_CANDLES)
          : mergedCandles;

      // Update cache with merged data
      const updatedData: CandleData = {
        symbol: cachedData.symbol,
        interval: cachedData.interval,
        candles: finalCandles,
      };

      this.cache.set(cacheKey, updatedData);

      // Notify all subscribers of the updated data
      this.notifySubscribers(cacheKey, updatedData, 'historical');

      DevLogger.log(
        'CandleStreamChannel: Successfully fetched and merged historical candles',
        {
          symbol,
          interval,
          newCandles: newUnique.length,
          totalCandles: finalCandles.length,
          oldestTime: finalCandles[0]?.time,
          newestTime: finalCandles.at(-1)?.time,
        },
      );
    } catch (error) {
      // Expected cancellation — skip Sentry to avoid noisy abort reports
      if (isAbortError(error)) {
        throw error;
      }

      const errorInstance = ensureError(
        error,
        'CandleStreamChannel.fetchHistoricalCandles',
      );

      // Log to Sentry: fetch failures affect multiple subscribers
      Logger.error(errorInstance, {
        tags: {
          feature: PERPS_CONSTANTS.FeatureName,
          component: 'CandleStreamChannel',
        },
        context: {
          name: 'historical_candles',
          data: {
            operation: 'fetchHistoricalCandles',
            symbol,
            interval,
            duration,
            cacheKey,
          },
        },
      });

      throw error;
    }
  }

  /**
   * Fetches the latest candles for a symbol+interval before the user selects it.
   * This populates the same cache used by subscribe(), so interval switches can
   * synchronously receive data instead of waiting for the WebSocket bootstrap.
   */
  public async prewarmCandles(
    symbol: string,
    interval: CandlePeriod,
    duration: TimeDuration,
    force = false,
    providerId?: PerpsProviderType,
  ): Promise<void> {
    const cacheKey = this.getCacheKey(symbol, interval, providerId);
    const cachedData = this.cache.get(cacheKey);
    const generation = this.prewarmGeneration;
    const requestKey = `${generation}:${cacheKey}`;
    if (!force && cachedData && CandleStreamChannel.isCacheFresh(cachedData)) {
      return;
    }
    const pendingRequest = this.prewarmRequests.get(requestKey);
    if (pendingRequest) {
      try {
        await pendingRequest.promise;
      } catch (error) {
        if (!force || generation !== this.prewarmGeneration) {
          return;
        }
        if (pendingRequest.force) {
          throw error;
        }
      }
      if (
        force &&
        !pendingRequest.force &&
        generation === this.prewarmGeneration
      ) {
        if (this.prewarmRequests.get(requestKey) === pendingRequest) {
          this.prewarmRequests.delete(requestKey);
        }
        await this.prewarmCandles(symbol, interval, duration, true, providerId);
      }
      return;
    }

    const dynamicLimit = calculateCandleCount(duration, interval);
    const limit = Math.min(Math.max(dynamicLimit, 50), 500);
    const endTime = Date.now();

    const request = (async () => {
      try {
        const candleData =
          await Engine.context.PerpsController.fetchHistoricalCandles({
            symbol,
            interval,
            limit,
            endTime,
            ...(providerId ? { providerId } : {}),
          });

        if (generation !== this.prewarmGeneration) {
          return;
        }

        if (!candleData?.candles.length) {
          return;
        }

        const warmedData = CandleStreamChannel.mergeCandleData(
          cachedData,
          candleData,
        );

        this.cache.set(cacheKey, warmedData);
        this.notifySubscribers(cacheKey, warmedData, 'prewarm');
      } catch (error) {
        if (isAbortError(error)) {
          throw error;
        }

        DevLogger.log('CandleStreamChannel: Failed to prewarm candles', {
          symbol,
          interval,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    })();
    const requestEntry = { force, promise: request };
    this.prewarmRequests.set(requestKey, requestEntry);
    try {
      await request;
    } finally {
      if (this.prewarmRequests.get(requestKey) === requestEntry) {
        this.prewarmRequests.delete(requestKey);
      }
    }
  }

  /**
   * Disconnect all subscriptions
   */
  public disconnectAll(): void {
    this.activeSubscriptionGenerations.clear();
    this.failedSubscriptions.clear();
    this.subscriptionDurations.clear();
    // Cancel all deferred connect timers
    this.deferConnectTimers.forEach((timer) => {
      clearTimeout(timer);
    });
    this.deferConnectTimers.clear();
    // Cancel all deferred teardown timers — explicit disconnect supersedes them
    this.pendingTeardownTimers.forEach((timer) => {
      clearTimeout(timer);
    });
    this.pendingTeardownTimers.clear();
    this.connectRetryCounts.clear();
    this.prewarmRequests.clear();

    this.subscribers.forEach((subscriber) => {
      if (subscriber.timer) {
        clearTimeout(subscriber.timer);
        subscriber.timer = undefined;
      }
      subscriber.pendingUpdate = undefined;
      subscriber.pendingSource = undefined;
    });

    this.wsSubscriptions.forEach((unsubscribe) => {
      unsubscribe();
    });
    this.wsSubscriptions.clear();
  }

  /**
   * Reconnect all active subscriptions after WebSocket reconnection
   * Clears dead subscriptions and re-establishes connections for active subscribers
   */
  public reconnect(): void {
    // Get unique cache keys from subscribers before disconnecting
    const activeCacheKeys = new Set(
      Array.from(this.subscribers.values()).map((sub) => sub.cacheKey),
    );

    // Disconnect all WebSocket subscriptions (they're dead after reconnection)
    // Using disconnect() without args to call disconnectAll() internally
    this.disconnect();

    // Re-establish connections for each active cache key
    activeCacheKeys.forEach((cacheKey) => {
      // Strip the optional venue prefix (TAT-4407, format
      // "venue-scoped symbol + interval"), then parse coin and interval from the
      // remainder (format: "coin-interval"). Coin symbols can contain hyphens
      // (e.g., "ETH-USD"), so split from the right — the interval is always
      // the last segment after the final hyphen.
      const { symbol: scopedSymbol, providerId } =
        parseVenueSymbolKey(cacheKey);
      const lastHyphenIndex = scopedSymbol.lastIndexOf('-');
      if (lastHyphenIndex === -1 || lastHyphenIndex === 0) {
        // Invalid cache key format - skip
        return;
      }
      const coin = scopedSymbol.substring(0, lastHyphenIndex);
      const interval = scopedSymbol.substring(lastHyphenIndex + 1);
      if (coin && interval) {
        this.connect(coin, interval as CandlePeriod, cacheKey, providerId);
      }
    });
  }
}
