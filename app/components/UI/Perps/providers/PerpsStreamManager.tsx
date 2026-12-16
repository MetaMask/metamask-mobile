import React, { createContext, useContext } from 'react';
import { v4 as uuidv4 } from 'uuid';
import performance from 'react-native-performance';
import Engine from '../../../../core/Engine';
import { DevLogger } from '../../../../core/SDKConnect/utils/DevLogger';
import Logger from '../../../../util/Logger';
import { ensureError } from '../../../../util/errorUtils';
import {
  trace,
  endTrace,
  TraceName,
  TraceOperation,
} from '../../../../util/trace';
import PerpsConnectionManager from '../services/PerpsConnectionManager';
import {
  buildVenueSymbolKey,
  parseVenueSymbolKey,
  venueMatchesSubscription,
} from './venueKeys';
import {
  type MarginAdjustmentLimits,
  PERFORMANCE_CONFIG,
  PERPS_CONSTANTS,
  PerpsMeasurementName,
  type PriceUpdate,
  type Position,
  type Order,
  type OrderFill,
  type AccountState,
  type AccountAggregateMetadata,
  type PerpsProviderAccountStateEntry,
  type PerpsMarketData,
  type PerpsUserDataSnapshot,
  type PerpsProviderType,
  type PerpsFeeRates,
  type OrderType,
  type SubscribeFeeRatesParams,
  findEvmAccount,
} from '@metamask/perps-controller';
import { store } from '../../../../store';
import { selectHip3ConfigVersion } from '../selectors/featureFlags';
import {
  selectPerpsNetwork,
  selectPerpsProvider,
} from '../selectors/perpsController';
import { selectPerpsSelectedAccountAddress } from '../selectors/selectedAccountAddress';
import {
  PROVIDER_CONFIG,
  PERPS_DISK_CACHE_MARKETS,
  PERPS_DISK_CACHE_USER_DATA,
  PERPS_DISK_CACHE_THROTTLE_MS,
} from '../constants/perpsConfig';
import {
  buildMarketDataPayload,
  buildUserDataPayload,
} from '@metamask/perps-controller/utils/perpsDiskPersistence';
import { buildProviderCacheKey } from '@metamask/perps-controller/constants/perpsConfig';
import StorageWrapper from '../../../../store/storage-wrapper';
import { getE2EMockStreamManager } from '../utils/e2eBridgePerps';
import {
  buildPerpsCufStartTags,
  handlePerpsCufPositionsDelivered,
  handlePerpsCufOrdersDelivered,
} from '../utils/perpsCufTrace';
import { CandleStreamChannel } from './channels/CandleStreamChannel';
import {
  claimPriceRows,
  getPriceRegistrationKey,
  isPriceRowFrom,
} from './priceRowSource';
import { getPreloadedData } from '../hooks/stream/hasCachedPerpsData';
import { InternalAccount } from '@metamask/keyring-internal-api';
import { TERMINAL_GLOBAL_SNAPSHOT_DATA_SOURCE } from '../constants/terminalApi';
import {
  createPerpsLoadingSessionIdentity,
  getActivePerpsLoadingSessionTraceData,
  recordPerpsLoadingSessionValuesReady,
  type PerpsLoadingSessionIdentity,
} from '../utils/perpsLoadingSession';

/**
 * Gets the EVM account from the selected account group.
 * Mobile-specific helper using Engine context.
 * @returns EVM account or null if not found
 */
function getEvmAccountFromSelectedAccountGroup() {
  const { AccountTreeController } = Engine.context;
  const accounts = AccountTreeController.getAccountsFromSelectedAccountGroup();
  return findEvmAccount(accounts as InternalAccount[]);
}

function getCurrentPerpsLoadingSessionIdentity(): PerpsLoadingSessionIdentity {
  const state = store.getState();
  return createPerpsLoadingSessionIdentity({
    address: selectPerpsSelectedAccountAddress(state),
    hip3ConfigVersion: selectHip3ConfigVersion(state),
    network: selectPerpsNetwork(state),
    provider: selectPerpsProvider(state),
  });
}

type LoadingSessionTraceData = ReturnType<
  typeof getActivePerpsLoadingSessionTraceData
>;
const loadingSessionDataByTraceId = new Map<string, LoadingSessionTraceData>();
const MAX_CAPTURED_LOADING_SESSION_TRACE_IDS = 100;

function captureLoadingSessionTraceData(
  traceId: string,
): LoadingSessionTraceData {
  const sessionData = getActivePerpsLoadingSessionTraceData();
  const data = sessionData
    ? {
        ...sessionData,
        connection_generation: PerpsConnectionManager.getConnectionGeneration(),
      }
    : undefined;
  loadingSessionDataByTraceId.set(traceId, data);
  while (
    loadingSessionDataByTraceId.size > MAX_CAPTURED_LOADING_SESSION_TRACE_IDS
  ) {
    const oldestTraceId = loadingSessionDataByTraceId.keys().next().value;
    if (oldestTraceId === undefined) {
      break;
    }
    loadingSessionDataByTraceId.delete(oldestTraceId);
  }
  return data;
}

function getCapturedLoadingSessionTraceData(
  traceId: string,
): LoadingSessionTraceData {
  return loadingSessionDataByTraceId.get(traceId);
}

function clearCapturedLoadingSessionTraceData(traceId: string): void {
  loadingSessionDataByTraceId.delete(traceId);
}

type StreamUpdateSource = 'fresh' | 'cache' | 'optimistic' | 'cleared';

// Generic subscription parameters
interface StreamSubscription<T> {
  id: string;
  callback: (data: T) => void;
  onDelivery?: (source: StreamUpdateSource) => void;
  onError?: (error: Error) => void;
  throttleMs?: number;
  timer?: ReturnType<typeof setTimeout>;
  pendingUpdate?: T;
  hasReceivedFirstFreshUpdate?: boolean;
  // Symbols this subscriber cares about. When present, the channel can dispatch
  // an update only to subscribers registered for the symbols that changed,
  // instead of iterating every subscriber on every tick. Used by the price channel.
  symbols?: string[];
  // Venue this subscriber wants data for (TAT-4407). Omitted subscribers
  // follow the active/default venue, which keeps existing callers working.
  providerId?: PerpsProviderType;
  // Fee-rates subscription pricing inputs (feeRates channel only): the order
  // type both sides are priced for and the priced amount.
  orderType?: OrderType;
  amount?: string;
}

const DYNAMIC_DEX_SNAPSHOT_UNAVAILABLE =
  'User data snapshot DEX identity is not static';

// Expected abort in @metamask/perps-controller@22.0.0 src/PerpsController.ts L1818, L1841, L1864.
const USER_DATA_SNAPSHOT_CONTEXT_CHANGED = 'User data snapshot context changed';

interface StreamChannelLifecycle {
  onSubscribe?: () => void;
  onDisconnect?: () => void;
  onClear?: () => void;
}

type PerpsUserDataBundle = Pick<
  PerpsUserDataSnapshot,
  'positions' | 'orders' | 'accountState'
>;

/**
 * Whether a cached row matches the venue an action targets (TAT-4407).
 * Optimistic updates match on providerId and symbol/orderId. A row without
 * a providerId (direct mode, legacy cache) falls back to the lenient rule:
 * an untagged side is treated as matching, following the existing pattern in
 * useHasExistingPosition.
 */
const rowMatchesVenue = (
  rowProviderId: PerpsProviderType | undefined,
  targetProviderId: PerpsProviderType | undefined,
): boolean =>
  !rowProviderId || !targetProviderId || rowProviderId === targetProviderId;

/**
 * The venue an untagged (default-routed) subscriber follows (TAT-4407).
 *
 * `activeProvider` is the mode, not a venue: in two-venue mode it is
 * `'aggregated'`, which never matches a stamped `hyperliquid`/`lighter` row.
 * Direct mode uses the single active venue; aggregated mode uses the
 * controller's routing default.
 */
const getRoutingDefaultProvider = (): PerpsProviderType => {
  const { activeProvider, defaultProvider } =
    Engine.context.PerpsController.state;
  if (activeProvider && activeProvider !== 'aggregated') {
    return activeProvider;
  }
  return defaultProvider ?? PROVIDER_CONFIG.DefaultProvider;
};

// Base class for any stream type
abstract class StreamChannel<T> {
  protected cache = new Map<string, T>();
  private streamError: Error | null = null;
  private readonly providerErrors = new Map<
    PerpsProviderType | 'default',
    Error
  >();
  protected subscribers = new Map<string, StreamSubscription<T>>();
  // Reverse index: symbol -> set of subscriber ids registered for that symbol.
  // Populated only for subscriptions that declare `symbols` (the price channel),
  // so symbol-scoped channels can dispatch a tick to just the relevant
  // subscribers. Channels without symbol subscriptions never touch this map.
  protected readonly symbolSubscribers = new Map<string, Set<string>>();
  protected wsSubscription: (() => void) | null = null;
  private subscriptionGeneration = 0;
  readonly #onDataPersist?: () => void;
  readonly #lifecycle?: StreamChannelLifecycle;

  constructor(onDataPersist?: () => void, lifecycle?: StreamChannelLifecycle) {
    this.#onDataPersist = onDataPersist;
    this.#lifecycle = lifecycle;
  }

  protected triggerPersist(): void {
    this.#onDataPersist?.();
  }

  protected getSubscriptionContext(): {
    generation: number;
    address: string | null;
  } {
    return {
      generation: this.subscriptionGeneration,
      address:
        getEvmAccountFromSelectedAccountGroup()?.address?.toLowerCase() ?? null,
    };
  }

  protected isSubscriptionContextCurrent(context: {
    generation: number;
    address: string | null;
  }): boolean {
    if (!this.isSubscriptionGenerationCurrent(context)) {
      return false;
    }
    const currentAddress =
      getEvmAccountFromSelectedAccountGroup()?.address?.toLowerCase() ?? null;
    return context.address === currentAddress;
  }

  protected isSubscriptionGenerationCurrent(context: {
    generation: number;
  }): boolean {
    return context.generation === this.subscriptionGeneration;
  }

  protected invalidateSubscriptionContext(): void {
    this.subscriptionGeneration += 1;
  }

  // Track account context to prevent stale data across account switches
  protected accountAddress: string | null = null;
  protected cacheAccountAddress: string | null = null;
  // Track WebSocket connection timing for first data measurement
  protected wsConnectionStartTime: number | null = null;
  // Reference count for pause requests. Emission is blocked whenever > 0,
  // allowing independent callers (tab visibility, controller operations) to
  // pause/resume without clobbering each other.
  protected pauseCount = 0;
  // Wall-clock instant of the most recent real delivery to subscribers (unset
  // while paused, since nothing rendered). Lets a caller that reads getSnapshot()
  // attribute an already-present value to the instant it was delivered rather
  // than to when the caller happened to look.
  protected lastDeliveredAt: number | null = null;
  protected deliveryRevision = 0;
  // Set when a delivery is dropped because the channel is paused, so resume()
  // knows the cache holds data the subscribers never saw.
  protected hasSuppressedDelivery = false;
  // Retry counter for deferred connect() calls
  protected connectRetryCount = 0;
  // Timer handle for deferConnect so it can be cancelled on disconnect
  protected deferConnectTimer: ReturnType<typeof setTimeout> | null = null;
  private static readonly MAX_CONNECT_RETRIES = 150; // 30s at 200ms

  protected notifySubscribers(
    updates: T,
    source: StreamUpdateSource = 'fresh',
    sourceProviderId?: PerpsProviderType,
  ) {
    if (source === 'fresh') {
      this.clearProviderError(sourceProviderId);
    }
    this.deliveryRevision += 1;
    // Block emission while any pause is held (WebSocket continues receiving updates)
    if (this.pauseCount > 0) {
      this.hasSuppressedDelivery = true;
      return;
    }

    this.lastDeliveredAt = Date.now();
    this.subscribers.forEach((subscriber) => {
      const payload = this.getPayloadForSubscriber(subscriber, updates);
      if (payload !== undefined) {
        this.deliverToSubscriber(subscriber, payload, source);
      }
    });
  }

  /**
   * Payload a broadcast delivers to one subscriber. The base delivers the
   * broadcast unchanged; venue-scoped channels override this to hand each
   * subscriber its own venue's data, or `undefined` to skip it (TAT-4407).
   */
  protected getPayloadForSubscriber(
    _subscriber: StreamSubscription<T>,
    updates: T,
  ): T | undefined {
    return updates;
  }

  /**
   * Wall-clock instant of the most recent real delivery on this channel, or null
   * if nothing has been delivered (or the channel is paused). Used to timestamp a
   * CUF span end at the delivery instant when the confirming value was already
   * present by the time the caller checked getSnapshot().
   *
   * Granularity is per-channel, not per-symbol: on a full-snapshot channel like
   * positions (which re-delivers all symbols on any PnL tick) this is effectively
   * "the last tick", so it upper-bounds an individual symbol's change instant
   * rather than pinpointing it. The bound is always >= the span start and <= now,
   * so a span end using it is bounded and never optimistic — it can only slightly
   * over-measure, never under-measure. Callers needing the exact per-symbol change
   * instant should observe the live delivery (as the normal watcher path does),
   * not read this after the fact.
   */
  public getLastDeliveredAt(): number | null {
    return this.lastDeliveredAt;
  }

  /** Current provider failure, retained while other providers keep delivering. */
  public getError(): Error | null {
    return this.streamError;
  }

  public getDeliveryRevision(): number {
    return this.deliveryRevision;
  }

  /**
   * Symbol-scoped variant of {@link notifySubscribers}. Only subscribers that
   * registered for at least one of `changedSymbols` are notified, so a tick that
   * carries a subset of symbols does not iterate (or allocate filtered payloads
   * for) subscribers that don't care about it. Each notified subscriber receives
   * the exact same `updates` payload it would via notifySubscribers, so its own
   * filtering wrapper still produces the correct slice. First-update and throttle
   * semantics are identical because delivery goes through the shared
   * {@link deliverToSubscriber}.
   */
  protected notifySubscribersForSymbols(
    updates: T,
    changedSymbols: Iterable<string>,
  ) {
    this.deliveryRevision += 1;
    // Block emission while any pause is held (WebSocket continues receiving updates)
    if (this.pauseCount > 0) {
      this.hasSuppressedDelivery = true;
      return;
    }

    this.lastDeliveredAt = Date.now();
    // A subscriber registered for multiple changed symbols must be delivered to
    // exactly once per tick (not once per matching symbol).
    const notifiedIds = new Set<string>();
    for (const symbol of changedSymbols) {
      const ids = this.symbolSubscribers.get(symbol);
      if (!ids) {
        continue;
      }
      ids.forEach((id) => {
        if (notifiedIds.has(id)) {
          return;
        }
        const subscriber = this.subscribers.get(id);
        if (!subscriber) {
          return;
        }
        notifiedIds.add(id);
        this.deliverToSubscriber(subscriber, updates, 'fresh');
      });
    }
  }

  /**
   * Deliver a single update to one subscriber, applying first-update and throttle
   * semantics. Shared by {@link notifySubscribers} and
   * {@link notifySubscribersForSymbols} so both dispatch paths behave identically.
   */
  private deliverToSubscriber(
    subscriber: StreamSubscription<T>,
    updates: T,
    source: StreamUpdateSource,
  ) {
    if (source === 'optimistic') {
      if (subscriber.timer) {
        clearTimeout(subscriber.timer);
        subscriber.timer = undefined;
      }
      subscriber.pendingUpdate = undefined;
      subscriber.callback(updates);
      subscriber.onDelivery?.(source);
      return;
    }

    if (source === 'cache') {
      subscriber.callback(updates);
      subscriber.onDelivery?.(source);
      return;
    }

    if (!subscriber.hasReceivedFirstFreshUpdate) {
      subscriber.callback(updates);
      subscriber.onDelivery?.(source);
      subscriber.hasReceivedFirstFreshUpdate = true;
      return;
    }

    // If no throttling (throttleMs is 0 or undefined), notify immediately
    if (!subscriber.throttleMs) {
      subscriber.callback(updates);
      subscriber.onDelivery?.(source);
      return;
    }

    // For subsequent updates with throttling, use throttle logic
    // Store pending update
    subscriber.pendingUpdate = updates;

    // Throttle pattern: Only set timer if one isn't already running
    // This ensures callbacks fire at most once per throttleMs interval
    // WITHOUT resetting the countdown on every update (which would be debouncing)
    // The conditional check prevents timer accumulation - no memory leaks
    subscriber.timer ??= setTimeout(() => {
      if (subscriber.pendingUpdate) {
        subscriber.callback(subscriber.pendingUpdate);
        subscriber.onDelivery?.('fresh');
        subscriber.pendingUpdate = undefined;
      }
      subscriber.timer = undefined;
    }, subscriber.throttleMs);
  }

  /**
   * Immediately deliver any throttled subscriber's pending update, cancelling
   * its timer. Used to close CUF confirmations at the instant subscribers
   * actually render, instead of up to a throttle interval later.
   *
   * This is a deliberate throttle bypass, invoked ONLY when a CUF matcher
   * confirms on a delivery (not on every tick), so the measured render instant
   * reflects real subscriber delivery. The affected subscribers simply receive
   * their already-pending update slightly early; no extra work is scheduled.
   */
  public flushThrottledDeliveries() {
    this.subscribers.forEach((subscriber) => {
      if (!subscriber.timer) {
        return;
      }
      clearTimeout(subscriber.timer);
      subscriber.timer = undefined;
      if (subscriber.pendingUpdate !== undefined) {
        subscriber.callback(subscriber.pendingUpdate);
        subscriber.onDelivery?.('fresh');
        subscriber.pendingUpdate = undefined;
      }
    });
  }

  /**
   * Register a subscription's symbols into the reverse index so symbol-scoped
   * dispatch can find it. No-op for subscriptions without symbols.
   *
   * Index keys are composite `(providerId, symbol)` keys (TAT-4407): a
   * subscriber asking for a venue is indexed under that venue's key, so a tick
   * for the same symbol from another venue never reaches it. Untagged
   * subscribers keep the bare-symbol key.
   */
  private indexSubscriptionSymbols(subscription: StreamSubscription<T>) {
    const { symbols, providerId } = subscription;
    if (!symbols) {
      return;
    }
    symbols.forEach((symbol) => {
      const key = buildVenueSymbolKey(symbol, providerId);
      let ids = this.symbolSubscribers.get(key);
      if (!ids) {
        ids = new Set<string>();
        this.symbolSubscribers.set(key, ids);
      }
      ids.add(subscription.id);
    });
  }

  /**
   * Remove a subscription's symbols from the reverse index, pruning empty sets.
   */
  private deindexSubscriptionSymbols(subscription?: StreamSubscription<T>) {
    const { symbols, providerId } = subscription ?? {};
    if (!subscription || !symbols) {
      return;
    }
    symbols.forEach((symbol) => {
      const key = buildVenueSymbolKey(symbol, providerId);
      const ids = this.symbolSubscribers.get(key);
      if (!ids) {
        return;
      }
      ids.delete(subscription.id);
      if (ids.size === 0) {
        this.symbolSubscribers.delete(key);
      }
    });
  }

  subscribe(params: {
    callback: (data: T) => void;
    onDelivery?: (source: StreamUpdateSource) => void;
    onError?: (error: Error) => void;
    throttleMs?: number;
    symbols?: string[];
    providerId?: PerpsProviderType;
    // Fee-rates subscription pricing inputs (feeRates channel only).
    orderType?: OrderType;
    amount?: string;
  }): () => void {
    const id = Math.random().toString(36);

    const subscription: StreamSubscription<T> = {
      id,
      ...params,
      hasReceivedFirstFreshUpdate: false,
    };
    this.subscribers.set(id, subscription);
    this.indexSubscriptionSymbols(subscription);

    // Give immediate cached data if available
    const cached = this.getCachedDataForSubscription(params);
    if (cached != null) {
      params.callback(cached);
      params.onDelivery?.('cache');
      // Cached data renders immediately but must not consume the first fresh
      // update exemption. The first live snapshot should also bypass throttling.
    }

    if (this.streamError) params.onError?.(this.streamError);
    this.#lifecycle?.onSubscribe?.();

    // Ensure WebSocket connected
    this.connect();

    // Return unsubscribe function
    return () => {
      const sub = this.subscribers.get(id);
      if (sub?.timer) {
        clearTimeout(sub.timer);
        sub.timer = undefined;
      }
      this.deindexSubscriptionSymbols(sub);
      this.subscribers.delete(id);

      // Disconnect if no subscribers
      if (this.subscribers.size === 0) {
        this.disconnect();
      }
    };
  }

  protected connect() {
    // Override in subclasses
  }

  /**
   * Schedule a deferred connect() retry with safety checks.
   * Aborts if no subscribers remain or max retries exceeded.
   */
  protected deferConnect(delayMs: number): void {
    if (this.subscribers.size === 0) {
      this.connectRetryCount = 0;
      return;
    }

    if (this.connectRetryCount >= StreamChannel.MAX_CONNECT_RETRIES) {
      DevLogger.log(
        `${this.constructor.name}: Max connect retries exceeded (${StreamChannel.MAX_CONNECT_RETRIES}), giving up`,
      );
      this.connectRetryCount = 0;
      return;
    }

    this.connectRetryCount++;
    if (this.deferConnectTimer) {
      clearTimeout(this.deferConnectTimer);
    }
    this.deferConnectTimer = setTimeout(() => {
      this.deferConnectTimer = null;
      this.connect();
    }, delayMs);
  }

  /**
   * Common initialization guard for connect().
   * Returns true if the channel is ready to connect, false if deferred.
   * Resets connectRetryCount on success.
   *
   * When the connection manager is actively connecting, awaits the connection
   * promise and retries connect() once resolved, instead of blind 200ms polling.
   */
  protected ensureReady(): boolean {
    if (Engine.context.PerpsController.isCurrentlyReinitializing()) {
      this.deferConnect(PERPS_CONSTANTS.ReconnectionCleanupDelayMs);
      return false;
    }
    const connState = PerpsConnectionManager.getConnectionState();
    if (!connState.isInitialized) {
      // If actively connecting, await the connection promise instead of polling
      if (connState.isConnecting) {
        DevLogger.log(
          `${this.constructor.name}: ensureReady: awaiting active connection`,
        );
        this.awaitConnectionThenConnect();
        return false;
      }
      this.deferConnect(PERPS_CONSTANTS.ConnectRetryDelayMs);
      return false;
    }
    this.connectRetryCount = 0;
    return true;
  }

  /**
   * Await the PerpsConnectionManager connection promise, then retry connect().
   * This replaces blind 200ms polling when we know a connection is in progress.
   */
  private awaitConnectionThenConnect(): void {
    // Prevent duplicate awaits — only one outstanding wait at a time
    if (this.deferConnectTimer) {
      return;
    }
    // Use a sentinel timer value to signal that we're waiting on the promise
    // This prevents deferConnect from also scheduling a parallel timer
    const noop = () => {
      /* sentinel timer */
    };
    const sentinel = setTimeout(noop, 0);
    this.deferConnectTimer = sentinel;

    PerpsConnectionManager.waitForConnection()
      .then(() => {
        // Only clear if our sentinel is still the active timer; a disconnect()
        // followed by a new subscribe() may have replaced it with a real timer.
        if (this.deferConnectTimer === sentinel) {
          this.deferConnectTimer = null;
        }
        if (this.subscribers.size > 0) {
          this.connect();
        }
      })
      .catch(() => {
        if (this.deferConnectTimer === sentinel) {
          this.deferConnectTimer = null;
        }
        // Connection failed — fall back to normal defer polling
        if (this.subscribers.size > 0) {
          DevLogger.log(
            `${this.constructor.name}: awaitConnectionThenConnect: connection failed, falling back to polling`,
          );
          this.deferConnect(PERPS_CONSTANTS.ConnectRetryDelayMs);
        }
      });
  }

  /**
   * Reconnect the channel after WebSocket reconnection
   * Clears dead subscription and re-establishes if there are active subscribers
   */
  public reconnect() {
    this.disconnect();
    // Re-establish connection if there are active subscribers
    if (this.subscribers.size > 0) {
      this.connect();
    }
  }

  public disconnect() {
    this.invalidateSubscriptionContext();
    this.#lifecycle?.onDisconnect?.();
    this.connectRetryCount = 0;
    if (this.deferConnectTimer) {
      clearTimeout(this.deferConnectTimer);
      this.deferConnectTimer = null;
    }
    // This prevents orphaned timers from continuing to run after disconnect
    this.subscribers.forEach((subscriber) => {
      if (subscriber.timer) {
        clearTimeout(subscriber.timer);
        subscriber.timer = undefined;
      }
      subscriber.pendingUpdate = undefined;
      subscriber.hasReceivedFirstFreshUpdate = false;
    });

    if (this.wsSubscription) {
      this.wsSubscription();
      this.wsSubscription = null;
    }
    this.accountAddress = null;
    // End any first-data trace still open (disconnected before first data), so
    // it isn't left running until the 5-minute auto-clean as a bogus long span.
    this.endOpenFirstDataTrace();
    this.wsConnectionStartTime = null;
  }

  /**
   * End a first-data ("time to first ...") trace left open at disconnect.
   * No-op in the base; channels that start such a trace override this.
   */
  protected endOpenFirstDataTrace(): void {
    // Overridden by channels with a first-data trace.
  }

  /**
   * Pause emission of updates to subscribers
   * WebSocket connection stays alive and continues receiving data
   * Used during batch operations to prevent UI re-renders from stale data
   */
  public pause(): void {
    this.pauseCount += 1;
  }

  /**
   * Resume emission of updates to subscribers.
   * Each pause() call must be matched by exactly one resume(). Emission
   * resumes only when all callers have released their pause.
   *
   * Updates that arrived while paused were cached but never delivered, so the
   * last one is flushed here. Without it a batch operation that settles during
   * the pause — cancelling every order, closing every position — leaves the UI
   * rendering rows the venue has already removed until some later unrelated
   * tick, which is stale state the user can act on.
   */
  public resume(): void {
    if (this.pauseCount === 0) {
      // Unmatched resume — nothing was held, so there is nothing to flush.
      return;
    }

    this.pauseCount -= 1;
    if (this.pauseCount > 0) {
      return;
    }

    if (!this.hasSuppressedDelivery) {
      return;
    }
    this.hasSuppressedDelivery = false;

    const latest = this.getCachedData();
    if (latest === null || latest === undefined) {
      return;
    }

    // The latest snapshot supersedes updates queued before the pause. Cancel
    // their timers so older data cannot follow the immediate cache replay.
    this.subscribers.forEach((subscriber) => {
      if (subscriber.timer) {
        clearTimeout(subscriber.timer);
        subscriber.timer = undefined;
      }
      subscriber.pendingUpdate = undefined;
    });
    // Replaying a snapshot is not a successful post-error provider update.
    this.notifySubscribers(latest, 'cache');
  }

  protected getCachedData(): T | null {
    // Override in subclasses to return null for no cache, or actual data
    return null;
  }

  /**
   * Return the cache payload used to hydrate a new subscriber.
   * Symbol-aware channels can override this to avoid materializing data the
   * subscriber did not request.
   */
  protected getCachedDataForSubscription(
    params: Pick<StreamSubscription<T>, 'symbols'>,
  ): T | null {
    return this.getCachedData();
  }

  public seedCache(key: string, data: T): void {
    this.cache.set(key, data);
  }

  public setAccountContext(address: string | null): void {
    this.accountAddress = address;
    this.cacheAccountAddress = address;
  }

  protected isAccountContextCurrent(): boolean {
    if (this.cacheAccountAddress === null) {
      return false;
    }
    const currentAddress =
      getEvmAccountFromSelectedAccountGroup()?.address?.toLowerCase() ?? null;
    return (
      currentAddress !== null &&
      this.cacheAccountAddress.toLowerCase() === currentAddress
    );
  }

  public publish(data: T, source: StreamUpdateSource = 'fresh'): void {
    this.notifySubscribers(data, source);
  }

  /**
   * Drop a provider's recorded stream error after a fresh delivery proves it
   * recovered, falling back to any other provider's retained failure.
   */
  protected clearProviderError(sourceProviderId?: PerpsProviderType): void {
    this.providerErrors.delete(sourceProviderId ?? 'default');
    this.streamError = this.providerErrors.values().next().value ?? null;
  }

  protected notifyError(
    error: Error,
    sourceProviderId?: PerpsProviderType,
    symbolKey?: string,
  ): void {
    this.providerErrors.set(sourceProviderId ?? 'default', error);
    this.streamError = error;
    this.endOpenFirstDataTrace();
    // A symbol-scoped error reaches only the subscribers indexed under that
    // venue-symbol key, as data does through notifySubscribersForSymbols.
    const scopedIds =
      symbolKey === undefined
        ? undefined
        : this.symbolSubscribers.get(symbolKey);
    // A queued delivery can contain healthy-provider data. Keep its throttle
    // order; hooks read getError() so delivery cannot erase the provider error.
    for (const subscriber of this.subscribers.values()) {
      if (symbolKey === undefined || scopedIds?.has(subscriber.id)) {
        subscriber.onError?.(error);
      }
    }
  }

  /** Drop every recorded stream error, so subscribe() has nothing to replay. */
  protected clearErrors(): void {
    this.providerErrors.clear();
    this.streamError = null;
  }

  public clearCache(): void {
    this.clearErrors();
    this.invalidateSubscriptionContext();
    // End any first-data trace still open, so clearing the cache before first
    // data doesn't leave a span running until the 5-minute auto-clean.
    this.endOpenFirstDataTrace();
    // Disconnect the old WebSocket subscription to stop receiving old account data
    if (this.wsSubscription) {
      this.disconnect();
    }

    // Reset account context immediately
    this.accountAddress = null;
    this.cacheAccountAddress = null;
    this.wsConnectionStartTime = null;
    this.lastDeliveredAt = null;

    // Clear the cache
    this.cache.clear();
    this.#lifecycle?.onClear?.();

    this.notifyClearedSubscribers();
  }

  protected notifyClearedSubscribers(): void {
    this.deliveryRevision += 1;
    this.lastDeliveredAt = null;
    for (const subscriber of this.subscribers.values()) {
      if (subscriber.timer) {
        clearTimeout(subscriber.timer);
        subscriber.timer = undefined;
      }
      subscriber.pendingUpdate = undefined;
      subscriber.hasReceivedFirstFreshUpdate = false;
      subscriber.callback(this.getClearedData());
      subscriber.onDelivery?.('cleared');
    }
  }

  /**
   * Guards an onReset callback: checks that the subscription context is still
   * current, clears cached data via `clear()`, and notifies subscribers.
   * Channels that need extra cleanup (e.g. setting a field to null) pass it in
   * the `clear` callback.
   */
  protected resetForNewContext(
    context: { generation: number; address: string | null },
    clear: () => void,
  ): void {
    if (!this.isSubscriptionContextCurrent(context)) return;
    clear();
    this.notifyClearedSubscribers();
  }

  protected abstract getClearedData(): T;

  public abstract getSnapshot(): T | null;
}

// Specific channel for prices
class PriceStreamChannel extends StreamChannel<Record<string, PriceUpdate>> {
  private readonly symbols = new Set<string>();
  private prewarmUnsubscribe?: () => void;
  private actualPriceUnsubscribe?: () => void;
  private firstDataTraceId?: string;
  private deliveryToken = 0;

  protected endOpenFirstDataTrace(): void {
    if (this.firstDataTraceId) {
      endTrace({
        name: TraceName.PerpsWebSocketFirstPrice,
        id: this.firstDataTraceId,
        data: {
          ...getCapturedLoadingSessionTraceData(this.firstDataTraceId),
          success: false,
          reason: 'disconnected',
        },
      });
      clearCapturedLoadingSessionTraceData(this.firstDataTraceId);
      this.firstDataTraceId = undefined;
    }
  }

  private finishFirstDataTrace(): void {
    const traceId = this.firstDataTraceId;
    if (this.wsConnectionStartTime === null || !traceId) {
      return;
    }

    const firstDataDuration = performance.now() - this.wsConnectionStartTime;
    DevLogger.log(
      `${PERFORMANCE_CONFIG.LoggingMarkers.WebsocketPerformance} PerpsWS: First price data received`,
      { duration: `${firstDataDuration.toFixed(0)}ms` },
    );
    endTrace({
      name: TraceName.PerpsWebSocketFirstPrice,
      id: traceId,
      data: {
        ...getCapturedLoadingSessionTraceData(traceId),
        success: true,
        duration: firstDataDuration,
      },
    });
    this.wsConnectionStartTime = null;
    clearCapturedLoadingSessionTraceData(traceId);
    this.firstDataTraceId = undefined;
  }

  private allMarketSymbols: string[] = [];
  // Unique ID per prewarm cycle to detect stale promises and prevent subscription leaks
  private prewarmCycleId: number = 0;
  // Override cache to store individual PriceUpdate objects
  protected priceCache = new Map<string, PriceUpdate>();

  /**
   * Stamps a raw price update with the receive time and applies
   * backward-compatible defaults. Every controller field is forwarded, so a
   * field the controller adds reaches subscribers without a change here.
   *
   * Backward-compatible default for `isTradable`: pre-8.3.0 streams don't
   * emit the field, so treat absence as tradable to avoid breaking existing
   * market display.
   */
  private toPriceUpdate(update: PriceUpdate): PriceUpdate {
    return {
      // Preserve every controller field, including the venue stamp used by lookups.
      ...update,
      timestamp: Date.now(),
      isTradable: update.isTradable ?? true,
    };
  }

  private deliverPriceUpdates(updates: PriceUpdate[]) {
    // Update cache and build price map. Cache and dispatch keys are
    // composite `(providerId, symbol)` keys so updates for the same symbol
    // from two venues no longer overwrite each other (TAT-4407). Direct
    // mode updates carry no providerId and keep the bare-symbol key.
    const priceMap: Record<string, PriceUpdate> = {};
    const changedKeys = new Set<string>();
    const defaultProvider = getRoutingDefaultProvider();
    updates.forEach((update) => {
      const priceUpdate = this.toPriceUpdate(update);
      const cacheKey = buildVenueSymbolKey(update.symbol, update.providerId);
      this.priceCache.set(cacheKey, priceUpdate);
      priceMap[cacheKey] = priceUpdate;
      changedKeys.add(cacheKey);
      if (!update.providerId) {
        changedKeys.add(buildVenueSymbolKey(update.symbol, defaultProvider));
      }
      // Subscribers that name no venue follow the active/default venue:
      // they are indexed under the bare symbol, so the default venue's
      // tick (and any direct-mode tick) also dispatches there.
      if (!update.providerId || update.providerId === defaultProvider) {
        changedKeys.add(update.symbol);
      }
    });

    // Scope dispatch to subscribers registered for the symbols in this tick.
    if (this.subscribers.size) {
      this.notifySubscribersForSymbols(priceMap, changedKeys);
    }
  }

  protected connect() {
    if (this.wsSubscription) {
      return;
    }

    if (!this.ensureReady()) return;

    // If we have a prewarm subscription, we're already subscribed to all markets
    // No need to create another subscription
    if (this.prewarmUnsubscribe) {
      // subscribe() already delivered any cached value. The next notification
      // must come from the live prewarm stream so it keeps the first-live bypass.
      return;
    }

    // Collect all unique symbols from subscribers
    const allSymbols = Array.from(this.symbols);

    DevLogger.log(
      `PriceStreamChannel: allSymbols len=`,
      allSymbols.length,
      allSymbols,
    );

    if (allSymbols.length === 0) {
      return;
    }

    // Start trace for first price measurement (before subscription)
    this.firstDataTraceId = uuidv4();
    trace({
      name: TraceName.PerpsWebSocketFirstPrice,
      id: this.firstDataTraceId,
      op: TraceOperation.PerpsOperation,
      tags: buildPerpsCufStartTags(),
      data: captureLoadingSessionTraceData(this.firstDataTraceId),
    });
    this.wsConnectionStartTime = performance.now();
    const loadingIdentity = getCurrentPerpsLoadingSessionIdentity();
    const subscriptionContext = this.getSubscriptionContext();
    const deliveryToken = ++this.deliveryToken;

    const registrationKey = getPriceRegistrationKey({ symbols: allSymbols });
    this.wsSubscription = Engine.context.PerpsController.subscribeToPrices({
      symbols: allSymbols,
      callback: (updates: PriceUpdate[]) => {
        claimPriceRows(registrationKey, updates);
        if (
          deliveryToken !== this.deliveryToken ||
          !this.isSubscriptionGenerationCurrent(subscriptionContext)
        ) {
          return;
        }
        recordPerpsLoadingSessionValuesReady(
          'prices',
          'fresh_socket',
          updates.length,
          {},
          loadingIdentity,
          PerpsConnectionManager.getConnectionGeneration(),
        );
        // Track first price data from WebSocket (only once per connection)
        this.finishFirstDataTrace();

        this.deliverPriceUpdates(updates);
      },
    });
  }

  protected getCachedData(): Record<string, PriceUpdate> | null {
    if (this.priceCache.size === 0) return null;
    const cached: Record<string, PriceUpdate> = {};
    this.priceCache.forEach((value, key) => {
      cached[key] = value;
    });
    return cached;
  }

  protected getCachedDataForSubscription(
    params: Pick<
      StreamSubscription<Record<string, PriceUpdate>>,
      'symbols' | 'providerId'
    >,
  ): Record<string, PriceUpdate> | null {
    if (!params.symbols) {
      return this.getCachedData();
    }

    const cached: Record<string, PriceUpdate> = {};
    params.symbols.forEach((symbol) => {
      const price = this.getSnapshotForSymbol(symbol, params.providerId);
      if (price) {
        // Report under the bare symbol so consumers keep their existing shape.
        cached[symbol] = price;
      }
    });
    return Object.keys(cached).length > 0 ? cached : null;
  }

  protected getClearedData(): Record<string, PriceUpdate> {
    return {};
  }

  public getSnapshot(): Record<string, PriceUpdate> | null {
    return this.getCachedData();
  }

  /**
   * Latest cached update for one symbol, optionally scoped to a venue
   * (TAT-4407). A subscriber that gives no venue gets the default venue's row
   * when both venues report the symbol, so existing callers keep working.
   * Unlike `getSnapshot()` this does not clone the whole price map, so it is
   * safe to call during render.
   */
  public getSnapshotForSymbol(
    symbol: string,
    providerId?: PerpsProviderType,
  ): PriceUpdate | null {
    const venuePrice = this.priceCache.get(
      buildVenueSymbolKey(symbol, providerId),
    );
    if (venuePrice) {
      return venuePrice;
    }
    if (providerId && providerId !== getRoutingDefaultProvider()) return null;
    const bare = this.priceCache.get(symbol);
    if (bare) {
      return bare;
    }
    if (providerId) return null;
    // Aggregated mode with both venues stamped and no bare row: prefer the
    // default venue.
    return (
      this.priceCache.get(
        buildVenueSymbolKey(symbol, getRoutingDefaultProvider()),
      ) ?? null
    );
  }

  public clearCache(): void {
    // Clear the price-specific cache
    this.priceCache.clear();
    // Cleanup pre-warm subscription
    this.cleanupPrewarm();
    // Call parent clearCache
    super.clearCache();
  }

  public reconnect(): void {
    const shouldRestorePrewarm = Boolean(this.prewarmUnsubscribe);

    if (shouldRestorePrewarm) {
      this.cleanupPrewarm();
    }

    super.reconnect();

    if (shouldRestorePrewarm) {
      this.prewarm().catch((error) => {
        Logger.error(ensureError(error, 'PriceStreamChannel.reconnect'), {
          context: 'PriceStreamChannel.reconnect',
        });
      });
    }
  }

  subscribeToSymbols(params: {
    symbols: string[];
    /**
     * Venue the prices must come from (TAT-4407). Without one the default
     * venue's row is delivered, which keeps existing callers working.
     */
    providerId?: PerpsProviderType;
    callback: (prices: Record<string, PriceUpdate>) => void;
    throttleMs?: number;
  }): () => void {
    // Track symbols for filtering
    params.symbols.forEach((s) => {
      this.symbols.add(s);
    });

    // Ensure connection is established (allMids provides all symbols)
    // No need to reconnect when new symbols are added since allMids
    // already provides prices for all markets
    if (!this.wsSubscription && !this.prewarmUnsubscribe) {
      this.connect();
    }

    return this.subscribe({
      // Registering symbols lets the channel scope dispatch to only the
      // subscribers interested in the symbols present in a given tick.
      symbols: params.symbols,
      providerId: params.providerId,
      callback: (allPrices) => {
        // Filter to only requested symbols. The payload is keyed by composite
        // `(providerId, symbol)` cache keys (TAT-4407), so resolve each
        // requested symbol from the subscriber's venue — or the default venue
        // for untagged subscribers — before delivering the bare-symbol shape.
        const filtered: Record<string, PriceUpdate> = {};
        params.symbols.forEach((symbol) => {
          const price =
            allPrices?.[buildVenueSymbolKey(symbol, params.providerId)] ??
            allPrices?.[symbol] ??
            (!params.providerId
              ? allPrices?.[
                  buildVenueSymbolKey(symbol, getRoutingDefaultProvider())
                ]
              : undefined);
          if (price) {
            filtered[symbol] = price;
          }
        });
        params.callback(filtered);
      },
      throttleMs: params.throttleMs,
    });
  }

  /**
   * Pre-warm the channel by subscribing to all market prices
   * This keeps a single WebSocket connection alive with all price updates
   * Non-blocking: Returns immediately while market fetch happens in background
   * @returns Cleanup function to call when leaving Perps environment
   */
  public async prewarm(): Promise<() => void> {
    if (this.prewarmUnsubscribe) {
      DevLogger.log('PriceStreamChannel: Already pre-warmed');
      return this.prewarmUnsubscribe;
    }

    const controller = Engine.context.PerpsController;
    if (!controller) return () => undefined;

    // Increment cycle ID to detect stale promises from previous prewarm cycles
    // This prevents subscription leaks when user navigates: Perps → away → back quickly
    this.prewarmCycleId++;
    const currentCycleId = this.prewarmCycleId;

    // Start market fetch in background (non-blocking)
    // We need the symbols to register subscribers, but we can return immediately
    controller
      .getMarkets({
        useTerminalApi: true,
      })
      .then((markets) => {
        // If this promise is from a stale cycle, don't set up subscription
        // This prevents leaks when prewarm is called multiple times rapidly
        if (currentCycleId !== this.prewarmCycleId) {
          DevLogger.log('PriceStreamChannel: Skipping stale prewarm cycle', {
            currentCycleId,
            activeCycleId: this.prewarmCycleId,
          });
          return;
        }

        // If already cleaned up, don't set up subscription
        if (this.prewarmUnsubscribe === undefined) {
          return;
        }

        this.allMarketSymbols = markets.map((market) => market.name);

        DevLogger.log(
          'PriceStreamChannel: Pre-warming with all market symbols',
          {
            symbolCount: this.allMarketSymbols.length,
            symbols: this.allMarketSymbols.slice(0, 10),
          },
        );

        if (this.wsSubscription) {
          this.disconnect();
        }

        // End any first-price span still open from a prior connect()/prewarm
        // before overwriting the trace id, or that span is orphaned and ships
        // bogus first-data telemetry.
        this.endOpenFirstDataTrace();
        // Start trace for first price measurement (prewarm is the usual
        // price subscription path; connect() covers the no-prewarm case)
        this.firstDataTraceId = uuidv4();
        trace({
          name: TraceName.PerpsWebSocketFirstPrice,
          id: this.firstDataTraceId,
          op: TraceOperation.PerpsOperation,
          tags: buildPerpsCufStartTags(),
          data: captureLoadingSessionTraceData(this.firstDataTraceId),
        });
        this.wsConnectionStartTime = performance.now();
        const loadingIdentity = getCurrentPerpsLoadingSessionIdentity();
        const subscriptionContext = this.getSubscriptionContext();
        const deliveryToken = ++this.deliveryToken;

        // WARNING: Do NOT set includeMarketData: true here. It triggers
        // per-symbol activeAssetCtx subscriptions (N symbols × N DEXs = N²
        // WebSocket connections). assetCtxs (1 per DEX) is always established
        // by the subscription service regardless of this flag.
        const registrationKey = getPriceRegistrationKey({
          symbols: this.allMarketSymbols,
          includeMarketData: false,
        });
        const unsub = controller.subscribeToPrices({
          symbols: this.allMarketSymbols,
          includeMarketData: false,
          callback: (updates: PriceUpdate[]) => {
            claimPriceRows(registrationKey, updates);
            if (
              deliveryToken !== this.deliveryToken ||
              !this.isSubscriptionGenerationCurrent(subscriptionContext)
            ) {
              return;
            }
            recordPerpsLoadingSessionValuesReady(
              'prices',
              'fresh_socket',
              updates.length,
              {},
              loadingIdentity,
              PerpsConnectionManager.getConnectionGeneration(),
            );
            // Track first price data from WebSocket (only once per prewarm)
            this.finishFirstDataTrace();

            this.deliverPriceUpdates(updates);
          },
        });

        // Store the actual unsubscribe function
        this.actualPriceUnsubscribe = unsub;

        if (this.wsSubscription) {
          this.wsSubscription();
          this.wsSubscription = null;
        }
      })
      .catch((error) => {
        Logger.error(
          ensureError(error, 'PriceStreamChannel.prewarm.backgroundFetch'),
          {
            context: 'PriceStreamChannel.prewarm.backgroundFetch',
          },
        );
        // Reset state so subsequent prewarm/connect calls can recover
        this.prewarmUnsubscribe = undefined;
        this.allMarketSymbols = [];
        // Reconnect waiting subscribers that were skipped because prewarm was pending
        if (this.subscribers.size > 0) {
          this.connect();
        }
      });

    // Return cleanup function immediately (before markets load)
    this.prewarmUnsubscribe = () => {
      DevLogger.log('PriceStreamChannel: Cleaning up prewarm subscription');
      this.cleanupPrewarm();
    };

    return this.prewarmUnsubscribe;
  }

  /**
   * Cleanup pre-warm subscription
   */
  public cleanupPrewarm(): void {
    this.deliveryToken += 1;
    this.invalidateSubscriptionContext();
    // Prewarm starts the first-price trace; end it here too so a soft reconnect
    // (preserveCaches: true skips clearCache) doesn't leave it open to be
    // overwritten by the next prewarm.
    this.endOpenFirstDataTrace();
    if (this.actualPriceUnsubscribe) {
      this.actualPriceUnsubscribe();
      this.actualPriceUnsubscribe = undefined;
    }
    this.prewarmUnsubscribe = undefined;
    this.allMarketSymbols = [];
  }
}

// Specific channel for orders (null = cleared on account switch; hooks show skeleton until next update)
class OrderStreamChannel extends StreamChannel<Order[] | null> {
  private prewarmUnsubscribe?: () => void;
  private firstDataTraceId?: string;

  protected endOpenFirstDataTrace(): void {
    if (this.firstDataTraceId) {
      endTrace({
        name: TraceName.PerpsWebSocketFirstOrders,
        id: this.firstDataTraceId,
        data: {
          ...getCapturedLoadingSessionTraceData(this.firstDataTraceId),
          success: false,
          reason: 'disconnected',
        },
      });
      clearCapturedLoadingSessionTraceData(this.firstDataTraceId);
      this.firstDataTraceId = undefined;
    }
  }

  protected connect() {
    if (this.wsSubscription) return;

    if (!this.ensureReady()) return;

    // Start trace for first data measurement (before subscription)
    this.firstDataTraceId = uuidv4();
    trace({
      name: TraceName.PerpsWebSocketFirstOrders,
      id: this.firstDataTraceId,
      op: TraceOperation.PerpsOperation,
      data: captureLoadingSessionTraceData(this.firstDataTraceId),
    });

    // Track WebSocket connection start time for duration calculation
    this.wsConnectionStartTime = performance.now();
    const loadingIdentity = getCurrentPerpsLoadingSessionIdentity();
    const subscriptionContext = this.getSubscriptionContext();

    this.wsSubscription = Engine.context.PerpsController.subscribeToOrders({
      onReset: () => {
        this.resetForNewContext(subscriptionContext, () => {
          this.cache.set('orders', this.getClearedData());
        });
      },
      onError: (error: Error, sourceProviderId?: PerpsProviderType) => {
        if (this.isSubscriptionContextCurrent(subscriptionContext))
          this.notifyError(error, sourceProviderId);
      },
      callback: (orders: Order[], sourceProviderId?: PerpsProviderType) => {
        if (!this.isSubscriptionContextCurrent(subscriptionContext)) {
          return;
        }
        this.accountAddress = subscriptionContext.address;
        this.cacheAccountAddress = subscriptionContext.address;

        // Track first order data from WebSocket (only once per connection)
        if (this.wsConnectionStartTime !== null && this.firstDataTraceId) {
          const firstDataDuration =
            performance.now() - this.wsConnectionStartTime;

          // Log WebSocket performance measurement
          DevLogger.log(
            `${PERFORMANCE_CONFIG.LoggingMarkers.WebsocketPerformance} PerpsWS: First order data received`,
            {
              duration: `${firstDataDuration.toFixed(0)}ms`,
            },
          );

          // End trace with accurate duration
          endTrace({
            name: TraceName.PerpsWebSocketFirstOrders,
            id: this.firstDataTraceId,
            data: {
              ...getCapturedLoadingSessionTraceData(this.firstDataTraceId),
              success: true,
              duration: firstDataDuration,
            },
          });

          this.wsConnectionStartTime = null;
          clearCapturedLoadingSessionTraceData(this.firstDataTraceId);
          this.firstDataTraceId = undefined;
        }

        recordPerpsLoadingSessionValuesReady(
          'orders',
          'fresh_socket',
          orders.length,
          {},
          loadingIdentity,
          PerpsConnectionManager.getConnectionGeneration(),
        );
        this.cache.set('orders', orders);
        this.notifySubscribers(orders, 'fresh', sourceProviderId);
        // Orders confirmed in the live stream — close pending cancel / limit
        // order-render CUF spans at this delivery instant. The boundary is
        // stream confirmation (the order is now present/absent in live orders
        // data), which the always-on prewarm subscription keeps observable even
        // though the submitting surface (the order form, a confirmations modal)
        // does not itself subscribe to orders; the initiating screen under that
        // modal (Market Details / positions / home) does subscribe, so the
        // flush-on-confirm renders it there at the same instant. Deliberately
        // NOT gated on a real subscriber: the order form path has none of its
        // own, so gating would time out a genuine confirmation.
        // Skip while paused: notifySubscribers delivered nothing.
        if (this.pauseCount === 0) {
          handlePerpsCufOrdersDelivered(orders, () =>
            this.flushThrottledDeliveries(),
          );
        }
        this.triggerPersist();
      },
    });
  }

  protected getCachedData() {
    const cached = this.cache.get('orders');
    if (cached !== undefined) {
      return this.isAccountContextCurrent() ? cached : null;
    }
    const preloaded = getPreloadedData<Order[]>('cachedOrders');
    return preloaded;
  }

  protected getClearedData(): Order[] | null {
    return null;
  }

  public getSnapshot() {
    return this.isAccountContextCurrent()
      ? (this.cache.get('orders') ?? null)
      : null;
  }

  /**
   * Apply optimistic price and/or size updates to an open order before the
   * venue confirms the edit. WebSocket delivery reconciles the cache afterward.
   * @param providerId - Venue the order rests on (TAT-4407): even if both
   * venues use the same order id, only that venue's order is edited.
   */
  public updateOrderOptimistic(
    orderId: string,
    edit: { limitPrice?: string; size?: string },
    providerId?: PerpsProviderType,
  ): void {
    const { limitPrice, size } = edit;
    if (limitPrice === undefined && size === undefined) {
      return;
    }

    const cachedOrders = this.cache.get('orders');
    if (!cachedOrders) {
      DevLogger.log(
        'OrderStreamChannel: Cannot apply optimistic update - no cached orders',
      );
      return;
    }

    const orderIndex = cachedOrders.findIndex(
      (order) =>
        order.orderId === orderId &&
        rowMatchesVenue(order.providerId, providerId),
    );
    if (orderIndex === -1) {
      DevLogger.log(
        `OrderStreamChannel: Cannot apply optimistic update - order not found for ${orderId}`,
      );
      return;
    }

    const updatedOrders = cachedOrders.map((order, index) => {
      if (index !== orderIndex) {
        return order;
      }

      return {
        ...order,
        ...(limitPrice !== undefined ? { price: limitPrice } : {}),
        ...(size !== undefined
          ? { size, originalSize: size, remainingSize: size }
          : {}),
      };
    });

    DevLogger.log('OrderStreamChannel: Applying optimistic order edit', {
      orderId,
      providerId,
      limitPrice,
      size,
    });

    this.cache.set('orders', updatedOrders);
    // Notify UI subscribers only — do NOT call handlePerpsCufOrdersDelivered.
    // The WS delivery path (:994) ends PerpsEditOrder spans; optimistic paint
    // must not, or CUF would measure local cache updates instead of venue confirmation.
    this.notifySubscribers(updatedOrders, 'optimistic');
  }

  /**
   * Pre-warm the channel by creating a persistent subscription
   * This keeps the WebSocket connection alive and caches data continuously
   * @returns Cleanup function to call when leaving Perps environment
   */
  public prewarm(): () => void {
    if (this.prewarmUnsubscribe) {
      DevLogger.log('OrderStreamChannel: Already pre-warmed');
      return this.prewarmUnsubscribe;
    }

    // Create a real subscription with no-op callback to keep connection alive
    this.prewarmUnsubscribe = this.subscribe({
      callback: () => {
        // No-op callback - just keeps the connection alive for caching
      },
      throttleMs: 0, // No throttle for pre-warm
    });

    // Return cleanup function that clears internal state
    return () => {
      DevLogger.log('OrderStreamChannel: Cleaning up prewarm subscription');
      this.cleanupPrewarm();
    };
  }

  /**
   * Cleanup pre-warm subscription
   */
  public cleanupPrewarm(): void {
    if (this.prewarmUnsubscribe) {
      this.prewarmUnsubscribe();
      this.prewarmUnsubscribe = undefined;
    }
  }

  public disconnect() {
    // End (not just drop) any open first-data trace before the base teardown.
    this.endOpenFirstDataTrace();
    super.disconnect();
  }

  public clearCache(): void {
    // Cleanup pre-warm subscription
    this.cleanupPrewarm();
    // End (not just drop) any open first-data trace before the base teardown.
    this.endOpenFirstDataTrace();
    // Call parent clearCache
    super.clearCache();
  }
}

// Specific channel for positions (null = cleared on account switch; hooks show skeleton until next update)
class PositionStreamChannel extends StreamChannel<Position[] | null> {
  private prewarmUnsubscribe?: () => void;
  private firstDataTraceId?: string;

  protected endOpenFirstDataTrace(): void {
    if (this.firstDataTraceId) {
      endTrace({
        name: TraceName.PerpsWebSocketFirstPositions,
        id: this.firstDataTraceId,
        data: {
          ...getCapturedLoadingSessionTraceData(this.firstDataTraceId),
          success: false,
          reason: 'disconnected',
        },
      });
      clearCapturedLoadingSessionTraceData(this.firstDataTraceId);
      this.firstDataTraceId = undefined;
    }
  }

  protected connect() {
    if (this.wsSubscription) return;

    if (!this.ensureReady()) return;

    // Start trace for first data measurement (before subscription)
    this.firstDataTraceId = uuidv4();
    trace({
      name: TraceName.PerpsWebSocketFirstPositions,
      id: this.firstDataTraceId,
      op: TraceOperation.PerpsOperation,
      data: captureLoadingSessionTraceData(this.firstDataTraceId),
    });

    // Track WebSocket connection start time for duration calculation
    this.wsConnectionStartTime = performance.now();
    const loadingIdentity = getCurrentPerpsLoadingSessionIdentity();
    const subscriptionContext = this.getSubscriptionContext();

    this.wsSubscription = Engine.context.PerpsController.subscribeToPositions({
      onReset: () => {
        this.resetForNewContext(subscriptionContext, () => {
          this.cache.set('positions', this.getClearedData());
        });
      },
      callback: (positions: Position[]) => {
        if (!this.isSubscriptionContextCurrent(subscriptionContext)) {
          return;
        }
        this.accountAddress = subscriptionContext.address;
        this.cacheAccountAddress = subscriptionContext.address;

        // Track first position data from WebSocket (only once per connection)
        if (this.wsConnectionStartTime !== null && this.firstDataTraceId) {
          const firstDataDuration =
            performance.now() - this.wsConnectionStartTime;

          // Log WebSocket performance measurement
          DevLogger.log(
            `${PERFORMANCE_CONFIG.LoggingMarkers.WebsocketPerformance} PerpsWS: First position data received`,
            {
              metric: PerpsMeasurementName.PerpsWebsocketFirstPositionData,
              duration: `${firstDataDuration.toFixed(0)}ms`,
            },
          );

          // End trace with accurate duration
          endTrace({
            name: TraceName.PerpsWebSocketFirstPositions,
            id: this.firstDataTraceId,
            data: {
              ...getCapturedLoadingSessionTraceData(this.firstDataTraceId),
              success: true,
              duration: firstDataDuration,
            },
          });

          this.wsConnectionStartTime = null;
          clearCapturedLoadingSessionTraceData(this.firstDataTraceId);
          this.firstDataTraceId = undefined;
        }

        recordPerpsLoadingSessionValuesReady(
          'positions',
          'fresh_socket',
          positions.length,
          {},
          loadingIdentity,
          PerpsConnectionManager.getConnectionGeneration(),
        );
        this.cache.set('positions', positions);
        this.notifySubscribers(positions);
        // Positions just rendered to subscribers — close any pending CUF span
        // (place/close/TPSL/reconnect) at its user-perceived boundary, flushing
        // throttled subscribers first so the span ends at real render time.
        // Skip while paused: notifySubscribers delivered nothing.
        if (this.pauseCount === 0) {
          handlePerpsCufPositionsDelivered(positions, () =>
            this.flushThrottledDeliveries(),
          );
        }
        this.triggerPersist();
      },
    });
  }

  protected getCachedData() {
    const cached = this.cache.get('positions');
    if (cached !== undefined) {
      return this.isAccountContextCurrent() ? cached : null;
    }
    const preloaded = getPreloadedData<Position[]>('cachedPositions');
    return preloaded;
  }

  protected getClearedData(): Position[] | null {
    return null;
  }

  public getSnapshot() {
    return this.isAccountContextCurrent()
      ? (this.cache.get('positions') ?? null)
      : null;
  }

  /**
   * Pre-warm the channel by creating a persistent subscription
   * This keeps the WebSocket connection alive and caches data continuously
   * @returns Cleanup function to call when leaving Perps environment
   */
  public prewarm(): () => void {
    if (this.prewarmUnsubscribe) {
      DevLogger.log('PositionStreamChannel: Already pre-warmed');
      return this.prewarmUnsubscribe;
    }

    // Create a real subscription with no-op callback to keep connection alive
    this.prewarmUnsubscribe = this.subscribe({
      callback: () => {
        // No-op callback - just keeps the connection alive for caching
      },
      throttleMs: 0, // No throttle for pre-warm
    });

    // Return cleanup function that clears internal state
    return () => {
      DevLogger.log('PositionStreamChannel: Cleaning up prewarm subscription');
      this.cleanupPrewarm();
    };
  }

  public disconnect() {
    // End (not just drop) any open first-data trace before the base teardown.
    this.endOpenFirstDataTrace();
    super.disconnect();
  }

  public clearCache(): void {
    // Cleanup pre-warm subscription
    this.cleanupPrewarm();
    // End (not just drop) any open first-data trace before the base teardown.
    this.endOpenFirstDataTrace();
    // Call parent clearCache
    super.clearCache();
  }

  /**
   * Cleanup pre-warm subscription
   */
  public cleanupPrewarm(): void {
    if (this.prewarmUnsubscribe) {
      this.prewarmUnsubscribe();
      this.prewarmUnsubscribe = undefined;
    }
  }

  /**
   * Apply optimistic update for TP/SL prices to a position
   * This immediately updates the UI before WebSocket confirms the change
   * @param coin - The coin/asset symbol
   * @param takeProfitPrice - The new take profit price (undefined to remove)
   * @param stopLossPrice - The new stop loss price (undefined to remove)
   * @param providerId - Venue the position is held on (TAT-4407); the
   * optimistic update is applied only to that venue's position, so a same-
   * symbol position on another venue never shows the edit.
   */
  public updatePositionTPSLOptimistic(
    coin: string,
    takeProfitPrice: string | undefined,
    stopLossPrice: string | undefined,
    providerId?: PerpsProviderType,
  ): void {
    const cachedPositions = this.cache.get('positions');
    if (!cachedPositions) {
      DevLogger.log(
        'PositionStreamChannel: Cannot apply optimistic update - no cached positions',
      );
      return;
    }

    const positionIndex = cachedPositions.findIndex(
      (p) => p.symbol === coin && rowMatchesVenue(p.providerId, providerId),
    );
    if (positionIndex === -1) {
      DevLogger.log(
        `PositionStreamChannel: Cannot apply optimistic update - position not found for ${coin}`,
      );
      return;
    }

    // Create updated positions array with the optimistic TP/SL values
    const updatedPositions = cachedPositions.map((position, index) => {
      if (index === positionIndex) {
        return {
          ...position,
          takeProfitPrice,
          stopLossPrice,
          // takeProfitCount / stopLossCount stay the controller's until the
          // next stream push: one optimistic price says nothing about how
          // many trigger legs the position has.
        };
      }
      return position;
    });

    DevLogger.log('PositionStreamChannel: Applying optimistic TP/SL update', {
      coin,
      providerId,
      takeProfitPrice,
      stopLossPrice,
    });

    // Update cache and notify subscribers immediately
    this.cache.set('positions', updatedPositions);
    this.notifySubscribers(updatedPositions, 'optimistic');
  }
}

// Specific channel for fills
class FillStreamChannel extends StreamChannel<OrderFill[]> {
  private prewarmUnsubscribe?: () => void;

  protected connect() {
    if (this.wsSubscription) return;

    if (!this.ensureReady()) return;

    const subscriptionContext = this.getSubscriptionContext();

    this.wsSubscription = Engine.context.PerpsController.subscribeToOrderFills({
      onReset: () => {
        this.resetForNewContext(subscriptionContext, () => {
          // A reset invalidates history; only a replacement update can confirm it is empty.
          this.cache.delete('fills');
        });
      },
      onError: (error: Error, sourceProviderId?: PerpsProviderType) => {
        if (this.isSubscriptionContextCurrent(subscriptionContext))
          this.notifyError(error, sourceProviderId);
      },
      callback: (
        fills: OrderFill[],
        isSnapshot?: boolean,
        sourceProviderId?: PerpsProviderType,
      ) => {
        if (!this.isSubscriptionContextCurrent(subscriptionContext)) {
          return;
        }
        this.accountAddress = subscriptionContext.address;
        this.cacheAccountAddress = subscriptionContext.address;

        const incoming = sourceProviderId
          ? fills.map((fill) => ({ ...fill, providerId: sourceProviderId }))
          : fills;
        const existing = this.cache.get('fills') ?? [];
        let updated: OrderFill[];
        if (isSnapshot) {
          // A provider snapshot replaces only that provider's history.
          // Callbacks without a source retain the legacy full-snapshot contract.
          const retained = sourceProviderId
            ? existing.filter((fill) => fill.providerId !== sourceProviderId)
            : [];
          updated = [...incoming, ...retained]
            .sort((a, b) => b.timestamp - a.timestamp)
            .slice(0, 100);
        } else {
          // Streaming: prepend new fills to existing (newest first)
          // New fills go at the beginning since they're most recent
          updated = [...incoming, ...existing].slice(0, 100);
        }
        this.cache.set('fills', updated);
        this.notifySubscribers(updated, 'fresh', sourceProviderId);
      },
    });
  }

  protected getCachedData() {
    const cached = this.cache.get('fills');
    if (cached === undefined) {
      return [];
    }
    return this.isAccountContextCurrent() ? cached : null;
  }

  protected getClearedData(): OrderFill[] {
    return [];
  }

  public getSnapshot(): OrderFill[] | null {
    return this.isAccountContextCurrent()
      ? (this.cache.get('fills') ?? null)
      : null;
  }

  /**
   * Pre-warm the channel by creating a persistent subscription
   * This keeps the WebSocket connection alive and caches fills data continuously
   * @returns Cleanup function to call when leaving Perps environment
   */
  public prewarm(): () => void {
    if (this.prewarmUnsubscribe) {
      DevLogger.log('FillStreamChannel: Already pre-warmed');
      return this.prewarmUnsubscribe;
    }

    // Create a real subscription with no-op callback to keep connection alive
    this.prewarmUnsubscribe = this.subscribe({
      callback: () => {
        // No-op callback - just keeps the connection alive for caching
      },
      throttleMs: 0, // No throttle for pre-warm
    });

    // Return cleanup function that clears internal state
    return () => {
      DevLogger.log('FillStreamChannel: Cleaning up prewarm subscription');
      this.cleanupPrewarm();
    };
  }

  /**
   * Cleanup pre-warm subscription
   */
  public cleanupPrewarm(): void {
    if (this.prewarmUnsubscribe) {
      this.prewarmUnsubscribe();
      this.prewarmUnsubscribe = undefined;
    }
  }

  public clearCache(): void {
    // Cleanup pre-warm subscription
    this.cleanupPrewarm();
    // Call parent clearCache
    super.clearCache();
  }
}

// Specific channel for account state
class AccountStreamChannel extends StreamChannel<AccountState | null> {
  private prewarmUnsubscribe?: () => void;
  private firstDataTraceId?: string;
  // Aggregated-stream completeness metadata delivered as the subscribeToAccount
  // callback's second argument (core 25.x). Null in direct mode or before the
  // first aggregated update.
  private aggregateMetadata: AccountAggregateMetadata | null = null;

  protected endOpenFirstDataTrace(): void {
    if (this.firstDataTraceId) {
      endTrace({
        name: TraceName.PerpsWebSocketFirstAccount,
        id: this.firstDataTraceId,
        data: {
          ...getCapturedLoadingSessionTraceData(this.firstDataTraceId),
          success: false,
          reason: 'disconnected',
        },
      });
      clearCapturedLoadingSessionTraceData(this.firstDataTraceId);
      this.firstDataTraceId = undefined;
    }
  }

  protected connect() {
    if (this.wsSubscription) return;

    if (!this.ensureReady()) return;

    // Start trace for first data measurement (before subscription)
    this.firstDataTraceId = uuidv4();
    trace({
      name: TraceName.PerpsWebSocketFirstAccount,
      id: this.firstDataTraceId,
      op: TraceOperation.PerpsOperation,
      data: captureLoadingSessionTraceData(this.firstDataTraceId),
    });

    // Track WebSocket connection start time for duration calculation
    this.wsConnectionStartTime = performance.now();
    const loadingIdentity = getCurrentPerpsLoadingSessionIdentity();
    const subscriptionContext = this.getSubscriptionContext();

    this.wsSubscription = Engine.context.PerpsController.subscribeToAccount({
      onReset: () => {
        this.resetForNewContext(subscriptionContext, () => {
          // Keep the subscription, but never replay the old venue or preload.
          this.cache.set('account', null);
          this.aggregateMetadata = null;
        });
      },
      callback: (
        account: AccountState | null,
        aggregate?: AccountAggregateMetadata,
      ) => {
        if (!this.isSubscriptionContextCurrent(subscriptionContext)) {
          return;
        }
        this.accountAddress = subscriptionContext.address;
        this.cacheAccountAddress = subscriptionContext.address;

        // Track first account data from WebSocket (only once per connection)
        if (this.wsConnectionStartTime !== null && this.firstDataTraceId) {
          const firstDataDuration =
            performance.now() - this.wsConnectionStartTime;

          // Log WebSocket performance measurement
          DevLogger.log(
            `${PERFORMANCE_CONFIG.LoggingMarkers.WebsocketPerformance} PerpsWS: First account data received`,
            {
              duration: `${firstDataDuration.toFixed(0)}ms`,
            },
          );

          // End trace with accurate duration
          endTrace({
            name: TraceName.PerpsWebSocketFirstAccount,
            id: this.firstDataTraceId,
            data: {
              ...getCapturedLoadingSessionTraceData(this.firstDataTraceId),
              success: true,
              duration: firstDataDuration,
            },
          });

          this.wsConnectionStartTime = null;
          clearCapturedLoadingSessionTraceData(this.firstDataTraceId);
          this.firstDataTraceId = undefined;
        }

        recordPerpsLoadingSessionValuesReady(
          'account',
          'fresh_socket',
          account ? 1 : 0,
          {},
          loadingIdentity,
          PerpsConnectionManager.getConnectionGeneration(),
        );
        // Use base cache Map with consistent key
        this.cache.set('account', account);
        this.aggregateMetadata = aggregate ?? null;
        this.notifySubscribers(account as AccountState | null);
        this.triggerPersist();
      },
    });
  }

  protected getCachedData(): AccountState | null {
    const cached = this.cache.get('account');
    if (cached !== undefined) {
      return this.isAccountContextCurrent() ? cached : null;
    }
    const preloaded = getPreloadedData<AccountState>('cachedAccountState');
    return preloaded;
  }

  protected getClearedData(): AccountState | null {
    return null;
  }

  public getSnapshot() {
    return this.isAccountContextCurrent()
      ? (this.cache.get('account') ?? null)
      : null;
  }

  /**
   * Completeness metadata from the latest aggregated account update
   * (`status: 'complete' | 'partial'` plus the per-venue lists). Null for
   * direct-mode streams and user-data snapshots, which have no incompleteness
   * claim.
   */
  public getAggregateMetadata(): AccountAggregateMetadata | null {
    return this.isAccountContextCurrent() ? this.aggregateMetadata : null;
  }

  /**
   * Per-venue account view built from the aggregated state's
   * `providerStates` (TAT-4407). Each entry carries the venue's stream status:
   * its own `AccountState` when `available`, or a `pending`/`unavailable`
   * verdict with no balances — a venue that has not reported or failed to load
   * is never shown as zero.
   *
   * In direct mode there is no `providerStates`; the single state is reported
   * as the active venue's entry, so the total equals it.
   */
  public getVenueAccountStates(): PerpsProviderAccountStateEntry[] {
    const account = this.getSnapshot();
    if (!account) {
      return [];
    }
    if (
      account.providerStates &&
      Object.keys(account.providerStates).length > 0
    ) {
      return Object.values(account.providerStates);
    }
    const activeProvider = (Engine.context.PerpsController.state
      .activeProvider ?? PROVIDER_CONFIG.DefaultProvider) as PerpsProviderType;
    return [
      {
        status: 'available',
        state: account,
        providerId: account.providerId ?? activeProvider,
      },
    ];
  }

  public clearAggregateMetadata(): void {
    this.aggregateMetadata = null;
  }

  public disconnect() {
    // End (not just drop) any open first-data trace before the base teardown.
    this.endOpenFirstDataTrace();
    super.disconnect();
  }

  public clearCache(): void {
    // Cleanup pre-warm subscription
    this.cleanupPrewarm();
    // End (not just drop) any open first-data trace before the base teardown.
    this.endOpenFirstDataTrace();
    // Call parent clearCache
    super.clearCache();
  }

  /**
   * Pre-warm the channel by creating a persistent subscription
   * This keeps the WebSocket connection alive and caches data continuously
   * @returns Cleanup function to call when leaving Perps environment
   */
  public prewarm(): () => void {
    if (this.prewarmUnsubscribe) {
      DevLogger.log('AccountStreamChannel: Already pre-warmed');
      return this.prewarmUnsubscribe;
    }

    // Create a real subscription with no-op callback to keep connection alive
    this.prewarmUnsubscribe = this.subscribe({
      callback: () => {
        // No-op callback - just keeps the connection alive for caching
      },
      throttleMs: 0, // No throttle for pre-warm
    });

    // Return cleanup function that clears internal state
    return () => {
      DevLogger.log('AccountStreamChannel: Cleaning up prewarm subscription');
      this.cleanupPrewarm();
    };
  }

  /**
   * Cleanup pre-warm subscription
   */
  public cleanupPrewarm(): void {
    if (this.prewarmUnsubscribe) {
      this.prewarmUnsubscribe();
      this.prewarmUnsubscribe = undefined;
    }
  }
}

// Open Interest Cap channel for tracking markets at capacity.
// The controller's OI-cap stream is venue-scoped (subscribeToOICaps takes a
// providerId but no symbol), so this channel keeps one controller subscription
// per venue (TAT-4407) and delivers the venue's cap list to symbol-scoped
// subscribers. "Is this market at its cap?" is answered for (providerId,
// symbol): a subscriber pinned to Lighter never sees Hyperliquid's cap.
class OICapStreamChannel extends StreamChannel<string[]> {
  private prewarmUnsubscribe?: () => void;
  // Venue key -> latest cap list. Venue key is the providerId, or 'default'
  // for the untagged (default-routed) subscription.
  private readonly capsByVenue = new Map<string, string[]>();
  private readonly wsSubscriptionsPerVenue = new Map<string, () => void>();

  protected connect() {
    // One controller stream per venue that has a subscriber. Untagged
    // subscribers (including the prewarm) share the default-routed stream.
    // Base reconnect() calls this after disconnect(), so every venue's stream
    // is restored, not only the default one.
    const venues = new Set<PerpsProviderType | undefined>();
    this.subscribers.forEach((subscriber) => venues.add(subscriber.providerId));
    venues.forEach((providerId) => this.connectVenue(providerId));
  }

  private connectVenue(providerId: PerpsProviderType | undefined): void {
    const venueKey = providerId ?? 'default';
    if (this.wsSubscriptionsPerVenue.has(venueKey)) {
      return;
    }
    if (!this.ensureReady()) {
      return;
    }
    const subscriptionContext = this.getSubscriptionContext();
    const wsUnsubscribe = Engine.context.PerpsController.subscribeToOICaps({
      ...(providerId ? { providerId } : {}),
      callback: (caps: string[]) => {
        if (!this.isSubscriptionContextCurrent(subscriptionContext)) {
          return;
        }
        this.capsByVenue.set(venueKey, caps);
        if (venueKey === 'default') {
          // The generic cache keeps the pre-TAT-4407 shape: the default-routed
          // venue's caps. Venue caps are never unioned — a Lighter market must
          // not inherit Hyperliquid's at-cap flag.
          this.cache.set('oiCaps', caps);
        }
        // Cap ticks are low-frequency and venue-wide; each subscriber gets its
        // own venue's list (see getPayloadForSubscriber) and filters by symbol.
        this.notifySubscribers(caps, 'fresh', providerId);
      },
    });
    this.wsSubscriptionsPerVenue.set(venueKey, wsUnsubscribe);
  }

  protected getPayloadForSubscriber(
    subscriber: StreamSubscription<string[]>,
  ): string[] | undefined {
    const venueCaps = this.capsByVenue.get(subscriber.providerId ?? 'default');
    if (venueCaps) {
      return venueCaps;
    }
    // A venue that has not reported yet gets nothing rather than another
    // venue's caps. The broadcast payload may be another venue's tick, so an
    // untagged subscriber falls back only to the default-venue cache (e.g. a
    // seeded cache replayed on resume).
    if (subscriber.providerId) {
      return undefined;
    }
    return this.getCachedData() ?? undefined;
  }

  protected getCachedData(): string[] | null {
    // Return null if no cache exists to distinguish from empty array
    const cached = this.cache.get('oiCaps');
    return cached ?? null;
  }

  protected getClearedData(): string[] {
    return [];
  }

  protected getCachedDataForSubscription(
    params: Pick<StreamSubscription<string[]>, 'symbols' | 'providerId'>,
  ): string[] | null {
    const venueCaps = this.capsByVenue.get(params.providerId ?? 'default');
    if (venueCaps) {
      return venueCaps;
    }
    return params.providerId ? null : this.getCachedData();
  }

  /**
   * Subscribe to at-cap updates for one market on one venue (TAT-4407). The
   * first subscription for a venue opens that venue's controller stream.
   * Without a providerId the subscriber follows the default-routed stream,
   * which keeps existing callers working.
   */
  public subscribeToSymbol(params: {
    symbol: string;
    providerId?: PerpsProviderType;
    callback: (caps: string[]) => void;
    throttleMs?: number;
    onError?: (error: Error) => void;
  }): () => void {
    const unsubscribe = this.subscribe({
      symbols: [params.symbol],
      providerId: params.providerId,
      callback: params.callback,
      throttleMs: params.throttleMs,
      onError: params.onError,
    });

    this.connectVenue(params.providerId);

    return unsubscribe;
  }

  public getSnapshot(): string[] | null {
    return this.cache.get('oiCaps') ?? null;
  }

  /**
   * Pre-warm the channel by creating a persistent subscription
   * This keeps the WebSocket connection alive and caches data continuously
   * @returns Cleanup function to call when leaving Perps environment
   */
  public prewarm(): () => void {
    if (this.prewarmUnsubscribe) {
      DevLogger.log('OICapStreamChannel: Already pre-warmed');
      return this.prewarmUnsubscribe;
    }

    // Create a real subscription with no-op callback to keep connection alive
    this.prewarmUnsubscribe = this.subscribe({
      callback: () => {
        // No-op callback - just keeps the connection alive for caching
      },
      throttleMs: 0, // No throttle for pre-warm
    });

    // Return cleanup function that clears internal state
    return () => {
      DevLogger.log('OICapStreamChannel: Cleaning up prewarm subscription');
      this.cleanupPrewarm();
    };
  }

  /**
   * Cleanup pre-warm subscription
   */
  public cleanupPrewarm(): void {
    if (this.prewarmUnsubscribe) {
      this.prewarmUnsubscribe();
      this.prewarmUnsubscribe = undefined;
    }
  }

  public clearCache(): void {
    // Cleanup pre-warm subscription
    this.cleanupPrewarm();
    this.wsSubscriptionsPerVenue.forEach((unsubscribe) => unsubscribe());
    this.wsSubscriptionsPerVenue.clear();
    this.capsByVenue.clear();
    // Call parent clearCache
    super.clearCache();
  }

  public disconnect(): void {
    this.wsSubscriptionsPerVenue.forEach((unsubscribe) => unsubscribe());
    this.wsSubscriptionsPerVenue.clear();
    super.disconnect();
  }
}

// Top of book channel for best bid/ask data
type PerpsTopOfBook = Pick<PriceUpdate, 'bestBid' | 'bestAsk' | 'spread'>;

class TopOfBookStreamChannel extends StreamChannel<
  Record<string, PerpsTopOfBook> | undefined
> {
  private currentSymbol: string | null = null;
  private readonly routes = new Map<string, string>();
  private cachedTopOfBook: Record<string, PerpsTopOfBook> | undefined;
  private firstDataTraceId?: string;

  protected endOpenFirstDataTrace(): void {
    if (this.firstDataTraceId) {
      endTrace({
        name: TraceName.PerpsWebSocketFirstOrderBook,
        id: this.firstDataTraceId,
        data: { success: false, reason: 'disconnected' },
      });
      this.firstDataTraceId = undefined;
    }
  }

  protected connect() {
    if (!this.currentSymbol || this.wsSubscription) {
      return;
    }

    if (!this.ensureReady()) return;

    DevLogger.log(`TopOfBookStreamChannel: Subscribing to top of book`, {
      symbol: this.currentSymbol,
    });

    // Start trace for first top-of-book measurement (before subscription)
    this.firstDataTraceId = uuidv4();
    const traceId = this.firstDataTraceId;
    trace({
      name: TraceName.PerpsWebSocketFirstOrderBook,
      id: traceId,
      op: TraceOperation.PerpsOperation,
      tags: buildPerpsCufStartTags(),
    });
    this.wsConnectionStartTime = performance.now();
    const subscribedSymbol = this.currentSymbol;
    const subscriptionContext = this.getSubscriptionContext();

    const registrationKey = getPriceRegistrationKey({
      symbols: [subscribedSymbol],
      includeOrderBook: true,
    });
    this.wsSubscription = Engine.context.PerpsController.subscribeToPrices({
      symbols: [subscribedSymbol],
      includeOrderBook: true,
      callback: (updates: PriceUpdate[]) => {
        claimPriceRows(registrationKey, updates);
        if (!this.isSubscriptionGenerationCurrent(subscriptionContext)) {
          return;
        }
        const selectedUpdates = updates.filter(
          ({ symbol }) => symbol === subscribedSymbol,
        );
        if (selectedUpdates.length > 0) {
          // Track first top-of-book data (only once per connection)
          if (
            this.wsConnectionStartTime !== null &&
            this.firstDataTraceId === traceId
          ) {
            const firstDataDuration =
              performance.now() - this.wsConnectionStartTime;
            DevLogger.log(
              `${PERFORMANCE_CONFIG.LoggingMarkers.WebsocketPerformance} PerpsWS: First order book data received`,
              { duration: `${firstDataDuration.toFixed(0)}ms` },
            );
            endTrace({
              name: TraceName.PerpsWebSocketFirstOrderBook,
              id: traceId,
              data: { success: true, duration: firstDataDuration },
            });
            this.wsConnectionStartTime = null;
            this.firstDataTraceId = undefined;
          }

          // Books are keyed per venue so one stream serves every venue of the
          // symbol. An untagged update belongs to the default venue, and only
          // that venue's book reaches subscribers that name none.
          const defaultProvider = getRoutingDefaultProvider();
          const books: Record<string, PerpsTopOfBook> = {};
          for (const update of selectedUpdates) {
            const { bestBid, bestAsk, spread } = update;
            const providerId = update.providerId ?? defaultProvider;
            const key = buildVenueSymbolKey(subscribedSymbol, providerId);
            // The venue resends the book on every tick; most ticks leave the
            // best bid/ask unchanged, so only real changes reach subscribers.
            const cached = this.cachedTopOfBook?.[key];
            if (
              cached?.bestBid === bestBid &&
              cached?.bestAsk === bestAsk &&
              cached?.spread === spread
            ) {
              continue;
            }
            const book = { bestBid, bestAsk, spread };
            books[key] = book;
            if (providerId === defaultProvider) {
              books[subscribedSymbol] = book;
            }
          }
          const changedKeys = Object.keys(books);
          if (changedKeys.length === 0) {
            return;
          }
          this.cachedTopOfBook = { ...this.cachedTopOfBook, ...books };
          this.notifySubscribersForSymbols(books, changedKeys);
        }
      },
    });
  }

  protected getCachedData(): Record<string, PerpsTopOfBook> | null {
    return this.cachedTopOfBook ?? null;
  }

  protected getCachedDataForSubscription({
    symbols,
    providerId,
  }: Pick<
    StreamSubscription<Record<string, PerpsTopOfBook> | undefined>,
    'symbols' | 'providerId'
  >): Record<string, PerpsTopOfBook> | null {
    return symbols?.some(
      (symbol) =>
        this.cachedTopOfBook?.[buildVenueSymbolKey(symbol, providerId)],
    )
      ? this.getCachedData()
      : null;
  }

  protected getClearedData(): undefined {
    return undefined;
  }

  public getSnapshot(): Record<string, PerpsTopOfBook> | null {
    return this.getCachedData();
  }

  public clearCache(): void {
    const symbol = this.currentSymbol;
    this.cachedTopOfBook = undefined;
    super.clearCache();
    this.currentSymbol = symbol;
  }

  subscribeToSymbol(params: {
    symbol: string;
    providerId?: PerpsProviderType;
    callback: (orderBook: PerpsTopOfBook | undefined) => void;
    throttleMs?: number;
  }): () => void {
    const { symbol, providerId, callback, throttleMs } = params;
    if (!symbol) return () => undefined;

    const key = buildVenueSymbolKey(symbol, providerId);
    this.routes.set(key, symbol);
    if (this.currentSymbol !== symbol) {
      if (this.currentSymbol !== null) this.clearCache();
      this.currentSymbol = symbol;
    }

    const unsubscribe = this.subscribe({
      symbols: [symbol],
      providerId,
      callback: (books) => callback(books?.[key]),
      throttleMs,
    });

    return () => {
      unsubscribe();
      if (!this.symbolSubscribers.has(key)) this.routes.delete(key);
      this.refocusToRemainingSymbol();
    };
  }

  private refocusToRemainingSymbol(): void {
    if (this.subscribers.size === 0) return;
    if (
      this.currentSymbol &&
      [...this.routes.values()].includes(this.currentSymbol)
    ) {
      return;
    }
    const nextSymbol = this.routes.values().next().value;
    if (!nextSymbol) return;
    this.clearCache();
    this.currentSymbol = nextSymbol;
    this.connect();
  }

  public disconnect() {
    this.currentSymbol = null;
    this.cachedTopOfBook = undefined;
    super.disconnect();
  }

  public reconnect(): void {
    const symbol = this.currentSymbol ?? this.routes.values().next().value;
    this.disconnect();
    super.clearCache();
    if (symbol && this.subscribers.size > 0) {
      this.currentSymbol = symbol;
      this.connect();
    }
  }
}

/**
 * Focused single-symbol price channel with fast activeAssetCtx projection.
 *
 * Subscribes with `includeMarketData: true` so the controller projects the
 * fast activeAssetCtx midPx/markPx onto updates for this subscriber (TAT-3334).
 * Scoped to a single symbol so it never triggers N² WebSocket connections —
 * one activeAssetCtx subscription is opened and reference-counted per symbol.
 *
 * Intended for detail/ticket screens that need sub-2s price refresh. List/
 * overview screens continue using PriceStreamChannel (includeMarketData: false).
 */
class FocusedPriceStreamChannel extends StreamChannel<PriceUpdate | undefined> {
  private currentSymbol: string | null = null;
  // Venue the channel is focused on (TAT-4407). Only updates from this venue
  // are cached and delivered.
  private currentProviderId: PerpsProviderType | undefined = undefined;
  private cachedPriceUpdate: PriceUpdate | undefined = undefined;

  protected connect() {
    if (!this.currentSymbol || this.wsSubscription) {
      return;
    }

    if (!this.ensureReady()) return;

    DevLogger.log(`FocusedPriceStreamChannel: Subscribing with market data`, {
      symbol: this.currentSymbol,
    });

    const subscribedSymbol = this.currentSymbol;
    const subscribedProviderId = this.currentProviderId;
    // Data and errors both reach only the subscribers of this venue-symbol.
    const subscribedKey = buildVenueSymbolKey(
      subscribedSymbol,
      subscribedProviderId,
    );
    const subscriptionContext = this.getSubscriptionContext();
    const priceParams = {
      symbols: [subscribedSymbol],
      includeMarketData: true,
    };
    const registrationKey = getPriceRegistrationKey(priceParams);

    try {
      this.wsSubscription = Engine.context.PerpsController.subscribeToPrices({
        ...priceParams,
        callback: (updates: PriceUpdate[]) => {
          claimPriceRows(registrationKey, updates);
          if (!this.isSubscriptionGenerationCurrent(subscriptionContext)) {
            return;
          }
          const update = updates.find(
            (u) =>
              u.symbol === subscribedSymbol &&
              venueMatchesSubscription(
                subscribedProviderId,
                u.providerId,
                getRoutingDefaultProvider(),
              ),
          );
          // In aggregated mode every venue's tick re-sends the other venues'
          // last rows as the same objects. The same row is not new data for
          // this venue: it must not re-render subscribers.
          if (update && update !== this.cachedPriceUpdate) {
            // Only a row this stream received first proves it recovered, so
            // the error recorded by an earlier failure no longer applies to
            // new subscribers (base subscribe() replays getError()). A row
            // another price stream received first is that stream's cached
            // price: it is shown, but this venue's error stays.
            if (isPriceRowFrom(registrationKey, update)) {
              this.clearProviderError(subscribedProviderId);
            }
            this.cachedPriceUpdate = update;
            // Scope dispatch to subscribers registered for this update's symbol.
            // Prevents a stale subscriber left mounted after navigating to a
            // different symbol (e.g. React Navigation keeping a prior screen
            // mounted) from receiving/caching another symbol's price.
            this.notifySubscribersForSymbols(update, [subscribedKey]);
          }
        },
        // Aggregated mode reports each venue's failure with that venue's id.
        // Another venue failing leaves the focused venue's market healthy.
        onError: (error: Error, sourceProviderId?: PerpsProviderType) => {
          if (
            this.isSubscriptionGenerationCurrent(subscriptionContext) &&
            venueMatchesSubscription(
              subscribedProviderId,
              sourceProviderId,
              getRoutingDefaultProvider(),
            )
          ) {
            this.notifyError(error, subscribedProviderId, subscribedKey);
          }
        },
      });
    } catch (error) {
      // Base StreamChannel.subscribe() registers the subscriber before calling
      // connect(), so a throw here would escape subscribe() with the subscriber
      // still registered: the caller never receives its unsubscribe function
      // and the entry leaks on every effect re-run. Surface the failure to
      // subscribers through onError instead; wsSubscription stays unset so the
      // next subscribe retries the connection.
      this.notifyError(
        error instanceof Error ? error : new Error(String(error)),
        subscribedProviderId,
        subscribedKey,
      );
    }
  }

  protected getCachedData(): PriceUpdate | undefined {
    return this.cachedPriceUpdate;
  }

  protected getClearedData(): PriceUpdate | undefined {
    return undefined;
  }

  public getSnapshot(): PriceUpdate | undefined | null {
    return this.cachedPriceUpdate ?? null;
  }

  public clearCache(): void {
    this.cachedPriceUpdate = undefined;
    super.clearCache();
  }

  public subscribeToSymbol(params: {
    symbol: string;
    providerId?: PerpsProviderType;
    callback: (update: PriceUpdate | undefined) => void;
    onError?: (error: Error) => void;
  }): () => void {
    const focusChanged =
      this.currentSymbol !== params.symbol ||
      this.currentProviderId !== params.providerId;
    if (this.currentSymbol && focusChanged) {
      DevLogger.log('FocusedPriceStreamChannel: Symbol changed, reconnecting', {
        currentSymbol: this.currentSymbol,
        requestedSymbol: params.symbol,
      });
      this.disconnect();
    }
    if (!this.currentSymbol || focusChanged) {
      this.currentSymbol = params.symbol;
      this.currentProviderId = params.providerId;
    }

    const unsubscribe = this.subscribe({
      // Registering the symbol lets the channel scope dispatch (via
      // notifySubscribersForSymbols) to only the subscriber(s) that
      // requested it, even while another symbol's subscriber is still
      // mounted and registered on this same channel.
      symbols: [params.symbol],
      providerId: params.providerId,
      callback: params.callback,
      onError: params.onError,
    });

    return () => {
      unsubscribe();
      // If unsubscribing left the currently-focused symbol without any
      // subscribers (e.g. leaving an ETH screen) but another symbol's
      // subscriber is still mounted below it (e.g. popping back to BTC),
      // re-point the WebSocket at that surviving symbol instead of leaving
      // it disconnected until that screen mounts a brand-new subscription.
      this.refocusToRemainingSymbol();
    };
  }

  /**
   * Re-point the WebSocket subscription to a surviving subscriber's symbol
   * after an unsubscribe leaves the currently-focused symbol with no
   * subscribers left, while another symbol is still registered.
   */
  private refocusToRemainingSymbol(): void {
    if (this.subscribers.size === 0) {
      // No subscribers left at all — the base subscribe() teardown already
      // called disconnect() when the last one unsubscribed.
      return;
    }
    const currentKey = buildVenueSymbolKey(
      this.currentSymbol ?? '',
      this.currentProviderId,
    );
    if (this.currentSymbol && this.symbolSubscribers.has(currentKey)) {
      // The focused symbol still has at least one subscriber.
      return;
    }

    const nextKey = this.symbolSubscribers.keys().next().value;
    if (!nextKey) {
      return;
    }

    DevLogger.log(
      'FocusedPriceStreamChannel: Re-focusing to remaining subscriber symbol',
      { nextSymbol: nextKey },
    );
    this.disconnect();
    const parsed = parseVenueSymbolKey(nextKey);
    this.currentSymbol = parsed.symbol;
    this.currentProviderId = parsed.providerId;
    this.connect();
  }

  public disconnect() {
    this.currentSymbol = null;
    this.currentProviderId = undefined;
    this.cachedPriceUpdate = undefined;
    // Errors belong to the stream that raised them. Every focus change and the
    // final unsubscribe pass through here, so the next market's subscriber is
    // not handed the previous market's failure by subscribe()'s replay.
    this.clearErrors();
    super.disconnect();
  }

  public reconnect(): void {
    const currentKey = buildVenueSymbolKey(
      this.currentSymbol ?? '',
      this.currentProviderId,
    );
    const nextKey =
      this.currentSymbol && this.symbolSubscribers.has(currentKey)
        ? currentKey
        : this.symbolSubscribers.keys().next().value;
    this.cachedPriceUpdate = undefined;
    this.disconnect();
    super.clearCache();
    if (nextKey && this.subscribers.size > 0) {
      const parsed = parseVenueSymbolKey(nextKey);
      this.currentSymbol = parsed.symbol;
      this.currentProviderId = parsed.providerId;
      this.connect();
    }
  }
}

type MarginLimitsByVenueSymbol = Record<
  string,
  MarginAdjustmentLimits | undefined
>;

/**
 * Margin an isolated position can take in and release, one Core stream per
 * venue and symbol. `undefined` means unknown: nothing delivered yet, or the
 * stream reported an error.
 */
class MarginLimitsStreamChannel extends StreamChannel<MarginLimitsByVenueSymbol> {
  private limits: MarginLimitsByVenueSymbol = {};
  private readonly streams = new Map<string, () => void>();
  private readonly failedKeys = new Set<string>();

  protected connect() {
    if (!this.ensureReady()) return;

    const context = this.getSubscriptionContext();
    for (const key of this.symbolSubscribers.keys()) {
      if (this.streams.has(key)) continue;
      const publish = (limits?: MarginAdjustmentLimits) => {
        if (!this.isSubscriptionContextCurrent(context)) return;
        this.limits = { ...this.limits, [key]: limits };
        this.notifySubscribersForSymbols(this.limits, [key]);
      };
      this.streams.set(
        key,
        Engine.context.PerpsController.subscribeToMarginAdjustmentLimits({
          ...parseVenueSymbolKey(key),
          callback: (limits) => {
            this.failedKeys.delete(key);
            publish(limits);
          },
          onReset: () => publish(undefined),
          onError: (error) => {
            DevLogger.log('Margin adjustment limits stream failed:', error);
            this.failedKeys.add(key);
            publish(undefined);
          },
        }),
      );
    }
  }

  private closeStream(key: string): void {
    this.streams.get(key)?.();
    this.streams.delete(key);
    this.failedKeys.delete(key);
    this.limits = { ...this.limits, [key]: undefined };
  }

  /** Open the streams that reported an error again; healthy ones are kept. */
  public reopenFailed(): void {
    if (this.failedKeys.size === 0) return;
    [...this.failedKeys].forEach((key) => this.closeStream(key));
    this.connect();
  }

  public subscribeToSymbol(params: {
    symbol: string;
    providerId?: PerpsProviderType;
    callback: (limits: MarginAdjustmentLimits | undefined) => void;
  }): () => void {
    const { symbol, providerId, callback } = params;
    const key = buildVenueSymbolKey(symbol, providerId);
    const unsubscribe = this.subscribe({
      symbols: [symbol],
      providerId,
      callback: (limits) => callback(limits[key]),
    });
    return () => {
      unsubscribe();
      if (!this.symbolSubscribers.has(key)) this.closeStream(key);
    };
  }

  protected getCachedData(): MarginLimitsByVenueSymbol {
    return this.limits;
  }

  protected getClearedData(): MarginLimitsByVenueSymbol {
    return {};
  }

  public getSnapshot(): MarginLimitsByVenueSymbol {
    return this.limits;
  }

  public disconnect(): void {
    [...this.streams.keys()].forEach((key) => this.closeStream(key));
    this.limits = {};
    super.disconnect();
  }

  public clearCache(): void {
    this.disconnect();
    super.clearCache();
  }

  public reconnect(): void {
    this.clearCache();
    if (this.subscribers.size > 0) this.connect();
  }
}

// Market data channel for caching market list data
class MarketDataChannel extends StreamChannel<PerpsMarketData[]> {
  private lastFetchTime = 0;
  private fetchPromise: Promise<void> | null = null;
  private fetchGeneration = 0;
  private cachedSourceKey: string | null = null;
  private readonly CACHE_DURATION =
    PERFORMANCE_CONFIG.MarketDataCacheDurationMs;

  private isCompleteGlobalSnapshot(data: PerpsMarketData[]): boolean {
    return (
      data.length > 0 &&
      data.every(
        (market) => market.dataSource === TERMINAL_GLOBAL_SNAPSHOT_DATA_SOURCE,
      )
    );
  }

  private getCurrentSourceKey(): string {
    const controller = Engine.context.PerpsController;
    const state = store.getState();
    const hip3ConfigVersion = selectHip3ConfigVersion(state);
    const activeProvider =
      controller.state.activeProvider ?? PROVIDER_CONFIG.DefaultProvider;
    const providerNetworkKey = buildProviderCacheKey(
      activeProvider,
      controller.state.isTestnet,
    );
    return `${providerNetworkKey}:${hip3ConfigVersion}`;
  }

  protected connect() {
    // Providers must be built before any fetch: a standalone read before that
    // falls back to a Hyperliquid-only provider, which would be cached as the
    // aggregated list.
    if (!this.ensureReady()) return;

    const controller = Engine.context.PerpsController;
    const currentProviderId =
      controller.state?.activeProvider || PROVIDER_CONFIG.DefaultProvider;
    const currentSourceKey = this.getCurrentSourceKey();

    // Invalidate cache if provider, network, OR source changed
    if (this.cachedSourceKey && this.cachedSourceKey !== currentSourceKey) {
      DevLogger.log(
        'PerpsStreamManager: Provider/network/source changed, invalidating cache',
        {
          from: this.cachedSourceKey,
          to: currentSourceKey,
        },
      );
      this.cache.delete('markets');
      this.lastFetchTime = 0;
    }

    // Fetch if cache is stale or empty
    const now = Date.now();
    const cached = this.cache.get('markets');
    const cacheAge = now - this.lastFetchTime;
    if (!cached || cacheAge > this.CACHE_DURATION) {
      DevLogger.log('PerpsStreamManager: Cache miss or stale', {
        hasCached: !!cached,
        cacheAgeMs: cached ? cacheAge : null,
        cacheExpired: cacheAge > this.CACHE_DURATION,
        cacheDurationMs: this.CACHE_DURATION,
        providerId: currentProviderId,
      });
      // Don't await - just trigger the fetch and handle errors
      this.fetchMarketData(cached !== undefined).catch(() => undefined);
    } else {
      DevLogger.log('PerpsStreamManager: Using cached market data', {
        cacheAgeMs: cacheAge,
        cacheAgeSeconds: Math.round(cacheAge / 1000),
        marketCount: cached.length,
        cacheValidForMs: this.CACHE_DURATION - cacheAge,
        providerId: currentProviderId,
      });
      recordPerpsLoadingSessionValuesReady(
        'markets',
        'memory_cache',
        cached.length,
        {},
        getCurrentPerpsLoadingSessionIdentity(),
      );
      // subscribe() already delivered this cache. Existing subscribers already
      // render it, so wait for the next fresh fetch before notifying again.
    }
  }

  private async fetchMarketData(skipControllerCache = false): Promise<void> {
    // Prevent concurrent fetches
    if (this.fetchPromise) {
      await this.fetchPromise;
      return;
    }

    const request = (async () => {
      const fetchStartTime = Date.now();
      const fetchGeneration = this.fetchGeneration;
      try {
        const controller = Engine.context.PerpsController;

        const sourceKey = this.getCurrentSourceKey();

        // One-time read of controller-level preloaded cache (REST snapshot).
        // This avoids an HTTP round-trip when the controller already has fresh data.
        // The key includes the data source so a source change forces a fresh fetch.
        const controllerNetworkKey = sourceKey;

        const cachedForProvider =
          controller.getCachedMarketDataForActiveProvider?.();
        const controllerCacheSourceMatches =
          Array.isArray(cachedForProvider) &&
          this.isCompleteGlobalSnapshot(cachedForProvider);
        if (
          !skipControllerCache &&
          controllerCacheSourceMatches &&
          cachedForProvider &&
          cachedForProvider.length > 0 &&
          (!this.cachedSourceKey ||
            this.cachedSourceKey === controllerNetworkKey)
        ) {
          DevLogger.log(
            'PerpsStreamManager: Using controller preloaded market data',
            {
              marketCount: cachedForProvider.length,
            },
          );
          this.cache.set('markets', cachedForProvider);
          this.lastFetchTime = Date.now();
          this.cachedSourceKey = controllerNetworkKey;
          recordPerpsLoadingSessionValuesReady(
            'markets',
            'memory_cache',
            cachedForProvider.length,
            {},
            getCurrentPerpsLoadingSessionIdentity(),
          );
          this.notifySubscribers(cachedForProvider, 'cache');
          return;
        }

        DevLogger.log(
          'PerpsStreamManager: Fetching fresh market data from API',
        );

        // Snapshot provider + network + source BEFORE the async call to avoid race conditions.
        // If the user switches providers, toggles testnet, or the data source changes while
        // getMarketDataWithPrices() is in-flight, we must not cache data under the new key.
        const preFetchNetworkKey = sourceKey;

        const data = await controller.getMarketDataWithPrices({
          useTerminalApi: true,
          standalone: true,
        });
        const fetchTime = Date.now() - fetchStartTime;

        // If provider, network, or source changed during fetch, discard stale data
        const postFetchNetworkKey = this.getCurrentSourceKey();
        if (
          preFetchNetworkKey !== postFetchNetworkKey ||
          fetchGeneration !== this.fetchGeneration
        ) {
          DevLogger.log(
            'PerpsStreamManager: Provider/network/source changed during fetch, discarding data',
            {
              fetchedFor: preFetchNetworkKey,
              current: postFetchNetworkKey,
            },
          );
          return;
        }

        // Update cache and track which provider+network this data came from
        this.cache.set('markets', data);
        this.lastFetchTime = Date.now();
        this.cachedSourceKey = preFetchNetworkKey;
        recordPerpsLoadingSessionValuesReady(
          'markets',
          this.isCompleteGlobalSnapshot(data)
            ? 'terminal_global_snapshot_v2'
            : 'provider',
          data.length,
          {},
          getCurrentPerpsLoadingSessionIdentity(),
        );
        // Notify all subscribers
        this.notifySubscribers(data);
        this.triggerPersist();

        DevLogger.log('PerpsStreamManager: Market data fetched and cached', {
          marketCount: data.length,
          fetchTimeMs: fetchTime,
          providerId: this.cachedSourceKey,
          cacheValidUntil: new Date(
            Date.now() + this.CACHE_DURATION,
          ).toISOString(),
        });
      } catch (error) {
        const fetchTime = Date.now() - fetchStartTime;
        const existing = this.cache.get('markets');
        const normalizedError = ensureError(
          error,
          'PerpsStreamManager.fetchMarketData',
        );
        const cacheStalenessMs = this.lastFetchTime
          ? Date.now() - this.lastFetchTime
          : null;
        Logger.error(normalizedError, {
          tags: {
            feature: PERPS_CONSTANTS.FeatureName,
          },
          context: {
            name: 'PerpsStreamManager',
            data: {
              method: 'fetchMarketData',
              fetchTimeMs: fetchTime,
              hadCachedData: !!existing,
              cachedMarketCount: existing?.length ?? 0,
              cacheStalenessMs,
            },
          },
        });
        // Keep existing cache if fetch fails
        if (existing) {
          DevLogger.log(
            'PerpsStreamManager: Using stale cache after fetch failure',
            {
              marketCount: existing.length,
            },
          );
          this.notifySubscribers(existing, 'cache');
        } else {
          this.notifyError(normalizedError);
        }
      }
    })();

    this.fetchPromise = request;
    try {
      await request;
    } finally {
      if (this.fetchPromise === request) {
        this.fetchPromise = null;
      }
    }
  }

  /**
   * Force refresh market data
   */
  public async refresh(): Promise<void> {
    this.lastFetchTime = 0; // Force cache to be considered stale
    await this.fetchMarketData(true);
  }

  protected getCachedData(): PerpsMarketData[] | null {
    const cached = this.cache.get('markets');
    if (
      cached !== undefined &&
      this.cachedSourceKey === this.getCurrentSourceKey()
    ) {
      return cached;
    }

    // Only a source-marked atomic snapshot is safe under the Terminal source.
    // Direct/unknown data must wait for a source-correct fetch.
    const controller = Engine.context.PerpsController;
    const fromController =
      controller.getCachedMarketDataForActiveProvider?.() ?? null;
    if (
      fromController !== null &&
      !this.isCompleteGlobalSnapshot(fromController)
    ) {
      return null;
    }
    return fromController;
  }

  protected getClearedData(): PerpsMarketData[] {
    return [];
  }

  public getSnapshot() {
    return this.getCachedData();
  }

  /**
   * Prewarm market data cache
   * @returns Cleanup function (no-op for REST data)
   */
  public prewarm(): () => void {
    // Fetch data immediately to populate cache
    this.fetchMarketData(this.cache.has('markets')).catch(() => undefined);

    // No cleanup needed for REST data
    return () => {
      // No-op
    };
  }

  /**
   * Clear cache and reset fetch time.
   *
   * @param preserveCache - When true, subscribers keep their current data (used on
   * account switches where market data is global and stays valid). When false
   * (default), subscribers are notified with `[]` and their throttle state is
   * reset so the next fetch result is delivered immediately.
   */
  public clearCache(preserveCache = false): void {
    this.fetchGeneration += 1;
    this.fetchPromise = null;

    if (!preserveCache) {
      this.cache.clear();
      this.lastFetchTime = 0;
      this.cachedSourceKey = null;
      this.lastDeliveredAt = null;
    }

    this.subscribers.forEach((subscriber) => {
      if (subscriber.timer) {
        clearTimeout(subscriber.timer);
        subscriber.timer = undefined;
      }
      subscriber.pendingUpdate = undefined;

      if (!preserveCache) {
        subscriber.hasReceivedFirstFreshUpdate = false;
        subscriber.callback([]);
        subscriber.onDelivery?.('cleared');
      }
    });
  }
}

/**
 * One fee-rates subscription's identity: the venue, the market, the order
 * type both sides are priced for, and the priced amount. Two subscribers that
 * agree on all four share one controller read; anything else differs, because
 * the read prices those inputs.
 */
const buildFeeRatesChannelKey = (
  providerId: PerpsProviderType | undefined,
  symbol: string,
  orderType: OrderType | undefined,
  amount: string | undefined,
): string =>
  [
    providerId ?? 'default',
    symbol,
    orderType ?? 'default-order-type',
    amount ?? 'no-amount',
  ].join('|');

/**
 * Post-discount maker and taker fee rates for the selected account, one
 * controller read per distinct subscription identity. Core's
 * `subscribeToFeeRates` re-reads on the account's own fills, an account
 * switch, a Rewards change or a trading-fee-grant expiry, and keeps the last
 * read current while a re-read is in flight; `onError` reports the failed
 * read without erasing it.
 */
class FeeRatesStreamChannel extends StreamChannel<PerpsFeeRates | null> {
  // Key -> latest resolved rates for that subscription identity. A key that
  // has not reported stays absent, so a subscriber never sees another
  // subscription's rates.
  private readonly ratesByKey = new Map<string, PerpsFeeRates>();
  private readonly controllerUnsubscribesByKey = new Map<string, () => void>();

  private keyForSubscriber(
    subscriber: StreamSubscription<PerpsFeeRates | null>,
  ): string {
    return buildFeeRatesChannelKey(
      subscriber.providerId,
      subscriber.symbols?.[0] ?? '',
      subscriber.orderType,
      subscriber.amount,
    );
  }

  protected connect() {
    // One controller stream per distinct subscription identity among the
    // current subscribers.
    this.subscribers.forEach((subscriber) => {
      this.connectKey(this.keyForSubscriber(subscriber));
    });
  }

  private connectKey(key: string): void {
    if (this.controllerUnsubscribesByKey.has(key)) {
      return;
    }
    // Fee rates are controller REST reads, not socket streams: the read is
    // available as soon as the controller is, and the controller's own
    // channel lifecycle (its provider guard, rebinds and retries) governs
    // the read after that. Only a controller reinitialization defers it.
    if (Engine.context.PerpsController.isCurrentlyReinitializing()) {
      this.deferConnect(PERPS_CONSTANTS.ReconnectionCleanupDelayMs);
      return;
    }
    const controller = Engine.context.PerpsController as {
      subscribeToFeeRates?: unknown;
    };
    if (typeof controller.subscribeToFeeRates !== 'function') {
      // A controller environment without a fee-rates method (e.g. an E2E
      // mock): report the read as failed rather than crash the channel.
      this.deliverErrorToKey(
        key,
        new Error('Fee rates are not available in this environment'),
      );
      return;
    }
    const [venueKey, symbol, orderType, amount] = key.split('|');
    const providerId =
      venueKey === 'default' ? undefined : (venueKey as PerpsProviderType);
    const subscriptionContext = this.getSubscriptionContext();
    const controllerUnsubscribe = controller.subscribeToFeeRates({
      symbol,
      ...(orderType !== 'default-order-type'
        ? { orderType: orderType as OrderType }
        : {}),
      ...(amount !== 'no-amount' ? { amount } : {}),
      ...(providerId ? { providerId } : {}),
      callback: (rates: PerpsFeeRates) => {
        if (!this.isSubscriptionContextCurrent(subscriptionContext)) {
          return;
        }
        this.ratesByKey.set(key, rates);
        this.deliverToKey(key, rates);
      },
      onError: (error: Error) => {
        this.deliverErrorToKey(key, error);
      },
      onReset: () => {
        // The controller moved the stream to another provider or account:
        // every cached rate belongs to the previous context now, so clear
        // them all and let the reopened reads deliver the new context's.
        this.ratesByKey.clear();
        this.notifyClearedSubscribers();
      },
    });
    this.controllerUnsubscribesByKey.set(key, controllerUnsubscribe);
  }

  private closeKey(key: string): void {
    // The cached rates belong to a stream that is about to close: drop them
    // before anything can read them, even when there is no live stream.
    this.ratesByKey.delete(key);
    const controllerUnsubscribe = this.controllerUnsubscribesByKey.get(key);
    if (!controllerUnsubscribe) {
      return;
    }
    controllerUnsubscribe();
    this.controllerUnsubscribesByKey.delete(key);
  }

  private deliverToKey(key: string, rates: PerpsFeeRates): void {
    // Only the delivered identity's subscribers may see its rates; the
    // iteration mirrors deliverErrorToKey's scoping.
    this.subscribers.forEach((subscriber) => {
      if (this.keyForSubscriber(subscriber) === key) {
        subscriber.callback(rates);
        subscriber.onDelivery?.('fresh');
      }
    });
  }

  private deliverErrorToKey(key: string, error: Error): void {
    this.subscribers.forEach((subscriber) => {
      if (this.keyForSubscriber(subscriber) === key) {
        subscriber.onError?.(error);
      }
    });
  }

  public disconnect() {
    super.disconnect();
    this.controllerUnsubscribesByKey.forEach((controllerUnsubscribe) => {
      controllerUnsubscribe();
    });
    this.controllerUnsubscribesByKey.clear();
    // Cached rates belong to the streams that produced them; a subscriber
    // arriving after an idle close must not replay the previous context's
    // rates.
    this.ratesByKey.clear();
  }

  protected getPayloadForSubscriber(
    subscriber: StreamSubscription<PerpsFeeRates | null>,
  ): PerpsFeeRates | undefined {
    // An identity that has not reported yet gets nothing rather than another
    // identity's rates.
    return this.ratesByKey.get(this.keyForSubscriber(subscriber));
  }

  protected getCachedData(): PerpsFeeRates | null {
    return null;
  }

  protected getCachedDataForSubscription(
    params: Pick<
      StreamSubscription<PerpsFeeRates | null>,
      'symbols' | 'providerId' | 'orderType' | 'amount'
    >,
  ): PerpsFeeRates | null {
    return (
      this.ratesByKey.get(
        buildFeeRatesChannelKey(
          params.providerId,
          params.symbols?.[0] ?? '',
          params.orderType,
          params.amount,
        ),
      ) ?? null
    );
  }

  protected getClearedData(): PerpsFeeRates | null {
    return null;
  }

  public getSnapshot(): PerpsFeeRates | null {
    return null;
  }

  /**
   * Subscribe to one market's post-discount maker and taker fee rates for the
   * selected account. The first subscription for an identity opens that
   * identity's controller stream; identical subscribers share it. A `null`
   * delivery means the stream moved to another provider or account and the
   * next delivery will be the new context's rates.
   */
  public subscribeToFeeRates(
    params: Omit<SubscribeFeeRatesParams, 'callback'> & {
      callback: (rates: PerpsFeeRates | null) => void;
    },
  ): () => void {
    const unsubscribe = this.subscribe({
      symbols: [params.symbol],
      providerId: params.providerId,
      callback: params.callback,
      onError: params.onError,
      throttleMs: params.throttleMs,
      orderType: params.orderType,
      amount: params.amount,
    });
    this.connectKey(
      buildFeeRatesChannelKey(
        params.providerId,
        params.symbol,
        params.orderType,
        params.amount,
      ),
    );

    return () => {
      const key = buildFeeRatesChannelKey(
        params.providerId,
        params.symbol,
        params.orderType,
        params.amount,
      );
      unsubscribe();
      if (!this.hasSubscriberForKey(key)) {
        this.closeKey(key);
      }
    };
  }

  private hasSubscriberForKey(key: string): boolean {
    for (const subscriber of this.subscribers.values()) {
      if (this.keyForSubscriber(subscriber) === key) {
        return true;
      }
    }
    return false;
  }
}

// Main manager class
export class PerpsStreamManager {
  private marketDiskWriteTime = 0;
  private userDiskWriteTime = 0;
  private userDataSnapshotPromise: Promise<void> | null = null;
  private userDataSnapshotRequestKey: string | null = null;
  private acceptedUserDataSnapshotKey: string | null = null;
  private userDataSnapshotGeneration = 0;
  private readonly accountSnapshotLifecycle: StreamChannelLifecycle = {
    onSubscribe: () => {
      this.requestUserDataSnapshot();
    },
    onDisconnect: () => {
      this.userDataSnapshotGeneration += 1;
    },
    onClear: () => {
      this.userDataSnapshotGeneration += 1;
      this.acceptedUserDataSnapshotKey = null;
    },
  };

  public readonly prices = new PriceStreamChannel();
  public readonly feeRates = new FeeRatesStreamChannel();
  public readonly orders = new OrderStreamChannel(
    () => this.persistUserDataToDisk(),
    this.accountSnapshotLifecycle,
  );
  public readonly positions = new PositionStreamChannel(
    () => this.persistUserDataToDisk(),
    this.accountSnapshotLifecycle,
  );
  public readonly fills = new FillStreamChannel();
  public readonly account = new AccountStreamChannel(
    () => this.persistUserDataToDisk(),
    this.accountSnapshotLifecycle,
  );
  public readonly marketData: MarketDataChannel;
  public readonly oiCaps = new OICapStreamChannel();
  public readonly topOfBook = new TopOfBookStreamChannel();
  public readonly focusedPrice = new FocusedPriceStreamChannel();
  public readonly marginLimits = new MarginLimitsStreamChannel();
  public readonly candles = new CandleStreamChannel(
    () => PerpsConnectionManager.getConnectionState().isInitialized,
  );

  constructor() {
    this.marketData = new MarketDataChannel(() =>
      this.persistMarketDataToDisk(),
    );
  }

  private getUserDataSnapshotKey(): string | null {
    const address = getEvmAccountFromSelectedAccountGroup()?.address;
    if (!address) {
      return null;
    }
    const {
      activeProvider = PROVIDER_CONFIG.DefaultProvider,
      isTestnet,
      hip3ConfigVersion = 0,
    } = Engine.context.PerpsController.state;
    if (activeProvider !== 'hyperliquid') {
      return null;
    }
    return [
      activeProvider,
      isTestnet ? 'testnet' : 'mainnet',
      hip3ConfigVersion,
      address.toLowerCase(),
    ].join('|');
  }

  private publishUserDataSnapshot(
    snapshot: PerpsUserDataBundle,
    source: Extract<StreamUpdateSource, 'cache' | 'fresh'>,
  ): void {
    const address = getEvmAccountFromSelectedAccountGroup()?.address ?? null;
    this.positions.setAccountContext(address);
    this.orders.setAccountContext(address);
    this.account.setAccountContext(address);
    this.positions.seedCache('positions', snapshot.positions);
    this.orders.seedCache('orders', snapshot.orders);
    this.account.seedCache('account', snapshot.accountState);
    // The user-data snapshot is Hyperliquid-only: it carries no aggregate
    // completeness claim, so drop any stale aggregated-stream metadata.
    this.account.clearAggregateMetadata();

    const proofSource =
      source === 'cache' ? 'memory_cache' : 'provider_snapshot';
    const loadingIdentity = getCurrentPerpsLoadingSessionIdentity();
    recordPerpsLoadingSessionValuesReady(
      'positions',
      proofSource,
      snapshot.positions.length,
      {},
      loadingIdentity,
    );
    recordPerpsLoadingSessionValuesReady(
      'orders',
      proofSource,
      snapshot.orders.length,
      {},
      loadingIdentity,
    );
    recordPerpsLoadingSessionValuesReady(
      'account',
      proofSource,
      1,
      {},
      loadingIdentity,
    );

    this.positions.publish(snapshot.positions, source);
    this.orders.publish(snapshot.orders, source);
    this.account.publish(snapshot.accountState, source);
    this.positions.flushThrottledDeliveries();
    this.orders.flushThrottledDeliveries();
    this.account.flushThrottledDeliveries();
  }

  private requestUserDataSnapshot(): Promise<void> {
    const controller = Engine.context.PerpsController;
    if (typeof controller.getUserDataSnapshot !== 'function') {
      return Promise.resolve();
    }

    const requestKey = this.getUserDataSnapshotKey();
    if (!requestKey) {
      return Promise.resolve();
    }
    if (this.acceptedUserDataSnapshotKey === requestKey) {
      return Promise.resolve();
    }

    const hasPriorLiveDelivery = [
      this.positions.getLastDeliveredAt(),
      this.orders.getLastDeliveredAt(),
      this.account.getLastDeliveredAt(),
    ].some((deliveredAt) => deliveredAt !== null);
    if (
      this.acceptedUserDataSnapshotKey !== requestKey &&
      !hasPriorLiveDelivery
    ) {
      const cachedSnapshot =
        controller.getCachedUserDataForActiveProvider?.({ skipTTL: true }) ??
        null;
      if (cachedSnapshot?.accountState) {
        this.publishUserDataSnapshot(
          cachedSnapshot as PerpsUserDataBundle,
          'cache',
        );
        this.acceptedUserDataSnapshotKey = requestKey;
      }
    }

    const deliveryRevisionBaseline = [
      this.positions.getDeliveryRevision(),
      this.orders.getDeliveryRevision(),
      this.account.getDeliveryRevision(),
    ];

    if (
      this.userDataSnapshotPromise &&
      this.userDataSnapshotRequestKey === requestKey
    ) {
      return this.userDataSnapshotPromise;
    }
    const requestGeneration = this.userDataSnapshotGeneration;
    const request = controller
      .getUserDataSnapshot()
      .then((snapshot) => {
        const hasNewerLiveDelivery = [
          this.positions.getDeliveryRevision(),
          this.orders.getDeliveryRevision(),
          this.account.getDeliveryRevision(),
        ].some(
          (revision, index) => revision !== deliveryRevisionBaseline[index],
        );
        if (
          hasNewerLiveDelivery ||
          this.userDataSnapshotGeneration !== requestGeneration ||
          this.getUserDataSnapshotKey() !== requestKey
        ) {
          return;
        }

        this.publishUserDataSnapshot(snapshot, 'fresh');
        this.acceptedUserDataSnapshotKey = requestKey;
      })
      .catch((error) => {
        const safeError = ensureError(
          error,
          'PerpsStreamManager.getUserDataSnapshot',
        );
        // Core exposes this expected dynamic-DEX case as a stable message until
        // the package provides a typed error code.
        if (safeError.message === DYNAMIC_DEX_SNAPSHOT_UNAVAILABLE) {
          DevLogger.log(
            'PerpsStreamManager: Atomic user snapshot unavailable for dynamic DEX identity',
          );
          return;
        }
        if (safeError.message === USER_DATA_SNAPSHOT_CONTEXT_CHANGED) {
          DevLogger.log(
            'PerpsStreamManager: User data snapshot aborted because the context changed',
          );
          return;
        }
        Logger.error(safeError, {
          context: 'PerpsStreamManager.getUserDataSnapshot',
        });
      })
      .finally(() => {
        if (this.userDataSnapshotPromise === request) {
          this.userDataSnapshotPromise = null;
          this.userDataSnapshotRequestKey = null;
        }
      });
    this.userDataSnapshotPromise = request;
    this.userDataSnapshotRequestKey = requestKey;
    return request;
  }

  resetDiskCacheThrottles(): void {
    this.marketDiskWriteTime = 0;
    this.userDiskWriteTime = 0;
  }

  /**
   * Persist current market data snapshot to disk (throttled).
   * Called after MarketDataChannel receives fresh data.
   */
  persistMarketDataToDisk(): void {
    const now = Date.now();
    if (now - this.marketDiskWriteTime < PERPS_DISK_CACHE_THROTTLE_MS) return;

    const snapshot = this.marketData.getSnapshot();
    if (!snapshot || snapshot.length === 0) return;

    const { activeProvider, isTestnet } = Engine.context.PerpsController.state;
    const payload = buildMarketDataPayload(
      snapshot,
      activeProvider,
      isTestnet,
      now,
    );

    this.marketDiskWriteTime = now;
    StorageWrapper.setItem(
      PERPS_DISK_CACHE_MARKETS,
      JSON.stringify(payload),
    )?.catch(() => {
      /* fire-and-forget */
    });
  }

  /**
   * Persist current user data snapshot to disk (throttled).
   * Called after position/order/account channels receive fresh data.
   */
  persistUserDataToDisk(): void {
    const now = Date.now();
    if (now - this.userDiskWriteTime < PERPS_DISK_CACHE_THROTTLE_MS) return;

    const address = getEvmAccountFromSelectedAccountGroup()?.address;
    if (!address) return;

    const positions = this.positions.getSnapshot();
    const orders = this.orders.getSnapshot();
    const account = this.account.getSnapshot();

    // Only persist when all channels have delivered to avoid writing
    // incomplete snapshots that consume the throttle window
    if (!positions || !orders || !account) return;

    const { activeProvider, isTestnet } = Engine.context.PerpsController.state;
    if (activeProvider === 'hyperliquid') {
      return;
    }
    const payload = buildUserDataPayload(
      positions,
      orders,
      account,
      address,
      activeProvider,
      isTestnet,
      now,
    );

    this.userDiskWriteTime = now;
    StorageWrapper.setItem(
      PERPS_DISK_CACHE_USER_DATA,
      JSON.stringify(payload),
    )?.catch(() => {
      /* fire-and-forget */
    });
  }

  /** Retry both authenticated order channels after a trading-key failure. */
  public retryOrderStreams(): void {
    this.orders.clearCache();
    this.fills.clearCache();
    this.orders.reconnect();
    this.fills.reconnect();
  }

  /**
   * Force reconnection of all stream channels after WebSocket reconnection
   * Disconnects all channels and reconnects those with active subscribers
   */
  public clearAllChannels(): void {
    // Reconnect all channels - clears dead subscriptions and re-establishes
    // connections for channels that have active subscribers
    this.prices.reconnect();
    this.orders.reconnect();
    this.positions.reconnect();
    this.fills.reconnect();
    this.account.reconnect();
    this.marketData.reconnect();
    this.oiCaps.reconnect();
    this.topOfBook.reconnect();
    this.focusedPrice.reconnect();
    this.marginLimits.reconnect();
    this.candles.reconnect();
    this.requestUserDataSnapshot();
  }
}

// Singleton instance
const streamManager = new PerpsStreamManager();

// Export singleton for pre-warming in PerpsConnectionManager
export const getStreamManagerInstance = () => streamManager;

// Context
const PerpsStreamContext = createContext<PerpsStreamManager | null>(null);

export const PerpsStreamProvider: React.FC<{
  children: React.ReactNode;
  testStreamManager?: PerpsStreamManager; // Only for testing
}> = ({ children, testStreamManager }) => {
  // Check for E2E mock stream manager
  const e2eMockStreamManager =
    getE2EMockStreamManager() as PerpsStreamManager | null;

  const selectedManager: PerpsStreamManager =
    testStreamManager ?? e2eMockStreamManager ?? streamManager;

  DevLogger.log('PerpsStreamProvider: Using stream manager:', {
    isTestManager: !!testStreamManager,
    isE2EMockManager: !!e2eMockStreamManager,
    isRealManager: selectedManager === streamManager,
  });

  return (
    <PerpsStreamContext.Provider value={selectedManager}>
      {children}
    </PerpsStreamContext.Provider>
  );
};

export const usePerpsStream = () => {
  const context = useContext(PerpsStreamContext);
  if (!context) {
    throw new Error('usePerpsStream must be used within PerpsStreamProvider');
  }
  return context;
};

// Type that only includes channel properties (excludes methods like clearAllChannels)
export type PerpsStreamChannelKey = {
  [K in keyof PerpsStreamManager]: PerpsStreamManager[K] extends {
    pause(): void;
  }
    ? K
    : never;
}[keyof PerpsStreamManager];

// Types are exported from controllers/types
