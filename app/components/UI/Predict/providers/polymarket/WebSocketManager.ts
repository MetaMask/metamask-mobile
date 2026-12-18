import { AppState, AppStateStatus } from 'react-native';
import {
  ConnectionStatus,
  ConnectionStatusCallback,
  CryptoPriceProvider,
  CryptoPriceSubscriptionOptions,
  CryptoPriceUpdate,
  CryptoPriceUpdateCallback,
  GameUpdate,
  OrderbookCallback,
  OrderbookLevel,
  OrderbookSnapshot,
  PredictGamePeriod,
  PredictGameStatus,
  PriceUpdate,
} from '../../types';
import { PREDICT_CONSTANTS } from '../../constants/errors';
import {
  arePolymarketRequestsPaused,
  subscribePolymarketEdgeBlocked,
} from './edgeBlock';
import { GameCache } from './GameCache';
import { POLYMARKET_PROVIDER_ID } from './constants';
import DevLogger from '../../../../../core/SDKConnect/utils/DevLogger';
import Logger, { type LoggerErrorOptions } from '../../../../../util/Logger';
import { OrderBook } from './types';
import {
  PolyBoltCryptoFeed,
  type PolyBoltChannel,
  type PolyBoltCredentials,
  type PolyBoltSubscription,
  toPolyboltChannel,
  toPolyboltWireSymbol,
} from './polyboltCryptoFeed';

type WebSocketChannel = 'sports' | 'market' | 'rtds';
type CryptoFeedMode = 'rtds' | 'polybolt';

const SPORTS_WS_URL = 'wss://sports-api.polymarket.com/ws';
const MARKET_WS_URL = 'wss://ws-subscriptions-clob.polymarket.com/ws/market';

const RECONNECT_DELAY_MS = 3000;
const MAX_RECONNECT_ATTEMPTS = 5;
const PING_INTERVAL_MS = 50000;

const RTDS_WS_URL = 'wss://ws-live-data.polymarket.com';
const RTDS_CRYPTO_PRICES_CHAINLINK_TOPIC = 'crypto_prices_chainlink';
const RTDS_CRYPTO_PRICES_TWAP_TOPICS = {
  30: 'crypto_prices_twap_thirty',
  60: 'crypto_prices_twap_sixty',
} as const;
const RTDS_PING_INTERVAL_MS = 5000;
// Crypto price ticks (RTDS chainlink) can arrive many times per second per
// symbol, while the UI only needs a few updates per second. Each flush fans
// out through React state updates (chart data rebuild, screen re-render,
// WebView postMessage), so this is deliberately aligned with
// MARKET_PRICE_EMIT_THROTTLE_MS instead of a per-frame 16ms interval.
const CRYPTO_PRICE_EMIT_THROTTLE_MS = 250;
const ORDERBOOK_EMIT_THROTTLE_MS = 250;
const MARKET_PRICE_EMIT_THROTTLE_MS = 250;

const HEARTBEAT_CHECK_INTERVAL_MS = 5000;
const MARKET_STALE_THRESHOLD_MS = 60000;
const RTDS_STALE_THRESHOLD_MS = 15000;
const SPORTS_STALE_THRESHOLD_MS = 60000;
/**
 * Upper bound for sports reconnect backoff. Sports reconnects indefinitely
 * while game subscriptions exist (unlike market/RTDS which stop after
 * MAX_RECONNECT_ATTEMPTS), so this delay cap bounds the retry rate instead.
 * See PRED-1334.
 */
const MAX_RECONNECT_DELAY_MS = 30000;

type GameUpdateCallback = (update: GameUpdate) => void;
type PriceUpdateCallback = (updates: PriceUpdate[]) => void;

interface SportsWebSocketEvent {
  gameId: number;
  leagueAbbreviation: string;
  turn?: string;
  score: string;
  elapsed: string;
  period: string;
  live: boolean;
  ended: boolean;
}

interface MarketOrderbookLevel {
  price: string;
  size: string;
}

interface MarketPriceChange {
  asset_id: string;
  price: string;
  best_bid: string;
  best_ask: string;
}

interface MarketWebSocketEvent {
  event_type: string;
  market?: string;
  asset_id?: string;
  bids?: MarketOrderbookLevel[];
  asks?: MarketOrderbookLevel[];
  price_changes?: MarketPriceChange[];
  timestamp?: string;
}

/**
 * Lightweight structural guard for market WebSocket messages.
 *
 * This runs on EVERY message of a very chatty socket (order book snapshots
 * can carry hundreds of levels), so schema-library validation (superstruct
 * `create`) is deliberately avoided here — per-element validation of
 * `bids`/`asks`/`price_changes` dominated JS CPU profiles of the Crypto
 * Up/Down flow. Only top-level field shapes are checked; array elements are
 * validated defensively at their single consumption sites
 * (`handleBookEvent` and the price-change mapping in `handleMarketMessage`).
 */
const toMarketWebSocketEvent = (
  parsed: unknown,
): MarketWebSocketEvent | undefined => {
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return undefined;
  }
  const candidate = parsed as Record<string, unknown>;
  if (typeof candidate.event_type !== 'string') {
    return undefined;
  }
  if (
    (candidate.market !== undefined && typeof candidate.market !== 'string') ||
    (candidate.asset_id !== undefined &&
      typeof candidate.asset_id !== 'string') ||
    (candidate.timestamp !== undefined &&
      typeof candidate.timestamp !== 'string') ||
    (candidate.bids !== undefined && !Array.isArray(candidate.bids)) ||
    (candidate.asks !== undefined && !Array.isArray(candidate.asks)) ||
    (candidate.price_changes !== undefined &&
      !Array.isArray(candidate.price_changes))
  ) {
    return undefined;
  }
  return candidate as unknown as MarketWebSocketEvent;
};

interface RtdsWebSocketEvent {
  topic: string;
  type: string;
  timestamp: number;
  payload?: {
    symbol?: string;
    timestamp?: number;
    value?: number;
    full_accuracy_value?: string;
    window_s?: number;
    data?: {
      timestamp?: number;
      value?: number;
    }[];
  };
}

const getRtdsTopic = (options?: CryptoPriceSubscriptionOptions): string =>
  options?.twapWindowSeconds
    ? RTDS_CRYPTO_PRICES_TWAP_TOPICS[options.twapWindowSeconds]
    : RTDS_CRYPTO_PRICES_CHAINLINK_TOPIC;

/**
 * The vendor to pin for a subscription. Chainlink is the feed default and the
 * only TWAP vendor, so only another vendor on spot prices is a pin.
 */
const getPinnedCryptoProvider = (
  options?: CryptoPriceSubscriptionOptions,
): CryptoPriceProvider | undefined =>
  options?.provider &&
  options.provider !== 'chainlink' &&
  !options.twapWindowSeconds
    ? options.provider
    : undefined;

const getCryptoSubscriptionKey = (
  symbols: string[],
  options?: CryptoPriceSubscriptionOptions,
): string => {
  const key = `${getRtdsTopic(options)}|${[...symbols]
    .sort((a, b) => a.localeCompare(b))
    .join(',')}`;
  const provider = getPinnedCryptoProvider(options);
  return provider ? `${key}|${provider}` : key;
};

const parseCryptoSubscriptionKey = (key: string) => {
  const [topic, symbols = '', provider] = key.split('|');
  return {
    topic,
    symbols: symbols.split(',').filter(Boolean),
    provider: (provider || undefined) as CryptoPriceProvider | undefined,
  };
};

interface RtdsSubscription {
  topic: string;
  type: string;
}

export class WebSocketManager {
  private static instance: WebSocketManager | null = null;

  private sportsWs: WebSocket | null = null;
  private marketWs: WebSocket | null = null;

  private gameSubscriptions: Map<string, Set<GameUpdateCallback>> = new Map();
  private priceSubscriptions: Map<string, Set<PriceUpdateCallback>> = new Map();
  // Parsed token-id set per subscription key, precomputed once at subscribe
  // time so the high-frequency message handler never re-runs
  // `key.split(',')` + `new Set(...)` per message.
  private priceSubscriptionTokenSets: Map<string, Set<string>> = new Map();
  private marketPriceCache: Map<string, PriceUpdate> = new Map();
  // Coalesced price emission: token ids that changed since the last flush, plus
  // the leading/trailing throttle timer. Avoids re-rendering subscribers at the
  // full WebSocket message rate.
  private marketPricePendingTokenIds: Set<string> = new Set();
  private marketPriceEmitTimer: ReturnType<typeof setTimeout> | null = null;
  private orderbookSubscriptions: Map<string, Set<OrderbookCallback>> =
    new Map();
  private orderbookState: Map<
    string,
    {
      bids: Map<string, number>;
      asks: Map<string, number>;
      timestamp: number;
    }
  > = new Map();
  private orderbookEmitTimers: Map<string, ReturnType<typeof setTimeout>> =
    new Map();
  private orderbookPendingEmit: Set<string> = new Set();

  private sportsReconnectAttempts = 0;
  private marketReconnectAttempts = 0;
  private sportsReconnectTimeout: ReturnType<typeof setTimeout> | null = null;
  private marketReconnectTimeout: ReturnType<typeof setTimeout> | null = null;

  private sportsPingInterval: ReturnType<typeof setInterval> | null = null;
  private marketPingInterval: ReturnType<typeof setInterval> | null = null;

  private sportsLastMessageAt = 0;
  private sportsHeartbeatInterval: ReturnType<typeof setInterval> | null = null;
  private sportsHeartbeatTimeouts = 0;
  private marketLastMessageAt = 0;
  private marketHeartbeatInterval: ReturnType<typeof setInterval> | null = null;

  private rtdsWs: WebSocket | null = null;
  private cryptoPriceSubscriptions: Map<
    string,
    Set<CryptoPriceUpdateCallback>
  > = new Map();
  private rtdsReconnectAttempts = 0;
  private rtdsHeartbeatTimeouts = 0;
  private rtdsReconnectTimeout: ReturnType<typeof setTimeout> | null = null;
  private rtdsPingInterval: ReturnType<typeof setInterval> | null = null;
  private rtdsLastMessageAt = 0;
  private rtdsHeartbeatInterval: ReturnType<typeof setInterval> | null = null;
  private cryptoPriceBuffer: Map<string, CryptoPriceUpdate> = new Map();
  private latestCryptoObservationByTopicAndSymbol: Map<string, number> =
    new Map();
  private throttleTimer: ReturnType<typeof setInterval> | null = null;
  private cryptoFeedMode: CryptoFeedMode = 'rtds';
  private readonly polyboltFeed: PolyBoltCryptoFeed;
  private polyboltLiveBuffer: Map<
    string,
    {
      channel: PolyBoltChannel;
      provider?: CryptoPriceProvider;
      update: CryptoPriceUpdate;
    }
  > = new Map();

  private appStateSubscription: { remove: () => void } | null = null;

  // Single source of connection-status fan-out. Subscribers receive the current
  // status on subscribe and thereafter only on real transitions, so N mounted
  // hooks share one push instead of each running a 1s poll timer.
  private connectionStatusSubscribers: Set<ConnectionStatusCallback> =
    new Set();
  private lastConnectionStatus: ConnectionStatus | null = null;

  private readonly unsubscribePause: () => void;

  private constructor() {
    this.polyboltFeed = new PolyBoltCryptoFeed({
      onSnapshot: (channel, updates, provider) => {
        updates.forEach((update) => {
          this.invokeCryptoPriceCallbacks(channel, update, provider);
        });
      },
      onLive: (channel, update, provider) => {
        this.polyboltLiveBuffer.set(
          `${channel}|${provider ?? ''}|${update.symbol}`,
          { channel, provider, update },
        );
        this.ensureThrottleTimer();
      },
      onConnectionChange: () => {
        this.emitConnectionStatusIfChanged();
      },
    });
    this.setupAppStateListener();
    this.unsubscribePause = subscribePolymarketEdgeBlocked(() => {
      if (arePolymarketRequestsPaused()) {
        this.disconnectAll();
      } else if (AppState.currentState === 'active' && !this.backgrounded) {
        this.reconnectAll();
      }
    });
  }

  /**
   * Selects the crypto reference-price feed.
   * PolyBolt replaces RTDS for that feed. Sports and CLOB market sockets stay.
   *
   * @param feed - RTDS, or PolyBolt with CLOB API credentials.
   */
  useCryptoFeed(
    feed:
      | { mode: 'rtds' }
      | { mode: 'polybolt'; credentials: PolyBoltCredentials },
  ): void {
    if (feed.mode === 'rtds') {
      if (this.cryptoFeedMode === 'polybolt') {
        this.polyboltFeed.disconnect();
        this.cryptoFeedMode = 'rtds';
        if (this.cryptoPriceSubscriptions.size > 0) {
          this.connectRtds();
        }
      }
      return;
    }

    const switchingFromRtds = this.cryptoFeedMode === 'rtds';
    this.cryptoFeedMode = 'polybolt';
    if (switchingFromRtds) {
      this.disconnectRtds();
    }
    this.polyboltFeed.setCredentials(feed.credentials);
    if (this.cryptoPriceSubscriptions.size > 0) {
      this.syncPolyboltSubscriptions();
    }
  }

  /**
   * Replaces the PolyBolt credentials, for example when a Chainlink key
   * arrives from remote flags. A change opens a new connection, or applies to
   * the next one while the feed is disconnected. Does nothing while RTDS
   * serves crypto prices.
   *
   * @param credentials - CLOB API credentials and the optional Chainlink key.
   */
  updateCryptoFeedCredentials(credentials: PolyBoltCredentials): void {
    if (this.cryptoFeedMode === 'polybolt') {
      this.polyboltFeed.setCredentials(credentials);
    }
  }

  static getInstance(): WebSocketManager {
    WebSocketManager.instance ??= new WebSocketManager();
    return WebSocketManager.instance;
  }

  static resetInstance(): void {
    if (WebSocketManager.instance) {
      WebSocketManager.instance.cleanup();
      WebSocketManager.instance = null;
    }
  }

  private setupAppStateListener(): void {
    this.appStateSubscription = AppState.addEventListener(
      'change',
      this.handleAppStateChange,
    );
  }

  private backgrounded = false;

  private handleAppStateChange = (nextAppState: AppStateStatus): void => {
    if (nextAppState === 'active') {
      this.backgrounded = false;
      if (!arePolymarketRequestsPaused()) this.reconnectAll();
    } else if (nextAppState === 'background') {
      this.backgrounded = true;
      this.disconnectAll();
    }
  };

  private getErrorContext(
    method: string,
    channel: WebSocketChannel,
    extra?: Record<string, unknown>,
  ): LoggerErrorOptions {
    return {
      tags: {
        feature: PREDICT_CONSTANTS.FEATURE_NAME,
        provider: POLYMARKET_PROVIDER_ID,
        channel,
      },
      context: {
        name: 'WebSocketManager',
        data: {
          method,
          ...extra,
        },
      },
    };
  }

  private toError(error: unknown): Error {
    return error instanceof Error ? error : new Error(String(error));
  }

  subscribeToGame(gameId: string, callback: GameUpdateCallback): () => void {
    let callbacks = this.gameSubscriptions.get(gameId);
    if (!callbacks) {
      callbacks = new Set();
      this.gameSubscriptions.set(gameId, callbacks);
    }
    callbacks.add(callback);

    this.ensureSportsConnection();

    return () => {
      const _callbacks = this.gameSubscriptions.get(gameId);
      if (_callbacks) {
        _callbacks.delete(callback);
        if (_callbacks.size === 0) {
          this.gameSubscriptions.delete(gameId);
        }
      }

      if (this.gameSubscriptions.size === 0) {
        this.disconnectSports();
      }
    };
  }

  private ensureSportsConnection(): void {
    if (this.sportsWs?.readyState === WebSocket.OPEN) {
      return;
    }
    if (this.sportsWs?.readyState === WebSocket.CONNECTING) {
      return;
    }

    this.connectSports();
  }

  private connectSports(): void {
    if (arePolymarketRequestsPaused()) return;
    this.cleanupSportsConnection();

    try {
      this.sportsWs = new WebSocket(SPORTS_WS_URL);

      this.sportsWs.onopen = () => {
        this.sportsReconnectAttempts = 0;
        this.startSportsPing();
        this.startSportsHeartbeat();
        this.emitConnectionStatusIfChanged();
      };

      this.sportsWs.onclose = () => {
        this.stopSportsPing();
        this.emitConnectionStatusIfChanged();
        this.scheduleSportsReconnect();
      };

      this.sportsWs.onerror = () => {
        DevLogger.log('WebSocketManager: sports WebSocket onerror fired', {
          reconnectAttempts: this.sportsReconnectAttempts,
        });
      };

      this.sportsWs.onmessage = this.handleSportsMessage;
    } catch (error) {
      DevLogger.log('WebSocketManager: Failed to connect to sports WebSocket', {
        error,
      });
      Logger.error(
        this.toError(error),
        this.getErrorContext('connectSports', 'sports', {
          reconnectAttempts: this.sportsReconnectAttempts,
        }),
      );
      this.scheduleSportsReconnect();
    }
  }

  private parseSportsMessageData(
    eventData: WebSocketMessageEvent['data'],
  ): SportsWebSocketEvent | undefined {
    if (typeof eventData !== 'string') {
      DevLogger.log('WebSocketManager: Ignoring non-string sports message', {
        dataType: typeof eventData,
      });
      return undefined;
    }

    const message = eventData.trim();

    if (!message || message === 'PONG' || message === 'PING') {
      return undefined;
    }

    try {
      return JSON.parse(message) as SportsWebSocketEvent;
    } catch (error) {
      DevLogger.log('WebSocketManager: Ignoring non-JSON sports message', {
        error,
        bodySnippet: message.slice(0, 200),
      });
      return undefined;
    }
  }

  private handleSportsMessage = (event: WebSocketMessageEvent): void => {
    // Any byte from the server (game data or PONG) proves the socket is alive.
    this.sportsLastMessageAt = Date.now();

    const data = this.parseSportsMessageData(event.data);

    if (!data) {
      return;
    }

    try {
      const gameId = String(data.gameId);

      const callbacks = this.gameSubscriptions.get(gameId);
      if (!callbacks || callbacks.size === 0) {
        return;
      }

      const update: GameUpdate = {
        gameId,
        score: data.score,
        elapsed: data.elapsed,
        period: data.period as PredictGamePeriod,
        status: this.deriveGameStatus(data),
        turn: data.turn,
      };

      GameCache.getInstance().updateGame(gameId, update);
      callbacks.forEach((callback) => callback(update));
    } catch (error) {
      DevLogger.log('WebSocketManager: Failed to parse sports message', {
        error,
      });
      Logger.error(
        this.toError(error),
        this.getErrorContext('handleSportsMessage', 'sports'),
      );
    }
  };

  private deriveGameStatus(event: SportsWebSocketEvent): PredictGameStatus {
    if (event.ended) {
      return 'ended';
    }
    if (event.live) {
      return 'ongoing';
    }
    return 'scheduled';
  }

  private scheduleSportsReconnect(): void {
    if (this.gameSubscriptions.size === 0) {
      return;
    }

    if (this.sportsReconnectTimeout) {
      return;
    }

    // Unlike market/RTDS, sports reconnects indefinitely while game
    // subscriptions exist. Giving up permanently left scores frozen until the
    // app was fully restarted (PRED-1334); the capped delay bounds the retry
    // rate instead of an attempt budget.
    const attemptNumber = this.sportsReconnectAttempts + 1;
    const delay = Math.min(
      RECONNECT_DELAY_MS * attemptNumber,
      MAX_RECONNECT_DELAY_MS,
    );

    this.sportsReconnectTimeout = setTimeout(() => {
      this.sportsReconnectTimeout = null;
      this.sportsReconnectAttempts++;
      this.connectSports();
    }, delay);
  }

  private startSportsPing(): void {
    this.sportsPingInterval = setInterval(() => {
      if (this.sportsWs?.readyState === WebSocket.OPEN) {
        this.sportsWs.send('PING');
      }
    }, PING_INTERVAL_MS);
  }

  private stopSportsPing(): void {
    if (this.sportsPingInterval) {
      clearInterval(this.sportsPingInterval);
      this.sportsPingInterval = null;
    }
  }

  /**
   * Detects a silently-dead sports socket. The sports server streams game
   * updates for every live game worldwide and never sends a close frame when
   * the connection dies half-open (network switch, NAT timeout), so without
   * this check the client keeps a dead socket and scores freeze until the app
   * is restarted (PRED-1334). The sports stream is chatty whenever any game is
   * live, so a SPORTS_STALE_THRESHOLD_MS silence window reliably indicates a
   * dead socket; forcing a reconnect is cheap because the stream needs no
   * subscribe handshake.
   */
  private startSportsHeartbeat(): void {
    this.sportsLastMessageAt = Date.now();
    this.sportsHeartbeatInterval = setInterval(() => {
      if (this.sportsWs?.readyState !== WebSocket.OPEN) {
        return;
      }
      const sinceLast = Date.now() - this.sportsLastMessageAt;
      if (sinceLast > SPORTS_STALE_THRESHOLD_MS) {
        DevLogger.log(
          'WebSocketManager: sports WebSocket stale, forcing reconnect',
          { sinceLast, threshold: SPORTS_STALE_THRESHOLD_MS },
        );
        this.sportsHeartbeatTimeouts++;
        // Only the second timeout in a staleness episode reaches Sentry: the
        // first is usually a transient blip, and since sports reconnects
        // indefinitely a persistent outage would otherwise emit one error per
        // reconnect cycle.
        if (this.sportsHeartbeatTimeouts === 2) {
          Logger.error(
            new Error('WebSocketManager: sports WebSocket heartbeat timeout'),
            this.getErrorContext('sportsHeartbeat', 'sports', {
              sinceLastMessageMs: sinceLast,
              thresholdMs: SPORTS_STALE_THRESHOLD_MS,
              heartbeatTimeouts: this.sportsHeartbeatTimeouts,
            }),
          );
        } else {
          DevLogger.log(
            'WebSocketManager: sports WebSocket stale (transient timeout)',
            { sinceLast, threshold: SPORTS_STALE_THRESHOLD_MS },
          );
        }
        this.sportsWs.close();
      }
    }, HEARTBEAT_CHECK_INTERVAL_MS);
  }

  private stopSportsHeartbeat(): void {
    if (this.sportsHeartbeatInterval) {
      clearInterval(this.sportsHeartbeatInterval);
      this.sportsHeartbeatInterval = null;
    }
  }

  private cleanupSportsConnection(): void {
    this.stopSportsPing();
    this.stopSportsHeartbeat();

    if (this.sportsReconnectTimeout) {
      clearTimeout(this.sportsReconnectTimeout);
      this.sportsReconnectTimeout = null;
    }

    if (this.sportsWs) {
      this.sportsWs.onopen = null;
      this.sportsWs.onclose = null;
      this.sportsWs.onerror = null;
      this.sportsWs.onmessage = null;

      if (
        this.sportsWs.readyState === WebSocket.OPEN ||
        this.sportsWs.readyState === WebSocket.CONNECTING
      ) {
        this.sportsWs.close();
      }
      this.sportsWs = null;
      this.emitConnectionStatusIfChanged();
    }
  }

  private disconnectSports(): void {
    this.cleanupSportsConnection();
    this.sportsReconnectAttempts = 0;
    this.sportsHeartbeatTimeouts = 0;
  }

  subscribeToMarketPrices(
    tokenIds: string[],
    callback: PriceUpdateCallback,
  ): () => void {
    const subscriptionKey = [...tokenIds]
      .sort((a, b) => a.localeCompare(b))
      .join(',');

    let callbacks = this.priceSubscriptions.get(subscriptionKey);
    if (!callbacks) {
      callbacks = new Set();
      this.priceSubscriptions.set(subscriptionKey, callbacks);
      this.priceSubscriptionTokenSets.set(
        subscriptionKey,
        new Set(subscriptionKey.split(',').filter(Boolean)),
      );
    }
    callbacks.add(callback);

    this.ensureMarketConnection(tokenIds);

    const cachedUpdates: PriceUpdate[] = [];
    tokenIds.forEach((tokenId) => {
      const cached = this.marketPriceCache.get(tokenId);
      if (cached) {
        cachedUpdates.push(cached);
      }
    });
    if (cachedUpdates.length > 0) {
      try {
        callback(cachedUpdates);
      } catch (error) {
        DevLogger.log(
          'WebSocketManager: Market price subscriber failed on cached snapshot delivery',
          {
            error,
            subscriptionKey,
          },
        );
        Logger.error(
          this.toError(error),
          this.getErrorContext('subscribeToMarketPrices', 'market', {
            subscriptionKey,
            snapshotSize: cachedUpdates.length,
          }),
        );
      }
    }

    return () => {
      const subscriptionCallbacks =
        this.priceSubscriptions.get(subscriptionKey);
      if (subscriptionCallbacks) {
        subscriptionCallbacks.delete(callback);
        if (subscriptionCallbacks.size === 0) {
          this.priceSubscriptions.delete(subscriptionKey);
          this.priceSubscriptionTokenSets.delete(subscriptionKey);
          const remainingPriceTokenIds = this.getSubscribedMarketTokenIds();
          const tokenIdsToUnsubscribe = tokenIds.filter(
            (tokenId) =>
              !remainingPriceTokenIds.has(tokenId) &&
              !this.orderbookSubscriptions.has(tokenId),
          );
          if (tokenIdsToUnsubscribe.length > 0) {
            this.sendMarketUnsubscribe(tokenIdsToUnsubscribe);
          }
        }
      }

      if (
        this.priceSubscriptions.size === 0 &&
        this.orderbookSubscriptions.size === 0
      ) {
        this.disconnectMarket();
      }
    };
  }

  subscribeToOrderbook(
    tokenId: string,
    callback: OrderbookCallback,
  ): () => void {
    let callbacks = this.orderbookSubscriptions.get(tokenId);
    if (!callbacks) {
      callbacks = new Set();
      this.orderbookSubscriptions.set(tokenId, callbacks);
    }
    callbacks.add(callback);

    this.ensureMarketConnection([tokenId]);

    // Replay cached snapshot to late subscribers so they render without waiting
    // for the next WS book event.
    const cached = this.orderbookState.get(tokenId);
    if (cached) {
      try {
        callback(this.buildOrderbookSnapshot(tokenId, cached));
      } catch (error) {
        DevLogger.log('WebSocketManager: Orderbook subscriber failed', {
          error,
          tokenId,
        });
      }
    }

    return () => {
      const subscriptionCallbacks = this.orderbookSubscriptions.get(tokenId);
      if (subscriptionCallbacks) {
        subscriptionCallbacks.delete(callback);
        if (subscriptionCallbacks.size === 0) {
          this.orderbookSubscriptions.delete(tokenId);
          this.orderbookState.delete(tokenId);
          this.orderbookPendingEmit.delete(tokenId);
          const pendingTimer = this.orderbookEmitTimers.get(tokenId);
          if (pendingTimer) {
            clearTimeout(pendingTimer);
            this.orderbookEmitTimers.delete(tokenId);
          }
          const remainingPriceTokenIds = this.getSubscribedMarketTokenIds();
          if (!remainingPriceTokenIds.has(tokenId)) {
            this.sendMarketUnsubscribe([tokenId]);
          }
        }
      }

      if (
        this.priceSubscriptions.size === 0 &&
        this.orderbookSubscriptions.size === 0
      ) {
        this.disconnectMarket();
      }
    };
  }

  /**
   * Seed the orderbook cache with a REST snapshot before WS book events arrive.
   * REST returns `bids` ascending and `asks` descending; the cached price/size
   * maps are unordered, and {@link buildOrderbookSnapshot} re-sorts on emit
   * (bids desc, asks asc).
   *
   * No-ops in two cases: when no subscriber is registered for the token (the
   * consumer unsubscribed before REST resolved), and when a WS `book` event
   * has already populated the cache (the WS push is by definition newer than
   * the REST snapshot that started in parallel, so seeding here would
   * visually regress the depth chart until the next WS event arrives).
   */
  public seedOrderbookSnapshot(tokenId: string, book: OrderBook): void {
    if (!this.orderbookSubscriptions.has(tokenId)) {
      return;
    }
    if (this.orderbookState.has(tokenId)) {
      return;
    }

    const bids = new Map<string, number>();
    book.bids?.forEach((level) => {
      const size = parseFloat(level.size);
      if (Number.isFinite(size) && size > 0) {
        bids.set(level.price, size);
      }
    });
    const asks = new Map<string, number>();
    book.asks?.forEach((level) => {
      const size = parseFloat(level.size);
      if (Number.isFinite(size) && size > 0) {
        asks.set(level.price, size);
      }
    });

    this.orderbookState.set(tokenId, {
      bids,
      asks,
      timestamp: Date.now(),
    });

    this.emitOrderbookSnapshot(tokenId);
  }

  private buildOrderbookSnapshot(
    tokenId: string,
    cached: {
      bids: Map<string, number>;
      asks: Map<string, number>;
      timestamp: number;
    },
  ): OrderbookSnapshot {
    const bids: OrderbookLevel[] = [];
    cached.bids.forEach((size, price) => {
      const numericPrice = parseFloat(price);
      if (Number.isFinite(numericPrice)) {
        bids.push({ price: numericPrice, size });
      }
    });
    bids.sort((a, b) => b.price - a.price);

    const asks: OrderbookLevel[] = [];
    cached.asks.forEach((size, price) => {
      const numericPrice = parseFloat(price);
      if (Number.isFinite(numericPrice)) {
        asks.push({ price: numericPrice, size });
      }
    });
    asks.sort((a, b) => a.price - b.price);

    return {
      tokenId,
      bids,
      asks,
      timestamp: cached.timestamp,
    };
  }

  /**
   * Throttle market price fan-out with a leading + trailing edge, mirroring
   * {@link scheduleOrderbookEmit}. The first change in a window is delivered
   * immediately; subsequent changes within the window are batched and flushed
   * once when the window closes.
   */
  private scheduleMarketPriceEmit(): void {
    if (this.marketPriceEmitTimer === null) {
      this.flushMarketPriceUpdates();
      this.marketPriceEmitTimer = setTimeout(() => {
        this.marketPriceEmitTimer = null;
        if (this.marketPricePendingTokenIds.size > 0) {
          this.flushMarketPriceUpdates();
        }
      }, MARKET_PRICE_EMIT_THROTTLE_MS);
    }
  }

  private flushMarketPriceUpdates(): void {
    if (this.marketPricePendingTokenIds.size === 0) {
      return;
    }

    const changedTokenIds = this.marketPricePendingTokenIds;
    this.marketPricePendingTokenIds = new Set();

    this.priceSubscriptions.forEach((callbacks, key) => {
      if (callbacks.size === 0) {
        return;
      }
      const subscribedTokenIds = this.priceSubscriptionTokenSets.get(key);
      if (!subscribedTokenIds) {
        return;
      }

      const relevantUpdates: PriceUpdate[] = [];
      changedTokenIds.forEach((tokenId) => {
        if (subscribedTokenIds.has(tokenId)) {
          const cached = this.marketPriceCache.get(tokenId);
          if (cached) {
            relevantUpdates.push(cached);
          }
        }
      });

      if (relevantUpdates.length === 0) {
        return;
      }

      callbacks.forEach((callback) => {
        try {
          callback(relevantUpdates);
        } catch (error) {
          DevLogger.log('WebSocketManager: Market price subscriber failed', {
            error,
            subscriptionKey: key,
          });
          Logger.error(
            this.toError(error),
            this.getErrorContext('flushMarketPriceUpdates', 'market', {
              subscriptionKey: key,
            }),
          );
        }
      });
    });
  }

  private emitOrderbookSnapshot(tokenId: string): void {
    const cached = this.orderbookState.get(tokenId);
    const callbacks = this.orderbookSubscriptions.get(tokenId);
    if (!cached || !callbacks || callbacks.size === 0) {
      return;
    }

    const snapshot = this.buildOrderbookSnapshot(tokenId, cached);
    callbacks.forEach((callback) => {
      try {
        callback(snapshot);
      } catch (error) {
        DevLogger.log('WebSocketManager: Orderbook subscriber failed', {
          error,
          tokenId,
        });
      }
    });
  }

  private scheduleOrderbookEmit(tokenId: string): void {
    // Emit immediately if no timer is active (first emit per window is instant).
    if (!this.orderbookEmitTimers.has(tokenId)) {
      this.emitOrderbookSnapshot(tokenId);
      const timer = setTimeout(() => {
        this.orderbookEmitTimers.delete(tokenId);
        if (this.orderbookPendingEmit.delete(tokenId)) {
          this.emitOrderbookSnapshot(tokenId);
        }
      }, ORDERBOOK_EMIT_THROTTLE_MS);
      this.orderbookEmitTimers.set(tokenId, timer);
      return;
    }

    // A timer is already active; mark a trailing emit.
    this.orderbookPendingEmit.add(tokenId);
  }

  subscribeToCryptoPrices(
    symbols: string[],
    callback: CryptoPriceUpdateCallback,
    options?: CryptoPriceSubscriptionOptions,
  ): () => void {
    const subscriptionKey = getCryptoSubscriptionKey(symbols, options);
    const topic = getRtdsTopic(options);
    const topicAlreadySubscribed = Array.from(
      this.cryptoPriceSubscriptions.keys(),
    ).some((key) => parseCryptoSubscriptionKey(key).topic === topic);

    let callbacks = this.cryptoPriceSubscriptions.get(subscriptionKey);
    if (!callbacks) {
      callbacks = new Set();
      this.cryptoPriceSubscriptions.set(subscriptionKey, callbacks);
    }
    callbacks.add(callback);

    if (this.cryptoFeedMode === 'polybolt') {
      this.syncPolyboltSubscriptions();
    } else {
      this.ensureRtdsConnection(
        topicAlreadySubscribed ? [] : [{ topic, type: 'update' }],
      );
    }

    return () => {
      const _callbacks = this.cryptoPriceSubscriptions.get(subscriptionKey);
      if (_callbacks) {
        _callbacks.delete(callback);
        if (_callbacks.size === 0) {
          this.cryptoPriceSubscriptions.delete(subscriptionKey);
          const topicStillSubscribed = Array.from(
            this.cryptoPriceSubscriptions.keys(),
          ).some((key) => parseCryptoSubscriptionKey(key).topic === topic);
          if (this.cryptoFeedMode === 'polybolt') {
            this.syncPolyboltSubscriptions();
          } else if (!topicStillSubscribed) {
            this.sendRtdsUnsubscribe([{ topic, type: 'update' }]);
          }
        }
      }

      if (this.cryptoPriceSubscriptions.size === 0) {
        if (this.cryptoFeedMode === 'polybolt') {
          this.polyboltFeed.disconnect();
        } else {
          this.disconnectRtds();
        }
      }
    };
  }

  private syncPolyboltSubscriptions(): void {
    const subscriptions = new Map<string, PolyBoltSubscription>();
    this.cryptoPriceSubscriptions.forEach((_callbacks, key) => {
      const { topic, symbols, provider } = parseCryptoSubscriptionKey(key);
      const topicChannel = this.polyboltChannelForTopic(topic);
      if (!topicChannel) {
        return;
      }

      symbols.forEach((symbol) => {
        const wireSymbol = toPolyboltWireSymbol(symbol);
        if (!wireSymbol) {
          return;
        }

        // Callers subscribe to `xau/usd` like any crypto symbol; PolyBolt
        // serves metals on `price.equity`.
        const channel = toPolyboltChannel(topicChannel, wireSymbol);
        const subscription: PolyBoltSubscription = {
          channel,
          callerSymbol: symbol,
          wireSymbol,
          ...(provider && { provider }),
        };
        subscriptions.set(
          `${channel}|${wireSymbol}|${provider ?? ''}`,
          subscription,
        );
      });
    });
    this.polyboltFeed.setSubscriptions(Array.from(subscriptions.values()));
  }

  private polyboltChannelForTopic(topic: string): PolyBoltChannel | undefined {
    if (topic === RTDS_CRYPTO_PRICES_CHAINLINK_TOPIC) {
      return 'price.crypto';
    }
    if (
      topic === RTDS_CRYPTO_PRICES_TWAP_TOPICS[30] ||
      topic === RTDS_CRYPTO_PRICES_TWAP_TOPICS[60]
    ) {
      return 'price.crypto.twap';
    }
    return undefined;
  }

  private subscriptionMatchesPolybolt(
    key: string,
    channel: PolyBoltChannel,
    symbol: string,
    provider: CryptoPriceProvider | undefined,
  ): boolean {
    const parsedSubscription = parseCryptoSubscriptionKey(key);
    if (
      parsedSubscription.provider !== provider ||
      !parsedSubscription.symbols.includes(symbol)
    ) {
      return false;
    }

    const topicChannel = this.polyboltChannelForTopic(parsedSubscription.topic);
    const wireSymbol = toPolyboltWireSymbol(symbol);
    if (!topicChannel || !wireSymbol) {
      return false;
    }

    return toPolyboltChannel(topicChannel, wireSymbol) === channel;
  }

  private invokeCryptoPriceCallbacks(
    channel: PolyBoltChannel,
    update: CryptoPriceUpdate,
    provider: CryptoPriceProvider | undefined,
  ): void {
    this.cryptoPriceSubscriptions.forEach((callbacks, key) => {
      if (
        !this.subscriptionMatchesPolybolt(key, channel, update.symbol, provider)
      ) {
        return;
      }

      callbacks.forEach((callback) => {
        try {
          callback(update);
        } catch (error) {
          DevLogger.log('WebSocketManager: Crypto price subscriber failed', {
            error,
            symbol: update.symbol,
          });
        }
      });
    });
  }

  private ensureMarketConnection(tokenIds: string[]): void {
    if (this.marketWs?.readyState === WebSocket.OPEN) {
      this.sendMarketSubscriptionUpdate(tokenIds);
      return;
    }
    if (this.marketWs?.readyState === WebSocket.CONNECTING) {
      return;
    }

    this.connectMarket();
  }

  private connectMarket(): void {
    if (arePolymarketRequestsPaused()) return;
    this.cleanupMarketConnection();

    try {
      this.marketWs = new WebSocket(MARKET_WS_URL);

      this.marketWs.onopen = () => {
        this.marketReconnectAttempts = 0;
        this.startMarketPing();
        this.startMarketHeartbeat();
        this.resubscribeAllMarkets();
        this.emitConnectionStatusIfChanged();
      };

      this.marketWs.onclose = () => {
        this.stopMarketPing();
        this.stopMarketHeartbeat();
        this.emitConnectionStatusIfChanged();
        this.scheduleMarketReconnect();
      };

      this.marketWs.onerror = () => {
        DevLogger.log('WebSocketManager: market WebSocket onerror fired', {
          reconnectAttempts: this.marketReconnectAttempts,
        });
      };

      this.marketWs.onmessage = this.handleMarketMessage;
    } catch (error) {
      DevLogger.log('WebSocketManager: Failed to connect to market WebSocket', {
        error,
      });
      Logger.error(
        this.toError(error),
        this.getErrorContext('connectMarket', 'market', {
          reconnectAttempts: this.marketReconnectAttempts,
        }),
      );
      this.scheduleMarketReconnect();
    }
  }

  private parseMarketMessageData(
    eventData: WebSocketMessageEvent['data'],
  ): MarketWebSocketEvent | undefined {
    if (typeof eventData !== 'string') {
      DevLogger.log('WebSocketManager: Ignoring non-string market message', {
        dataType: typeof eventData,
      });
      return undefined;
    }

    const message = eventData.trim();

    if (!message || message === 'PONG' || message === 'PING') {
      return undefined;
    }

    let parsedMessage: unknown;
    try {
      parsedMessage = JSON.parse(message);
    } catch (error) {
      DevLogger.log('WebSocketManager: Ignoring non-JSON market message', {
        error,
        bodySnippet: message.slice(0, 200),
      });
      return undefined;
    }

    const data = toMarketWebSocketEvent(parsedMessage);
    if (!data) {
      DevLogger.log('WebSocketManager: Ignoring invalid market message', {
        bodySnippet: message.slice(0, 200),
      });
    }
    return data;
  }

  private handleMarketMessage = (event: WebSocketMessageEvent): void => {
    this.marketLastMessageAt = Date.now();

    const data = this.parseMarketMessageData(event.data);

    if (!data) {
      return;
    }

    try {
      if (data.event_type === 'book' && data.asset_id) {
        this.handleBookEvent(data);
        return;
      }

      if (data.event_type !== 'price_change' || !data.price_changes) {
        return;
      }

      const updates: PriceUpdate[] = [];
      for (const change of data.price_changes) {
        // Elements are not schema-validated in the hot parse path (see
        // `toMarketWebSocketEvent`) — guard here instead.
        if (!change || typeof change.asset_id !== 'string') {
          continue;
        }
        updates.push({
          tokenId: change.asset_id,
          price: parseFloat(change.price) || 0,
          bestBid: parseFloat(change.best_bid) || 0,
          bestAsk: parseFloat(change.best_ask) || 0,
        });
      }

      updates.forEach((update) => {
        this.marketPriceCache.set(update.tokenId, update);
        this.marketPricePendingTokenIds.add(update.tokenId);
      });

      // Coalesce emission instead of fanning out synchronously on every
      // message. Live odds stream far faster than the UI needs to render.
      this.scheduleMarketPriceEmit();

      // Intentionally NOT forwarding `price_change` to orderbook subscribers.
      // The payload only carries `best_bid` / `best_ask` (no per-level
      // size), so we have nothing to insert into the cached book — we could
      // only PRUNE crossed levels, which leaves the chart showing a
      // wider-than-real spread until the next full `book` event. Waiting
      // for the next `book` event (typically <1s) is preferable to emitting
      // a knowingly stale snapshot.
    } catch (error) {
      DevLogger.log('WebSocketManager: Failed to parse market message', {
        error,
      });
      Logger.error(
        this.toError(error),
        this.getErrorContext('handleMarketMessage', 'market'),
      );
    }
  };

  private handleBookEvent(data: MarketWebSocketEvent): void {
    if (!data.asset_id) {
      return;
    }
    if (!this.orderbookSubscriptions.has(data.asset_id)) {
      return;
    }

    // Levels are not schema-validated in the hot parse path (see
    // `toMarketWebSocketEvent`) — guard each level here instead.
    const bids = new Map<string, number>();
    data.bids?.forEach((level) => {
      if (!level || typeof level.price !== 'string') {
        return;
      }
      const size = parseFloat(level.size);
      if (Number.isFinite(size) && size > 0) {
        bids.set(level.price, size);
      }
    });
    const asks = new Map<string, number>();
    data.asks?.forEach((level) => {
      if (!level || typeof level.price !== 'string') {
        return;
      }
      const size = parseFloat(level.size);
      if (Number.isFinite(size) && size > 0) {
        asks.set(level.price, size);
      }
    });

    this.orderbookState.set(data.asset_id, {
      bids,
      asks,
      timestamp: Date.now(),
    });

    this.scheduleOrderbookEmit(data.asset_id);
  }

  private sendInitialMarketSubscription(tokenIds: string[]): void {
    if (this.marketWs?.readyState !== WebSocket.OPEN) {
      return;
    }

    this.marketWs.send(
      JSON.stringify({
        type: 'market',
        assets_ids: tokenIds,
      }),
    );
  }

  private sendMarketSubscriptionUpdate(tokenIds: string[]): void {
    if (this.marketWs?.readyState !== WebSocket.OPEN) {
      return;
    }

    this.marketWs.send(
      JSON.stringify({
        operation: 'subscribe',
        assets_ids: tokenIds,
      }),
    );
  }

  private sendMarketUnsubscribe(tokenIds: string[]): void {
    // Nobody listens to these tokens any more, so their cached quote stops
    // updating. Drop it so a later subscriber is not replayed a stale price.
    tokenIds.forEach((tokenId) => this.marketPriceCache.delete(tokenId));

    if (this.marketWs?.readyState !== WebSocket.OPEN) {
      return;
    }

    this.marketWs.send(
      JSON.stringify({
        operation: 'unsubscribe',
        assets_ids: tokenIds,
      }),
    );
  }

  private getSubscribedMarketTokenIds(): Set<string> {
    const subscribedTokenIds = new Set<string>();

    this.priceSubscriptions.forEach((_, key) => {
      key.split(',').forEach((tokenId) => {
        if (tokenId) {
          subscribedTokenIds.add(tokenId);
        }
      });
    });

    return subscribedTokenIds;
  }

  private resubscribeAllMarkets(): void {
    const allTokenIds = this.getSubscribedMarketTokenIds();
    this.orderbookSubscriptions.forEach((_, tokenId) => {
      allTokenIds.add(tokenId);
    });

    if (allTokenIds.size > 0) {
      this.sendInitialMarketSubscription(Array.from(allTokenIds));
    }
  }

  private scheduleMarketReconnect(): void {
    if (
      this.priceSubscriptions.size === 0 &&
      this.orderbookSubscriptions.size === 0
    ) {
      return;
    }

    if (this.marketReconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
      return;
    }

    if (this.marketReconnectTimeout) {
      return;
    }

    const attemptNumber = this.marketReconnectAttempts + 1;
    const delay = RECONNECT_DELAY_MS * attemptNumber;

    this.marketReconnectTimeout = setTimeout(() => {
      this.marketReconnectTimeout = null;
      this.marketReconnectAttempts++;
      this.connectMarket();
    }, delay);
  }

  private startMarketPing(): void {
    this.marketPingInterval = setInterval(() => {
      if (this.marketWs?.readyState === WebSocket.OPEN) {
        this.marketWs.send('PING');
      }
    }, PING_INTERVAL_MS);
  }

  private stopMarketPing(): void {
    if (this.marketPingInterval) {
      clearInterval(this.marketPingInterval);
      this.marketPingInterval = null;
    }
  }

  private startMarketHeartbeat(): void {
    this.marketLastMessageAt = Date.now();
    this.marketHeartbeatInterval = setInterval(() => {
      if (this.marketWs?.readyState !== WebSocket.OPEN) {
        return;
      }
      const sinceLast = Date.now() - this.marketLastMessageAt;
      if (sinceLast > MARKET_STALE_THRESHOLD_MS) {
        DevLogger.log(
          'WebSocketManager: market WebSocket stale, forcing reconnect',
          { sinceLast, threshold: MARKET_STALE_THRESHOLD_MS },
        );
        Logger.error(
          new Error('WebSocketManager: market WebSocket heartbeat timeout'),
          this.getErrorContext('marketHeartbeat', 'market', {
            sinceLastMessageMs: sinceLast,
            thresholdMs: MARKET_STALE_THRESHOLD_MS,
          }),
        );
        this.marketWs.close();
      }
    }, HEARTBEAT_CHECK_INTERVAL_MS);
  }

  private stopMarketHeartbeat(): void {
    if (this.marketHeartbeatInterval) {
      clearInterval(this.marketHeartbeatInterval);
      this.marketHeartbeatInterval = null;
    }
  }

  private cleanupMarketConnection(): void {
    this.stopMarketPing();
    this.stopMarketHeartbeat();

    if (this.marketReconnectTimeout) {
      clearTimeout(this.marketReconnectTimeout);
      this.marketReconnectTimeout = null;
    }

    if (this.marketWs) {
      this.marketWs.onopen = null;
      this.marketWs.onclose = null;
      this.marketWs.onerror = null;
      this.marketWs.onmessage = null;

      if (
        this.marketWs.readyState === WebSocket.OPEN ||
        this.marketWs.readyState === WebSocket.CONNECTING
      ) {
        this.marketWs.close();
      }
      this.marketWs = null;
      this.emitConnectionStatusIfChanged();
    }
  }

  private disconnectMarket(): void {
    this.cleanupMarketConnection();
    this.marketReconnectAttempts = 0;
    this.marketPriceCache.clear();
    if (this.marketPriceEmitTimer) {
      clearTimeout(this.marketPriceEmitTimer);
      this.marketPriceEmitTimer = null;
    }
    this.marketPricePendingTokenIds.clear();
    // Drop cached orderbook state so a future reconnect doesn't replay a
    // stale snapshot to subscribers. The provider's REST bootstrap and the
    // next live `book` event will repopulate. Also flush throttle timers so
    // they don't fire after the socket is closed.
    this.orderbookState.clear();
    this.orderbookEmitTimers.forEach((timer) => clearTimeout(timer));
    this.orderbookEmitTimers.clear();
    this.orderbookPendingEmit.clear();
  }

  private ensureRtdsConnection(subscriptions: RtdsSubscription[]): void {
    if (this.rtdsWs?.readyState === WebSocket.OPEN) {
      this.sendRtdsSubscribe(subscriptions);
      return;
    }
    if (this.rtdsWs?.readyState === WebSocket.CONNECTING) {
      return;
    }

    this.connectRtds();
  }

  private connectRtds(): void {
    if (arePolymarketRequestsPaused()) return;
    this.cleanupRtdsConnection();

    try {
      this.rtdsWs = new WebSocket(RTDS_WS_URL);

      this.rtdsWs.onopen = () => {
        this.rtdsReconnectAttempts = 0;
        this.startRtdsPing();
        this.startRtdsHeartbeat();
        this.resubscribeAllRtds();
        this.emitConnectionStatusIfChanged();
      };

      this.rtdsWs.onclose = () => {
        this.stopRtdsPing();
        this.stopRtdsHeartbeat();
        this.emitConnectionStatusIfChanged();
        this.scheduleRtdsReconnect();
      };

      this.rtdsWs.onerror = () => {
        DevLogger.log('WebSocketManager: RTDS WebSocket onerror fired', {
          reconnectAttempts: this.rtdsReconnectAttempts,
        });
      };

      this.rtdsWs.onmessage = this.handleRtdsMessage;
    } catch (error) {
      DevLogger.log('WebSocketManager: Failed to connect to RTDS WebSocket', {
        error,
      });
      Logger.error(
        this.toError(error),
        this.getErrorContext('connectRtds', 'rtds', {
          reconnectAttempts: this.rtdsReconnectAttempts,
        }),
      );
      this.scheduleRtdsReconnect();
    }
  }

  private handleRtdsMessage = (event: WebSocketMessageEvent): void => {
    this.rtdsLastMessageAt = Date.now();

    try {
      if (event.data === 'pong' || event.data === '') {
        return;
      }

      const data: RtdsWebSocketEvent = JSON.parse(event.data);

      if (
        (data.topic !== RTDS_CRYPTO_PRICES_CHAINLINK_TOPIC &&
          !Object.values(RTDS_CRYPTO_PRICES_TWAP_TOPICS).includes(
            data.topic as (typeof RTDS_CRYPTO_PRICES_TWAP_TOPICS)[30 | 60],
          )) ||
        data.type !== 'update' ||
        !data.payload
      ) {
        return;
      }

      const { symbol, timestamp, value } = data.payload;
      const twapWindowSeconds =
        data.topic === RTDS_CRYPTO_PRICES_TWAP_TOPICS[30]
          ? 30
          : data.topic === RTDS_CRYPTO_PRICES_TWAP_TOPICS[60]
            ? 60
            : undefined;
      if (
        typeof symbol !== 'string' ||
        typeof timestamp !== 'number' ||
        typeof value !== 'number' ||
        (twapWindowSeconds !== undefined &&
          data.payload.window_s !== twapWindowSeconds)
      ) {
        return;
      }
      if (!this.hasCryptoPriceSubscription(data.topic, symbol)) {
        return;
      }

      const bufferKey = `${data.topic}|${symbol}`;
      const latestObservation = twapWindowSeconds
        ? this.latestCryptoObservationByTopicAndSymbol.get(bufferKey)
        : undefined;
      if (
        typeof latestObservation === 'number' &&
        timestamp <= latestObservation
      ) {
        return;
      }
      if (twapWindowSeconds) {
        this.latestCryptoObservationByTopicAndSymbol.set(bufferKey, timestamp);
      }

      const update: CryptoPriceUpdate = {
        symbol,
        price: value,
        timestamp,
        ...(twapWindowSeconds !== undefined && { twapWindowSeconds }),
      };

      this.cryptoPriceBuffer.set(bufferKey, update);
      this.ensureThrottleTimer();
    } catch (error) {
      DevLogger.log('WebSocketManager: Failed to parse RTDS message', {
        error,
      });
      Logger.error(
        this.toError(error),
        this.getErrorContext('handleRtdsMessage', 'rtds'),
      );
    }
  };

  private ensureThrottleTimer(): void {
    if (this.throttleTimer) {
      return;
    }

    this.throttleTimer = setInterval(() => {
      this.flushCryptoPriceBuffer();
    }, CRYPTO_PRICE_EMIT_THROTTLE_MS);
  }

  private flushCryptoPriceBuffer(): void {
    if (this.polyboltLiveBuffer.size > 0) {
      const pending = Array.from(this.polyboltLiveBuffer.values());
      this.polyboltLiveBuffer.clear();
      pending.forEach(({ channel, provider, update }) => {
        this.invokeCryptoPriceCallbacks(channel, update, provider);
      });
    }

    if (this.cryptoPriceBuffer.size === 0) {
      if (this.throttleTimer && this.polyboltLiveBuffer.size === 0) {
        clearInterval(this.throttleTimer);
        this.throttleTimer = null;
      }
      return;
    }

    try {
      this.cryptoPriceSubscriptions.forEach((callbacks, key) => {
        const { topic, symbols } = parseCryptoSubscriptionKey(key);
        const subscribedSymbols = new Set(symbols);

        this.cryptoPriceBuffer.forEach((update, bufferKey) => {
          const separatorIndex = bufferKey.indexOf('|');
          const updateTopic = bufferKey.slice(0, separatorIndex);
          const symbol = bufferKey.slice(separatorIndex + 1);
          if (topic === updateTopic && subscribedSymbols.has(symbol)) {
            callbacks.forEach((callback) => {
              try {
                callback(update);
              } catch (error) {
                DevLogger.log(
                  'WebSocketManager: Crypto price subscriber failed',
                  {
                    error,
                    symbol,
                  },
                );
                Logger.error(
                  this.toError(error),
                  this.getErrorContext('flushCryptoPriceBuffer', 'rtds', {
                    symbol,
                  }),
                );
              }
            });
          }
        });
      });
    } finally {
      this.cryptoPriceBuffer.clear();
    }
  }

  private hasCryptoPriceSubscription(topic: string, symbol: string): boolean {
    let isSubscribed = false;
    this.cryptoPriceSubscriptions.forEach((_, key) => {
      const parsedSubscription = parseCryptoSubscriptionKey(key);
      if (
        parsedSubscription.topic === topic &&
        parsedSubscription.symbols.includes(symbol)
      ) {
        isSubscribed = true;
      }
    });
    return isSubscribed;
  }

  private getRtdsCryptoSubscriptions(): RtdsSubscription[] {
    const subscriptions = new Map<string, RtdsSubscription>();
    this.cryptoPriceSubscriptions.forEach((_, key) => {
      const { topic } = parseCryptoSubscriptionKey(key);
      subscriptions.set(topic, { topic, type: 'update' });
    });
    return Array.from(subscriptions.values()).sort((a, b) =>
      a.topic.localeCompare(b.topic),
    );
  }

  private sendRtdsSubscribe(subscriptions: RtdsSubscription[]): void {
    if (this.rtdsWs?.readyState !== WebSocket.OPEN) {
      return;
    }

    if (subscriptions.length === 0) {
      return;
    }

    const msg = JSON.stringify({
      action: 'subscribe',
      subscriptions,
    });
    this.rtdsWs.send(msg);
  }

  private sendRtdsUnsubscribe(subscriptions: RtdsSubscription[]): void {
    if (this.rtdsWs?.readyState !== WebSocket.OPEN) {
      return;
    }

    if (subscriptions.length === 0) {
      return;
    }

    this.rtdsWs.send(
      JSON.stringify({
        action: 'unsubscribe',
        subscriptions,
      }),
    );
  }

  private resubscribeAllRtds(): void {
    const subscriptions = this.getRtdsCryptoSubscriptions();

    if (subscriptions.length > 0) {
      this.sendRtdsSubscribe(subscriptions);
    }
  }

  private scheduleRtdsReconnect(): void {
    if (this.cryptoPriceSubscriptions.size === 0) {
      return;
    }

    // Cap reconnect attempts from both TCP failures and heartbeat-triggered
    // disconnects to prevent an infinite loop when the server is reachable
    // but not sending data.
    if (
      this.rtdsReconnectAttempts >= MAX_RECONNECT_ATTEMPTS ||
      this.rtdsHeartbeatTimeouts > MAX_RECONNECT_ATTEMPTS
    ) {
      return;
    }

    if (this.rtdsReconnectTimeout) {
      return;
    }

    const attemptNumber = this.rtdsReconnectAttempts + 1;
    const delay = RECONNECT_DELAY_MS * attemptNumber;

    this.rtdsReconnectTimeout = setTimeout(() => {
      this.rtdsReconnectTimeout = null;
      this.rtdsReconnectAttempts++;
      this.connectRtds();
    }, delay);
  }

  private startRtdsPing(): void {
    this.rtdsPingInterval = setInterval(() => {
      if (this.rtdsWs?.readyState === WebSocket.OPEN) {
        this.rtdsWs.send('ping');
      }
    }, RTDS_PING_INTERVAL_MS);
  }

  private stopRtdsPing(): void {
    if (this.rtdsPingInterval) {
      clearInterval(this.rtdsPingInterval);
      this.rtdsPingInterval = null;
    }
  }

  private startRtdsHeartbeat(): void {
    this.rtdsLastMessageAt = Date.now();
    this.rtdsHeartbeatInterval = setInterval(() => {
      if (this.rtdsWs?.readyState !== WebSocket.OPEN) {
        return;
      }
      const sinceLast = Date.now() - this.rtdsLastMessageAt;
      if (sinceLast > RTDS_STALE_THRESHOLD_MS) {
        DevLogger.log(
          'WebSocketManager: RTDS WebSocket stale, forcing reconnect',
          { sinceLast, threshold: RTDS_STALE_THRESHOLD_MS },
        );
        this.rtdsHeartbeatTimeouts++;
        // Only escalate to Sentry if heartbeat timeouts persist after reconnecting,
        // to avoid noisy errors for transient network blips.
        if (this.rtdsHeartbeatTimeouts > 1) {
          Logger.error(
            new Error('WebSocketManager: RTDS WebSocket heartbeat timeout'),
            this.getErrorContext('rtdsHeartbeat', 'rtds', {
              sinceLastMessageMs: sinceLast,
              thresholdMs: RTDS_STALE_THRESHOLD_MS,
              heartbeatTimeouts: this.rtdsHeartbeatTimeouts,
            }),
          );
        } else {
          DevLogger.log(
            'WebSocketManager: RTDS WebSocket stale (first timeout), forcing reconnect',
            { sinceLast, threshold: RTDS_STALE_THRESHOLD_MS },
          );
        }
        this.rtdsWs.close();
      }
    }, HEARTBEAT_CHECK_INTERVAL_MS);
  }

  private stopRtdsHeartbeat(): void {
    if (this.rtdsHeartbeatInterval) {
      clearInterval(this.rtdsHeartbeatInterval);
      this.rtdsHeartbeatInterval = null;
    }
  }

  private cleanupRtdsConnection(): void {
    this.stopRtdsPing();
    this.stopRtdsHeartbeat();

    if (this.throttleTimer) {
      clearInterval(this.throttleTimer);
      this.throttleTimer = null;
    }
    this.cryptoPriceBuffer.clear();
    this.latestCryptoObservationByTopicAndSymbol.clear();

    if (this.rtdsReconnectTimeout) {
      clearTimeout(this.rtdsReconnectTimeout);
      this.rtdsReconnectTimeout = null;
    }

    if (this.rtdsWs) {
      this.rtdsWs.onopen = null;
      this.rtdsWs.onclose = null;
      this.rtdsWs.onerror = null;
      this.rtdsWs.onmessage = null;

      if (
        this.rtdsWs.readyState === WebSocket.OPEN ||
        this.rtdsWs.readyState === WebSocket.CONNECTING
      ) {
        this.rtdsWs.close();
      }
      this.rtdsWs = null;
      this.emitConnectionStatusIfChanged();
    }
  }

  private disconnectRtds(): void {
    this.cleanupRtdsConnection();
    this.rtdsReconnectAttempts = 0;
    this.rtdsHeartbeatTimeouts = 0;
  }

  private reconnectAll(): void {
    this.sportsReconnectAttempts = 0;
    this.marketReconnectAttempts = 0;
    this.rtdsReconnectAttempts = 0;

    if (this.gameSubscriptions.size > 0) {
      this.connectSports();
    }
    if (
      this.priceSubscriptions.size > 0 ||
      this.orderbookSubscriptions.size > 0
    ) {
      this.connectMarket();
    }
    if (this.cryptoPriceSubscriptions.size > 0) {
      if (this.cryptoFeedMode === 'polybolt') {
        this.polyboltFeed.reconnect();
      } else {
        this.rtdsHeartbeatTimeouts = 0;
        this.connectRtds();
      }
    }
  }

  private disconnectAll(): void {
    this.disconnectSports();
    this.disconnectMarket();
    this.disconnectRtds();
    this.polyboltFeed.disconnect();
  }

  cleanup(): void {
    this.unsubscribePause();
    this.disconnectAll();
    this.gameSubscriptions.clear();
    this.priceSubscriptions.clear();
    this.priceSubscriptionTokenSets.clear();
    this.cryptoPriceSubscriptions.clear();
    this.polyboltLiveBuffer.clear();
    this.marketPriceCache.clear();
    this.orderbookSubscriptions.clear();
    this.orderbookState.clear();
    this.orderbookPendingEmit.clear();
    this.orderbookEmitTimers.forEach((timer) => clearTimeout(timer));
    this.orderbookEmitTimers.clear();

    if (this.appStateSubscription) {
      this.appStateSubscription.remove();
      this.appStateSubscription = null;
    }
  }

  /**
   * Subscribe to WebSocket connection-status changes. The callback is invoked
   * immediately with the current status, then only when a channel actually
   * transitions (see {@link emitConnectionStatusIfChanged}).
   *
   * @param callback - Receives the full {@link ConnectionStatus} on each change.
   * @returns Unsubscribe function.
   */
  subscribeToConnectionStatus(callback: ConnectionStatusCallback): () => void {
    this.connectionStatusSubscribers.add(callback);
    const { sportsConnected, marketConnected, rtdsConnected } =
      this.getConnectionStatus();
    callback({ sportsConnected, marketConnected, rtdsConnected });
    return () => {
      this.connectionStatusSubscribers.delete(callback);
    };
  }

  /**
   * Fan out connection status only when the derived booleans changed. Called
   * from every socket open/close and cleanup so reconnect churn does not spam
   * subscribers.
   */
  private emitConnectionStatusIfChanged(): void {
    const { sportsConnected, marketConnected, rtdsConnected } =
      this.getConnectionStatus();
    const previous = this.lastConnectionStatus;
    if (
      previous &&
      previous.sportsConnected === sportsConnected &&
      previous.marketConnected === marketConnected &&
      previous.rtdsConnected === rtdsConnected
    ) {
      return;
    }
    const status: ConnectionStatus = {
      sportsConnected,
      marketConnected,
      rtdsConnected,
    };
    this.lastConnectionStatus = status;
    this.connectionStatusSubscribers.forEach((callback) => callback(status));
  }

  getConnectionStatus(): {
    sportsConnected: boolean;
    marketConnected: boolean;
    rtdsConnected: boolean;
    gameSubscriptionCount: number;
    priceSubscriptionCount: number;
    cryptoPriceSubscriptionCount: number;
    orderbookSubscriptionCount: number;
  } {
    return {
      sportsConnected: this.sportsWs?.readyState === WebSocket.OPEN,
      marketConnected: this.marketWs?.readyState === WebSocket.OPEN,
      rtdsConnected:
        this.cryptoFeedMode === 'polybolt'
          ? this.polyboltFeed.isConnected()
          : this.rtdsWs?.readyState === WebSocket.OPEN,
      gameSubscriptionCount: this.gameSubscriptions.size,
      priceSubscriptionCount: this.priceSubscriptions.size,
      cryptoPriceSubscriptionCount: this.cryptoPriceSubscriptions.size,
      orderbookSubscriptionCount: this.orderbookSubscriptions.size,
    };
  }
}
