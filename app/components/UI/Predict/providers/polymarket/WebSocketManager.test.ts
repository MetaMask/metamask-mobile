import {
  setPolymarketUnavailable,
  resetPolymarketEdgeBlockedForTesting,
} from './edgeBlock';
import { AppState, AppStateStatus } from 'react-native';
import Logger from '../../../../../util/Logger';
import { GameCache } from './GameCache';
import { POLYMARKET_PROVIDER_ID } from './constants';
import { PREDICT_CONSTANTS } from '../../constants/errors';
import { WebSocketManager } from './WebSocketManager';

jest.mock('./GameCache');
jest.mock('../../../../../util/Logger', () => ({
  __esModule: true,
  default: { error: jest.fn(), log: jest.fn() },
}));
const mockedLoggerError = jest.mocked(Logger.error);

const mockGameCacheInstance = {
  updateGame: jest.fn(),
  getGame: jest.fn(),
  overlayOnMarket: jest.fn(),
  overlayOnMarkets: jest.fn(),
  pruneStaleEntries: jest.fn(),
  cleanup: jest.fn(),
  clear: jest.fn(),
  getCacheSize: jest.fn(),
  getCachedGameIds: jest.fn(),
};

(GameCache.getInstance as jest.Mock) = jest.fn(
  () => mockGameCacheInstance as unknown as GameCache,
);
(GameCache.resetInstance as jest.Mock) = jest.fn();

let mockWebSocketInstances: MockWebSocket[] = [];

class MockWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;

  url: string;
  readyState = MockWebSocket.CONNECTING;
  onopen: ((event: Event) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  send = jest.fn();
  close = jest.fn(() => {
    this.readyState = MockWebSocket.CLOSED;
  });

  constructor(url: string) {
    this.url = url;
    mockWebSocketInstances.push(this);
  }

  simulateOpen(): void {
    this.readyState = MockWebSocket.OPEN;
    this.onopen?.({} as Event);
  }

  simulateClose(): void {
    this.readyState = MockWebSocket.CLOSED;
    this.onclose?.({} as CloseEvent);
  }

  simulateMessage(data: object): void {
    this.onmessage?.({ data: JSON.stringify(data) } as MessageEvent);
  }

  simulateRawMessage(data: string): void {
    this.onmessage?.({ data } as MessageEvent);
  }

  simulateError(): void {
    this.onerror?.({} as Event);
  }
}

let appStateCallback: ((state: AppStateStatus) => void) | null = null;
const mockRemoveListener = jest.fn();

const OriginalWebSocket = (
  global as unknown as { WebSocket: typeof MockWebSocket }
).WebSocket;

(global as unknown as { WebSocket: typeof MockWebSocket }).WebSocket =
  MockWebSocket;

jest.mock('react-native', () => ({
  AppState: {
    addEventListener: jest.fn(),
  },
}));

describe('WebSocketManager', () => {
  beforeEach(() => {
    (global as unknown as { WebSocket: typeof MockWebSocket }).WebSocket =
      MockWebSocket;
    WebSocketManager.resetInstance();
    mockWebSocketInstances = [];
    appStateCallback = null;
    mockRemoveListener.mockClear();
    jest.useFakeTimers();
    jest.clearAllMocks();

    (AppState.addEventListener as jest.Mock).mockImplementation(
      (
        _event: string,
        callback: (state: AppStateStatus) => void,
      ): { remove: () => void } => {
        appStateCallback = callback;
        return { remove: mockRemoveListener };
      },
    );
  });

  afterEach(() => {
    resetPolymarketEdgeBlockedForTesting();
    jest.useRealTimers();
    (global as unknown as { WebSocket: typeof MockWebSocket }).WebSocket =
      OriginalWebSocket;
  });

  describe('singleton pattern', () => {
    it('returns same instance on multiple calls', () => {
      const instance1 = WebSocketManager.getInstance();
      const instance2 = WebSocketManager.getInstance();

      expect(instance1).toBe(instance2);
    });

    it('creates new instance after reset', () => {
      const instance1 = WebSocketManager.getInstance();
      WebSocketManager.resetInstance();
      const instance2 = WebSocketManager.getInstance();

      expect(instance1).not.toBe(instance2);
    });

    it('sets up AppState listener on instantiation', () => {
      WebSocketManager.getInstance();

      expect(AppState.addEventListener).toHaveBeenCalledWith(
        'change',
        expect.any(Function),
      );
    });
  });

  describe('game subscriptions', () => {
    it('connects to sports WS when first subscription is made', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToGame('123', callback);

      expect(mockWebSocketInstances).toHaveLength(1);
      expect(mockWebSocketInstances[0].url).toBe(
        'wss://sports-api.polymarket.com/ws',
      );
    });

    it('reuses existing connection for second subscriber to same game', () => {
      const manager = WebSocketManager.getInstance();
      const callback1 = jest.fn();
      const callback2 = jest.fn();

      manager.subscribeToGame('123', callback1);
      manager.subscribeToGame('123', callback2);

      expect(mockWebSocketInstances).toHaveLength(1);
    });

    it('reuses existing connection for subscriber to different game', () => {
      const manager = WebSocketManager.getInstance();
      const callback1 = jest.fn();
      const callback2 = jest.fn();

      manager.subscribeToGame('123', callback1);
      manager.subscribeToGame('456', callback2);

      expect(mockWebSocketInstances).toHaveLength(1);
    });

    it('calls callback when game update is received for subscribed game', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToGame('123', callback);
      mockWebSocketInstances[0].simulateOpen();
      mockWebSocketInstances[0].simulateMessage({
        gameId: 123,
        score: '21-14',
        elapsed: '12:34',
        period: 'Q2',
        live: true,
        ended: false,
      });

      expect(callback).toHaveBeenCalledWith({
        gameId: '123',
        score: '21-14',
        elapsed: '12:34',
        period: 'Q2',
        status: 'ongoing',
        turn: undefined,
      });
    });

    it('updates GameCache when sports message received', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToGame('123', callback);
      mockWebSocketInstances[0].simulateOpen();
      mockWebSocketInstances[0].simulateMessage({
        gameId: 123,
        score: '21-14',
        elapsed: '12:34',
        period: 'Q2',
        live: true,
        ended: false,
      });

      expect(mockGameCacheInstance.updateGame).toHaveBeenCalledWith('123', {
        gameId: '123',
        score: '21-14',
        elapsed: '12:34',
        period: 'Q2',
        status: 'ongoing',
        turn: undefined,
      });
    });

    it('ignores sports heartbeat PONG messages without reporting an error', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToGame('123', callback);
      mockWebSocketInstances[0].simulateOpen();
      mockGameCacheInstance.updateGame.mockClear();
      mockedLoggerError.mockClear();

      mockWebSocketInstances[0].simulateRawMessage('PONG');

      expect(callback).not.toHaveBeenCalled();
      expect(mockGameCacheInstance.updateGame).not.toHaveBeenCalled();
      expect(mockedLoggerError).not.toHaveBeenCalled();
    });

    it('ignores malformed sports messages without reporting an error', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToGame('123', callback);
      mockWebSocketInstances[0].simulateOpen();
      mockGameCacheInstance.updateGame.mockClear();
      mockedLoggerError.mockClear();

      mockWebSocketInstances[0].simulateRawMessage('Invalid upstream payload');

      expect(callback).not.toHaveBeenCalled();
      expect(mockGameCacheInstance.updateGame).not.toHaveBeenCalled();
      expect(mockedLoggerError).not.toHaveBeenCalled();
    });

    it('does not call callback for unrelated gameId', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToGame('123', callback);
      mockWebSocketInstances[0].simulateOpen();
      mockGameCacheInstance.updateGame.mockClear();
      mockWebSocketInstances[0].simulateMessage({
        gameId: 456,
        score: '7-0',
        elapsed: '05:00',
        period: 'Q1',
        live: true,
        ended: false,
      });

      expect(callback).not.toHaveBeenCalled();
    });

    it('does not update cache for unrelated gameId', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToGame('123', callback);
      mockWebSocketInstances[0].simulateOpen();
      mockGameCacheInstance.updateGame.mockClear();
      mockWebSocketInstances[0].simulateMessage({
        gameId: 456,
        score: '7-0',
        elapsed: '05:00',
        period: 'Q1',
        live: true,
        ended: false,
      });

      expect(mockGameCacheInstance.updateGame).not.toHaveBeenCalled();
    });

    it('calls multiple callbacks for same gameId', () => {
      const manager = WebSocketManager.getInstance();
      const callback1 = jest.fn();
      const callback2 = jest.fn();

      manager.subscribeToGame('123', callback1);
      manager.subscribeToGame('123', callback2);
      mockWebSocketInstances[0].simulateOpen();
      mockWebSocketInstances[0].simulateMessage({
        gameId: 123,
        score: '21-14',
        elapsed: '12:34',
        period: 'Q2',
        live: true,
        ended: false,
      });

      expect(callback1).toHaveBeenCalled();
      expect(callback2).toHaveBeenCalled();
    });

    it('does not call callback after unsubscribe is invoked', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      const unsubscribe = manager.subscribeToGame('123', callback);
      mockWebSocketInstances[0].simulateOpen();

      unsubscribe();

      mockWebSocketInstances[0].simulateMessage({
        gameId: 123,
        score: '21-14',
        elapsed: '12:34',
        period: 'Q2',
        live: true,
        ended: false,
      });

      expect(callback).not.toHaveBeenCalled();
    });

    it('disconnects when all subscribers unsubscribe', () => {
      const manager = WebSocketManager.getInstance();
      const callback1 = jest.fn();
      const callback2 = jest.fn();

      const unsubscribe1 = manager.subscribeToGame('123', callback1);
      const unsubscribe2 = manager.subscribeToGame('456', callback2);
      mockWebSocketInstances[0].simulateOpen();

      expect(manager.getConnectionStatus().gameSubscriptionCount).toBe(2);

      unsubscribe1();
      expect(manager.getConnectionStatus().gameSubscriptionCount).toBe(1);

      unsubscribe2();
      expect(manager.getConnectionStatus().gameSubscriptionCount).toBe(0);
      expect(mockWebSocketInstances[0].close).toHaveBeenCalled();
    });

    it('derives status as ended when event.ended is true', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToGame('123', callback);
      mockWebSocketInstances[0].simulateOpen();
      mockWebSocketInstances[0].simulateMessage({
        gameId: 123,
        score: '28-21',
        elapsed: '00:00',
        period: 'FT',
        live: false,
        ended: true,
      });

      expect(callback).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'ended' }),
      );
    });

    it('derives status as scheduled when neither live nor ended', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToGame('123', callback);
      mockWebSocketInstances[0].simulateOpen();
      mockWebSocketInstances[0].simulateMessage({
        gameId: 123,
        score: '0-0',
        elapsed: '00:00',
        period: 'NS',
        live: false,
        ended: false,
      });

      expect(callback).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'scheduled' }),
      );
    });

    it('ignores malformed JSON messages without calling callback', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToGame('123', callback);
      mockWebSocketInstances[0].simulateOpen();
      mockWebSocketInstances[0].onmessage?.({
        data: 'not valid json',
      } as MessageEvent);

      expect(callback).not.toHaveBeenCalled();
    });

    it('continues flushing buffered prices when a callback throws', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn().mockImplementationOnce(() => {
        throw new Error('subscriber failed');
      });

      manager.subscribeToCryptoPrices(['btc/usd', 'eth/usd'], callback);
      const rtdsInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      rtdsInstance.simulateOpen();
      rtdsInstance.simulateMessage({
        topic: 'crypto_prices_chainlink',
        type: 'update',
        timestamp: 1700000000,
        payload: { symbol: 'btc/usd', timestamp: 1700000000, value: 67234.5 },
      });
      rtdsInstance.simulateMessage({
        topic: 'crypto_prices_chainlink',
        type: 'update',
        timestamp: 1700000001,
        payload: { symbol: 'eth/usd', timestamp: 1700000001, value: 3500 },
      });

      expect(() => jest.advanceTimersByTime(250)).not.toThrow();
      expect(callback).toHaveBeenCalledTimes(2);
      expect(callback).toHaveBeenCalledWith({
        symbol: 'eth/usd',
        price: 3500,
        timestamp: 1700000001,
      });

      callback.mockClear();
      rtdsInstance.simulateMessage({
        topic: 'crypto_prices_chainlink',
        type: 'update',
        timestamp: 1700000001,
        payload: { symbol: 'eth/usd', timestamp: 1700000001, value: 3500 },
      });
      jest.advanceTimersByTime(250);

      expect(callback).toHaveBeenCalledTimes(1);
      expect(callback).toHaveBeenCalledWith({
        symbol: 'eth/usd',
        price: 3500,
        timestamp: 1700000001,
      });
    });
  });

  describe('price subscriptions', () => {
    it('connects to market WS when first subscription is made', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToMarketPrices(['token1', 'token2'], callback);

      expect(mockWebSocketInstances).toHaveLength(1);
      expect(mockWebSocketInstances[0].url).toBe(
        'wss://ws-subscriptions-clob.polymarket.com/ws/market',
      );
    });

    it('sends subscription message after connection opens', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToMarketPrices(['token1', 'token2'], callback);
      mockWebSocketInstances[0].simulateOpen();

      expect(mockWebSocketInstances[0].send).toHaveBeenCalledWith(
        JSON.stringify({
          type: 'market',
          assets_ids: ['token1', 'token2'],
        }),
      );
    });

    it('sends dynamic subscription message for tokens added to an open connection', () => {
      const manager = WebSocketManager.getInstance();
      manager.subscribeToMarketPrices(['token1'], jest.fn());
      const market = mockWebSocketInstances[0];
      market.simulateOpen();
      market.send.mockClear();

      manager.subscribeToMarketPrices(['token2'], jest.fn());

      expect(market.send).toHaveBeenCalledWith(
        JSON.stringify({
          operation: 'subscribe',
          assets_ids: ['token2'],
        }),
      );
    });

    it('calls callback with price updates for subscribed tokens', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToMarketPrices(['token1', 'token2'], callback);
      mockWebSocketInstances[0].simulateOpen();
      mockWebSocketInstances[0].simulateMessage({
        event_type: 'price_change',
        market: 'market-1',
        price_changes: [
          {
            asset_id: 'token1',
            price: '0.65',
            best_bid: '0.64',
            best_ask: '0.65',
          },
        ],
        timestamp: '2025-01-12T12:00:00Z',
      });

      expect(callback).toHaveBeenCalledWith([
        {
          tokenId: 'token1',
          price: 0.65,
          bestBid: 0.64,
          bestAsk: 0.65,
        },
      ]);
    });

    it('maps price from price field not best_ask', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToMarketPrices(['token1'], callback);
      mockWebSocketInstances[0].simulateOpen();
      mockWebSocketInstances[0].simulateMessage({
        event_type: 'price_change',
        market: 'market-1',
        price_changes: [
          {
            asset_id: 'token1',
            price: '0.50',
            best_bid: '0.48',
            best_ask: '0.52',
          },
        ],
        timestamp: '2025-01-12T12:00:00Z',
      });

      expect(callback).toHaveBeenCalledWith([
        {
          tokenId: 'token1',
          price: 0.5,
          bestBid: 0.48,
          bestAsk: 0.52,
        },
      ]);
    });

    it('does not deliver book events to price subscribers', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToMarketPrices(['token1'], callback);
      mockWebSocketInstances[0].simulateOpen();
      mockWebSocketInstances[0].simulateMessage({
        event_type: 'book',
        market: 'market-1',
        asset_id: 'token1',
        bids: [{ price: '0.50', size: '100' }],
        asks: [{ price: '0.52', size: '100' }],
      });

      expect(callback).not.toHaveBeenCalled();
    });

    it('ignores unknown event types', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToMarketPrices(['token1'], callback);
      mockWebSocketInstances[0].simulateOpen();
      mockWebSocketInstances[0].simulateMessage({
        event_type: 'something_else',
        market: 'market-1',
      });

      expect(callback).not.toHaveBeenCalled();
    });

    it('ignores market heartbeat PONG messages without reporting an error', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToMarketPrices(['token1'], callback);
      mockWebSocketInstances[0].simulateOpen();
      mockedLoggerError.mockClear();

      mockWebSocketInstances[0].simulateRawMessage('PONG');

      expect(callback).not.toHaveBeenCalled();
      expect(mockedLoggerError).not.toHaveBeenCalled();
    });

    it('ignores malformed market messages without reporting an error', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToMarketPrices(['token1'], callback);
      mockWebSocketInstances[0].simulateOpen();
      mockedLoggerError.mockClear();

      mockWebSocketInstances[0].simulateRawMessage('Invalid upstream payload');
      mockWebSocketInstances[0].simulateRawMessage(
        JSON.stringify({ event_type: 123 }),
      );

      expect(callback).not.toHaveBeenCalled();
      expect(mockedLoggerError).not.toHaveBeenCalled();
    });

    it('filters updates to only subscribed tokens', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToMarketPrices(['token1'], callback);
      mockWebSocketInstances[0].simulateOpen();
      mockWebSocketInstances[0].simulateMessage({
        event_type: 'price_change',
        market: 'market-1',
        price_changes: [
          {
            asset_id: 'token1',
            price: '0.65',
            best_bid: '0.64',
            best_ask: '0.65',
          },
          {
            asset_id: 'token2',
            price: '0.35',
            best_bid: '0.34',
            best_ask: '0.35',
          },
        ],
        timestamp: '2025-01-12T12:00:00Z',
      });

      expect(callback).toHaveBeenCalledWith([
        expect.objectContaining({ tokenId: 'token1' }),
      ]);
    });

    it('sends unsubscribe message when all callbacks removed', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      const unsubscribe = manager.subscribeToMarketPrices(
        ['token1', 'token2'],
        callback,
      );
      mockWebSocketInstances[0].simulateOpen();
      mockWebSocketInstances[0].send.mockClear();

      unsubscribe();

      expect(mockWebSocketInstances[0].send).toHaveBeenCalledWith(
        JSON.stringify({
          operation: 'unsubscribe',
          assets_ids: ['token1', 'token2'],
        }),
      );
    });

    it('does not unsubscribe overlapping tokens still needed by another subscription', () => {
      const manager = WebSocketManager.getInstance();
      const homepageCallback = jest.fn();
      const marketDetailsCallback = jest.fn();

      manager.subscribeToMarketPrices(['token1', 'token2'], homepageCallback);
      const unsubscribeMarketDetails = manager.subscribeToMarketPrices(
        ['token1'],
        marketDetailsCallback,
      );
      mockWebSocketInstances[0].simulateOpen();
      mockWebSocketInstances[0].send.mockClear();

      unsubscribeMarketDetails();

      expect(mockWebSocketInstances[0].send).not.toHaveBeenCalledWith(
        JSON.stringify({
          operation: 'unsubscribe',
          assets_ids: ['token1'],
        }),
      );
    });

    it('only unsubscribes tokens no longer needed by remaining subscriptions', () => {
      const manager = WebSocketManager.getInstance();
      const callback1 = jest.fn();
      const callback2 = jest.fn();

      manager.subscribeToMarketPrices(['token1', 'token2'], callback1);
      const unsubscribe = manager.subscribeToMarketPrices(
        ['token2', 'token3'],
        callback2,
      );
      mockWebSocketInstances[0].simulateOpen();
      mockWebSocketInstances[0].send.mockClear();

      unsubscribe();

      expect(mockWebSocketInstances[0].send).toHaveBeenCalledWith(
        JSON.stringify({
          operation: 'unsubscribe',
          assets_ids: ['token3'],
        }),
      );
      expect(mockWebSocketInstances[0].send).not.toHaveBeenCalledWith(
        JSON.stringify({
          operation: 'unsubscribe',
          assets_ids: ['token2', 'token3'],
        }),
      );
    });
  });

  describe('orderbook subscriptions', () => {
    const getMarketInstance = () => {
      const instance = mockWebSocketInstances.find(
        (ws) =>
          ws.url === 'wss://ws-subscriptions-clob.polymarket.com/ws/market',
      );
      if (!instance) {
        throw new Error('Market WebSocket instance was not created');
      }
      return instance;
    };

    it('connects to market WS and subscribes when first orderbook subscriber registers', () => {
      const manager = WebSocketManager.getInstance();

      manager.subscribeToOrderbook('token1', jest.fn());
      const market = getMarketInstance();
      market.simulateOpen();

      expect(market.send).toHaveBeenCalledWith(
        JSON.stringify({
          type: 'market',
          assets_ids: ['token1'],
        }),
      );
    });

    it('sends dynamic subscription message for an orderbook added to an open connection', () => {
      const manager = WebSocketManager.getInstance();
      manager.subscribeToMarketPrices(['token1'], jest.fn());
      const market = getMarketInstance();
      market.simulateOpen();
      market.send.mockClear();

      manager.subscribeToOrderbook('token2', jest.fn());

      expect(market.send).toHaveBeenCalledWith(
        JSON.stringify({
          operation: 'subscribe',
          assets_ids: ['token2'],
        }),
      );
    });

    it('emits a sorted snapshot on book events (bids desc, asks asc)', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToOrderbook('token1', callback);
      const market = getMarketInstance();
      market.simulateOpen();
      market.simulateMessage({
        event_type: 'book',
        market: 'market-1',
        asset_id: 'token1',
        bids: [
          { price: '0.40', size: '100' },
          { price: '0.45', size: '200' },
          { price: '0.50', size: '50' },
        ],
        asks: [
          { price: '0.60', size: '30' },
          { price: '0.55', size: '80' },
        ],
        timestamp: '2025-01-12T12:00:00Z',
      });

      expect(callback).toHaveBeenCalledTimes(1);
      const snapshot = callback.mock.calls[0][0];
      expect(snapshot.tokenId).toBe('token1');
      expect(snapshot.bids).toEqual([
        { price: 0.5, size: 50 },
        { price: 0.45, size: 200 },
        { price: 0.4, size: 100 },
      ]);
      expect(snapshot.asks).toEqual([
        { price: 0.55, size: 80 },
        { price: 0.6, size: 30 },
      ]);
      expect(typeof snapshot.timestamp).toBe('number');
    });

    it('ignores book events for tokens with no active subscription', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToOrderbook('token1', callback);
      const market = getMarketInstance();
      market.simulateOpen();
      market.simulateMessage({
        event_type: 'book',
        market: 'market-1',
        asset_id: 'other-token',
        bids: [{ price: '0.10', size: '1' }],
        asks: [{ price: '0.90', size: '1' }],
      });

      expect(callback).not.toHaveBeenCalled();
    });

    it('seedOrderbookSnapshot emits a sorted snapshot from REST data', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToOrderbook('token1', callback);

      manager.seedOrderbookSnapshot('token1', {
        market: 'market-1',
        asset_id: 'token1',
        hash: 'hash',
        timestamp: '2025-01-12T12:00:00Z',
        // REST returns asks descending, bids ascending — emit must re-sort.
        asks: [
          { price: '0.60', size: '30' },
          { price: '0.55', size: '80' },
        ],
        bids: [
          { price: '0.40', size: '100' },
          { price: '0.45', size: '200' },
          { price: '0.50', size: '50' },
        ],
        min_order_size: '1',
        tick_size: '0.01',
        neg_risk: false,
      });

      expect(callback).toHaveBeenCalledTimes(1);
      const snapshot = callback.mock.calls[0][0];
      expect(snapshot.bids).toEqual([
        { price: 0.5, size: 50 },
        { price: 0.45, size: 200 },
        { price: 0.4, size: 100 },
      ]);
      expect(snapshot.asks).toEqual([
        { price: 0.55, size: 80 },
        { price: 0.6, size: 30 },
      ]);
    });

    it('seedOrderbookSnapshot is a no-op when no subscriber is registered', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      // No subscription for this token.
      manager.seedOrderbookSnapshot('orphan-token', {
        market: 'market-1',
        asset_id: 'orphan-token',
        hash: 'hash',
        timestamp: '2025-01-12T12:00:00Z',
        asks: [{ price: '0.6', size: '1' }],
        bids: [{ price: '0.4', size: '1' }],
        min_order_size: '1',
        tick_size: '0.01',
        neg_risk: false,
      });

      // Subscribe afterwards and confirm the cache wasn't populated.
      manager.subscribeToOrderbook('orphan-token', callback);
      expect(callback).not.toHaveBeenCalled();
    });

    it('seedOrderbookSnapshot does not overwrite an already-cached WS snapshot', () => {
      // Guards the race where a WS `book` event populates the cache before
      // the parallel REST bootstrap promise resolves: REST is by definition
      // older than the WS push, so it must not stomp the fresher state.
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToOrderbook('token1', callback);
      const market = getMarketInstance();
      market.simulateOpen();

      // Fresh WS book event arrives first.
      market.simulateMessage({
        event_type: 'book',
        market: 'market-1',
        asset_id: 'token1',
        bids: [{ price: '0.50', size: '100' }],
        asks: [{ price: '0.52', size: '100' }],
      });
      expect(callback).toHaveBeenCalledTimes(1);
      const wsSnapshot = callback.mock.calls[0][0];
      callback.mockClear();

      // Late REST bootstrap with stale data.
      manager.seedOrderbookSnapshot('token1', {
        market: 'market-1',
        asset_id: 'token1',
        hash: 'hash',
        timestamp: '2025-01-12T11:59:59Z',
        bids: [{ price: '0.40', size: '999' }],
        asks: [{ price: '0.60', size: '999' }],
        min_order_size: '1',
        tick_size: '0.01',
        neg_risk: false,
      });

      // REST seed is a no-op; cache and subscribers untouched.
      expect(callback).not.toHaveBeenCalled();

      // The next WS event still emits the post-WS state (not the REST state).
      market.simulateMessage({
        event_type: 'book',
        market: 'market-1',
        asset_id: 'token1',
        bids: [{ price: '0.51', size: '101' }],
        asks: [{ price: '0.53', size: '101' }],
      });
      // Throttle window from the first emit is open; trailing emit fires
      // after 250ms.
      jest.advanceTimersByTime(250);
      const finalSnapshot = callback.mock.calls.at(-1)?.[0];
      expect(finalSnapshot.bids).toEqual([{ price: 0.51, size: 101 }]);
      expect(finalSnapshot.asks).toEqual([{ price: 0.53, size: 101 }]);
      // Sanity: the stale REST values never appeared.
      expect(wsSnapshot.bids[0].price).toBe(0.5);
    });

    it('replays the cached snapshot to a late subscriber synchronously', () => {
      const manager = WebSocketManager.getInstance();
      const firstCallback = jest.fn();

      manager.subscribeToOrderbook('token1', firstCallback);
      const market = getMarketInstance();
      market.simulateOpen();
      market.simulateMessage({
        event_type: 'book',
        market: 'market-1',
        asset_id: 'token1',
        bids: [{ price: '0.45', size: '50' }],
        asks: [{ price: '0.55', size: '50' }],
      });
      firstCallback.mockClear();

      const lateCallback = jest.fn();
      manager.subscribeToOrderbook('token1', lateCallback);

      expect(lateCallback).toHaveBeenCalledTimes(1);
      const snapshot = lateCallback.mock.calls[0][0];
      expect(snapshot.bids).toEqual([{ price: 0.45, size: 50 }]);
      expect(snapshot.asks).toEqual([{ price: 0.55, size: 50 }]);
    });

    it('throttles rapid book events to one trailing emit per token window', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToOrderbook('token1', callback);
      const market = getMarketInstance();
      market.simulateOpen();

      // First book — emitted immediately.
      market.simulateMessage({
        event_type: 'book',
        market: 'market-1',
        asset_id: 'token1',
        bids: [{ price: '0.45', size: '50' }],
        asks: [{ price: '0.55', size: '50' }],
      });
      expect(callback).toHaveBeenCalledTimes(1);

      // Subsequent rapid books within the throttle window — coalesced.
      market.simulateMessage({
        event_type: 'book',
        market: 'market-1',
        asset_id: 'token1',
        bids: [{ price: '0.46', size: '60' }],
        asks: [{ price: '0.54', size: '70' }],
      });
      market.simulateMessage({
        event_type: 'book',
        market: 'market-1',
        asset_id: 'token1',
        bids: [{ price: '0.47', size: '70' }],
        asks: [{ price: '0.53', size: '90' }],
      });
      expect(callback).toHaveBeenCalledTimes(1);

      // Advance past the throttle window — trailing emit fires with latest state.
      jest.advanceTimersByTime(250);
      expect(callback).toHaveBeenCalledTimes(2);
      const trailing = callback.mock.calls[1][0];
      expect(trailing.bids).toEqual([{ price: 0.47, size: 70 }]);
      expect(trailing.asks).toEqual([{ price: 0.53, size: 90 }]);
    });

    it('does not emit a stale orderbook on price_change events even with a cached book', () => {
      // `price_change` only carries `best_bid` / `best_ask`, no per-level
      // sizes. Emitting on these events can only show a stale, wider-than-
      // real spread until the next `book` event arrives, so the manager
      // intentionally suppresses orderbook emits here.
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToOrderbook('token1', callback);
      const market = getMarketInstance();
      market.simulateOpen();

      market.simulateMessage({
        event_type: 'book',
        market: 'market-1',
        asset_id: 'token1',
        bids: [
          { price: '0.45', size: '50' },
          { price: '0.40', size: '100' },
        ],
        asks: [
          { price: '0.55', size: '50' },
          { price: '0.60', size: '100' },
        ],
      });
      expect(callback).toHaveBeenCalledTimes(1);
      callback.mockClear();
      jest.advanceTimersByTime(250);

      market.simulateMessage({
        event_type: 'price_change',
        market: 'market-1',
        price_changes: [
          {
            asset_id: 'token1',
            price: '0.58',
            best_bid: '0.56',
            best_ask: '0.59',
          },
        ],
        timestamp: '2025-01-12T12:00:00Z',
      });
      // No emit until the next `book` event repopulates the cache with real
      // level sizes.
      jest.advanceTimersByTime(500);
      expect(callback).not.toHaveBeenCalled();

      // Once a fresh book arrives, the new state is delivered.
      market.simulateMessage({
        event_type: 'book',
        market: 'market-1',
        asset_id: 'token1',
        bids: [{ price: '0.56', size: '10' }],
        asks: [{ price: '0.59', size: '10' }],
      });
      expect(callback).toHaveBeenCalledTimes(1);
      expect(callback.mock.calls[0][0].bids).toEqual([
        { price: 0.56, size: 10 },
      ]);
      expect(callback.mock.calls[0][0].asks).toEqual([
        { price: 0.59, size: 10 },
      ]);
    });

    it('does not emit orderbook updates when there is no cached book', () => {
      const manager = WebSocketManager.getInstance();
      const orderbookCallback = jest.fn();
      const priceCallback = jest.fn();

      manager.subscribeToOrderbook('token1', orderbookCallback);
      manager.subscribeToMarketPrices(['token1'], priceCallback);
      const market = getMarketInstance();
      market.simulateOpen();

      market.simulateMessage({
        event_type: 'price_change',
        market: 'market-1',
        price_changes: [
          {
            asset_id: 'token1',
            price: '0.50',
            best_bid: '0.48',
            best_ask: '0.52',
          },
        ],
        timestamp: '2025-01-12T12:00:00Z',
      });

      expect(priceCallback).toHaveBeenCalledTimes(1);
      expect(orderbookCallback).not.toHaveBeenCalled();
    });

    it('does not unsubscribe a token shared with an active price subscription', () => {
      const manager = WebSocketManager.getInstance();

      manager.subscribeToMarketPrices(['token1'], jest.fn());
      const unsubscribeOrderbook = manager.subscribeToOrderbook(
        'token1',
        jest.fn(),
      );
      const market = getMarketInstance();
      market.simulateOpen();
      market.send.mockClear();

      unsubscribeOrderbook();

      expect(market.send).not.toHaveBeenCalledWith(
        JSON.stringify({
          operation: 'unsubscribe',
          assets_ids: ['token1'],
        }),
      );
    });

    it('sends WS unsubscribe when last orderbook subscriber is removed and no price sub references the token', () => {
      const manager = WebSocketManager.getInstance();

      const unsubscribe = manager.subscribeToOrderbook('token1', jest.fn());
      const market = getMarketInstance();
      market.simulateOpen();
      market.send.mockClear();

      unsubscribe();

      expect(market.send).toHaveBeenCalledWith(
        JSON.stringify({
          operation: 'unsubscribe',
          assets_ids: ['token1'],
        }),
      );
    });

    it('closes the market socket only when both price and orderbook maps are empty', () => {
      const manager = WebSocketManager.getInstance();

      const unsubscribePrice = manager.subscribeToMarketPrices(
        ['token1'],
        jest.fn(),
      );
      const unsubscribeOrderbook = manager.subscribeToOrderbook(
        'token1',
        jest.fn(),
      );
      const market = getMarketInstance();
      market.simulateOpen();
      market.close.mockClear();

      unsubscribePrice();
      expect(market.close).not.toHaveBeenCalled();

      unsubscribeOrderbook();
      expect(market.close).toHaveBeenCalledTimes(1);
    });

    it('resubscribes the union of price and orderbook tokens on reconnect', () => {
      const manager = WebSocketManager.getInstance();

      manager.subscribeToMarketPrices(['tokenA'], jest.fn());
      manager.subscribeToOrderbook('tokenB', jest.fn());
      const market = getMarketInstance();
      market.simulateOpen();
      market.send.mockClear();

      market.simulateClose();
      jest.advanceTimersByTime(3000);
      const reconnected =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      reconnected.simulateOpen();

      const subscribeCall = reconnected.send.mock.calls.find(
        ([msg]: [string]) => {
          try {
            return JSON.parse(msg).type === 'market';
          } catch {
            return false;
          }
        },
      );
      if (!subscribeCall) {
        throw new Error('Expected a market subscribe call after reconnect');
      }
      const payload = JSON.parse(subscribeCall[0]);
      expect(payload.assets_ids).toEqual(
        expect.arrayContaining(['tokenA', 'tokenB']),
      );
      expect(payload.assets_ids).toHaveLength(2);
    });
  });

  describe('crypto price subscriptions', () => {
    it('connects to RTDS WS when first subscription is made', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToCryptoPrices(['btc/usd'], callback);

      // Sports + Market WS instances may already exist from the singleton,
      // but the RTDS one is the one with the RTDS URL
      const rtdsInstance = mockWebSocketInstances.find(
        (ws) => ws.url === 'wss://ws-live-data.polymarket.com',
      );
      expect(rtdsInstance).toBeDefined();
    });

    it('sends subscribe message after connection opens', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToCryptoPrices(['btc/usd'], callback);
      const rtdsInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      rtdsInstance.simulateOpen();

      expect(rtdsInstance.send).toHaveBeenCalledWith(
        JSON.stringify({
          action: 'subscribe',
          subscriptions: [
            {
              topic: 'crypto_prices_chainlink',
              type: 'update',
            },
          ],
        }),
      );
    });

    it('subscribes to and routes the configured TWAP window', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToCryptoPrices(['btc/usd'], callback, {
        twapWindowSeconds: 30,
      });
      const rtdsInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      rtdsInstance.simulateOpen();

      expect(rtdsInstance.send).toHaveBeenCalledWith(
        JSON.stringify({
          action: 'subscribe',
          subscriptions: [
            {
              topic: 'crypto_prices_twap_thirty',
              type: 'update',
            },
          ],
        }),
      );

      rtdsInstance.simulateMessage({
        topic: 'crypto_prices_twap_thirty',
        type: 'update',
        timestamp: 1700000002000,
        payload: {
          symbol: 'btc/usd',
          timestamp: 1700000001000,
          value: 67234.5,
          window_s: 30,
        },
      });
      jest.advanceTimersByTime(250);

      expect(callback).toHaveBeenCalledWith({
        symbol: 'btc/usd',
        price: 67234.5,
        timestamp: 1700000001000,
        twapWindowSeconds: 30,
      });
    });

    it('ignores duplicate and older TWAP observations', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();
      manager.subscribeToCryptoPrices(['btc/usd'], callback, {
        twapWindowSeconds: 60,
      });
      const rtdsInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      rtdsInstance.simulateOpen();

      const message = {
        topic: 'crypto_prices_twap_sixty',
        type: 'update',
        timestamp: 1700000002000,
        payload: {
          symbol: 'btc/usd',
          timestamp: 1700000001000,
          value: 67234.5,
          window_s: 60,
        },
      };
      rtdsInstance.simulateMessage(message);
      rtdsInstance.simulateMessage(message);
      rtdsInstance.simulateMessage({
        ...message,
        payload: { ...message.payload, timestamp: 1700000000000 },
      });
      jest.advanceTimersByTime(250);

      expect(callback).toHaveBeenCalledTimes(1);
    });

    it('calls callback with crypto price update for subscribed symbol', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToCryptoPrices(['btc/usd'], callback);
      const rtdsInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      rtdsInstance.simulateOpen();
      rtdsInstance.simulateMessage({
        topic: 'crypto_prices_chainlink',
        type: 'update',
        timestamp: 1700000000,
        payload: {
          symbol: 'btc/usd',
          timestamp: 1700000001,
          value: 67234.5,
        },
      });

      // Throttled - advance timer to trigger flush
      jest.advanceTimersByTime(250);

      expect(callback).toHaveBeenCalledWith({
        symbol: 'btc/usd',
        price: 67234.5,
        timestamp: 1700000001,
      });
    });

    it('filters pong messages without calling callback', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToCryptoPrices(['btc/usd'], callback);
      const rtdsInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      rtdsInstance.simulateOpen();

      // Send pong as raw string (not JSON)
      rtdsInstance.onmessage?.({ data: 'pong' } as MessageEvent);

      jest.advanceTimersByTime(250);

      expect(callback).not.toHaveBeenCalled();
    });

    it('does not call callback for unsubscribed symbols', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToCryptoPrices(['btc/usd'], callback);
      const rtdsInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      rtdsInstance.simulateOpen();
      rtdsInstance.simulateMessage({
        topic: 'crypto_prices_chainlink',
        type: 'update',
        timestamp: 1700000000,
        payload: {
          symbol: 'eth/usd',
          timestamp: 1700000001,
          value: 3500.0,
        },
      });

      jest.advanceTimersByTime(250);

      expect(callback).not.toHaveBeenCalled();
    });

    it('does not start buffering updates for unsubscribed symbols', () => {
      const manager = WebSocketManager.getInstance();

      manager.subscribeToCryptoPrices(['btc/usd'], jest.fn(), {
        twapWindowSeconds: 30,
      });
      const rtdsInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      rtdsInstance.simulateOpen();
      const timerCountBeforeMessage = jest.getTimerCount();

      rtdsInstance.simulateMessage({
        topic: 'crypto_prices_twap_thirty',
        type: 'update',
        timestamp: 1700000002000,
        payload: {
          symbol: 'eth/usd',
          timestamp: 1700000001000,
          value: 3500,
          window_s: 30,
        },
      });

      expect(jest.getTimerCount()).toBe(timerCountBeforeMessage);
    });

    it('sends unsubscribe message when all callbacks removed', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      const unsubscribe = manager.subscribeToCryptoPrices(
        ['btc/usd'],
        callback,
      );
      const rtdsInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      rtdsInstance.simulateOpen();
      rtdsInstance.send.mockClear();

      unsubscribe();

      expect(rtdsInstance.send).toHaveBeenCalledWith(
        JSON.stringify({
          action: 'unsubscribe',
          subscriptions: [
            {
              topic: 'crypto_prices_chainlink',
              type: 'update',
            },
          ],
        }),
      );
    });

    it('keeps the shared RTDS topic subscribed while another symbol remains', () => {
      const manager = WebSocketManager.getInstance();
      const btcCallback = jest.fn();
      const ethCallback = jest.fn();

      const unsubscribeBtc = manager.subscribeToCryptoPrices(
        ['btc/usd'],
        btcCallback,
      );
      const rtdsInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      rtdsInstance.simulateOpen();
      manager.subscribeToCryptoPrices(['eth/usd'], ethCallback);
      rtdsInstance.send.mockClear();

      unsubscribeBtc();

      expect(rtdsInstance.send).not.toHaveBeenCalled();
      expect(manager.getConnectionStatus().cryptoPriceSubscriptionCount).toBe(
        1,
      );

      rtdsInstance.simulateMessage({
        topic: 'crypto_prices_chainlink',
        type: 'update',
        timestamp: 1700000000,
        payload: { symbol: 'eth/usd', timestamp: 1700000000, value: 3500 },
      });
      jest.advanceTimersByTime(250);

      expect(btcCallback).not.toHaveBeenCalled();
      expect(ethCallback).toHaveBeenCalledWith({
        symbol: 'eth/usd',
        price: 3500,
        timestamp: 1700000000,
      });
    });

    it('disconnects when all subscribers unsubscribe', () => {
      const manager = WebSocketManager.getInstance();
      const callback1 = jest.fn();
      const callback2 = jest.fn();

      const unsubscribe1 = manager.subscribeToCryptoPrices(
        ['btc/usd'],
        callback1,
      );
      const rtdsInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      rtdsInstance.simulateOpen();
      const unsubscribe2 = manager.subscribeToCryptoPrices(
        ['eth/usd'],
        callback2,
      );

      expect(manager.getConnectionStatus().cryptoPriceSubscriptionCount).toBe(
        2,
      );

      unsubscribe1();
      expect(manager.getConnectionStatus().cryptoPriceSubscriptionCount).toBe(
        1,
      );

      unsubscribe2();
      expect(manager.getConnectionStatus().cryptoPriceSubscriptionCount).toBe(
        0,
      );
      expect(rtdsInstance.close).toHaveBeenCalled();
    });

    it('throttles callbacks to configured interval', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToCryptoPrices(['btc/usd'], callback);
      const rtdsInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      rtdsInstance.simulateOpen();

      // Fire 5 rapid messages
      for (let i = 0; i < 5; i++) {
        rtdsInstance.simulateMessage({
          topic: 'crypto_prices_chainlink',
          type: 'update',
          timestamp: 1700000000 + i,
          payload: {
            symbol: 'btc/usd',
            timestamp: 1700000000 + i,
            value: 67234.5 + i,
          },
        });
      }

      // Before throttle flush: no callbacks yet (buffer is collecting)
      expect(callback).not.toHaveBeenCalled();

      // Advance past throttle interval
      jest.advanceTimersByTime(250);

      // Only latest value delivered (buffer overwrites per symbol)
      expect(callback).toHaveBeenCalledTimes(1);
      expect(callback).toHaveBeenCalledWith({
        symbol: 'btc/usd',
        price: 67238.5,
        timestamp: 1700000004,
      });
    });

    it('ignores malformed JSON messages without calling callback', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToCryptoPrices(['btc/usd'], callback);
      const rtdsInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      rtdsInstance.simulateOpen();
      rtdsInstance.onmessage?.({
        data: 'not valid json',
      } as MessageEvent);

      jest.advanceTimersByTime(250);

      expect(callback).not.toHaveBeenCalled();
    });
  });

  describe('reconnection with exponential backoff', () => {
    it('reconnects with increasing delay after connection closes', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToGame('123', callback);
      mockWebSocketInstances[0].simulateOpen();
      mockWebSocketInstances[0].simulateClose();

      expect(mockWebSocketInstances).toHaveLength(1);

      jest.advanceTimersByTime(3000);
      expect(mockWebSocketInstances).toHaveLength(2);

      mockWebSocketInstances[1].simulateClose();
      jest.advanceTimersByTime(6000);
      expect(mockWebSocketInstances).toHaveLength(3);
    });

    it('keeps reconnecting past the previous attempt cap with the delay capped at the maximum', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToGame('123', callback);
      const initialInstanceCount = mockWebSocketInstances.length;

      // Far more consecutive failures than the old MAX_RECONNECT_ATTEMPTS
      // budget — sports must keep retrying so scores recover without an app
      // restart (PRED-1334).
      for (let i = 0; i < 10; i++) {
        const currentIdx = initialInstanceCount - 1 + i;
        mockWebSocketInstances[currentIdx].simulateClose();
        jest.advanceTimersByTime(Math.min((i + 1) * 3000, 30000));
      }

      expect(mockWebSocketInstances.length).toBe(initialInstanceCount + 10);

      // Once attempts exceed the linear backoff window, the delay is capped
      // at 30s instead of growing unbounded.
      const lastIdx = mockWebSocketInstances.length - 1;
      mockWebSocketInstances[lastIdx].simulateClose();
      jest.advanceTimersByTime(30000 - 1);
      expect(mockWebSocketInstances.length).toBe(initialInstanceCount + 10);
      jest.advanceTimersByTime(1);
      expect(mockWebSocketInstances.length).toBe(initialInstanceCount + 11);
    });

    it('resets reconnect attempts on successful connection', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToGame('123', callback);
      mockWebSocketInstances[0].simulateClose();
      jest.advanceTimersByTime(3000);

      mockWebSocketInstances[1].simulateOpen();
      mockWebSocketInstances[1].simulateClose();
      jest.advanceTimersByTime(3000);

      expect(mockWebSocketInstances).toHaveLength(3);
    });

    it('does not reconnect if no subscribers remain', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      const unsubscribe = manager.subscribeToGame('123', callback);
      mockWebSocketInstances[0].simulateOpen();

      unsubscribe();
      mockWebSocketInstances[0].simulateClose();
      jest.advanceTimersByTime(10000);

      expect(mockWebSocketInstances).toHaveLength(1);
    });
  });

  describe('RTDS reconnection', () => {
    it('reconnects with increasing delay after RTDS connection closes', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToCryptoPrices(['btc/usd'], callback);
      const firstInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      firstInstance.simulateOpen();
      const countAfterFirst = mockWebSocketInstances.length;

      firstInstance.simulateClose();
      jest.advanceTimersByTime(3000);
      expect(mockWebSocketInstances.length).toBe(countAfterFirst + 1);

      const secondInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      secondInstance.simulateClose();
      jest.advanceTimersByTime(6000);
      expect(mockWebSocketInstances.length).toBe(countAfterFirst + 2);
    });

    it('stops reconnecting after max attempts', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToCryptoPrices(['btc/usd'], callback);
      const initialCount = mockWebSocketInstances.length;

      for (let i = 0; i < 5; i++) {
        const idx = initialCount - 1 + i;
        mockWebSocketInstances[idx].simulateClose();
        jest.advanceTimersByTime((i + 1) * 3000);
      }

      const afterAttemptsCount = mockWebSocketInstances.length;
      const lastIdx = afterAttemptsCount - 1;
      mockWebSocketInstances[lastIdx].simulateClose();
      jest.advanceTimersByTime(30000);

      expect(mockWebSocketInstances.length).toBe(afterAttemptsCount);
    });

    it('resets reconnect attempts on successful connection', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToCryptoPrices(['btc/usd'], callback);
      const firstInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      firstInstance.simulateClose();
      jest.advanceTimersByTime(3000);

      const secondInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      secondInstance.simulateOpen();
      secondInstance.simulateClose();
      jest.advanceTimersByTime(3000);

      expect(mockWebSocketInstances.length).toBeGreaterThan(2);
    });

    it('does not reconnect if no subscribers remain', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      const unsubscribe = manager.subscribeToCryptoPrices(
        ['btc/usd'],
        callback,
      );
      const rtdsInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      rtdsInstance.simulateOpen();

      unsubscribe();
      const countAfterUnsubscribe = mockWebSocketInstances.length;
      rtdsInstance.simulateClose();
      jest.advanceTimersByTime(10000);

      expect(mockWebSocketInstances.length).toBe(countAfterUnsubscribe);
    });
  });

  describe('AppState handling', () => {
    it('does not open or reconnect a socket during an outage', () => {
      setPolymarketUnavailable(true);
      WebSocketManager.getInstance().subscribeToGame('game', jest.fn());
      appStateCallback?.('active');
      expect(mockWebSocketInstances).toHaveLength(0);
      setPolymarketUnavailable(false);
      appStateCallback?.('active');
      expect(mockWebSocketInstances).toHaveLength(1);
    });
    it('disconnects on app background when connected', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToGame('123', callback);
      mockWebSocketInstances[0].simulateOpen();

      expect(appStateCallback).not.toBeNull();
      if (appStateCallback) {
        appStateCallback('background');
      }

      expect(mockWebSocketInstances[0].readyState).toBe(MockWebSocket.CLOSED);
    });

    it('reconnects on app foreground if had active subscriptions', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToGame('123', callback);
      mockWebSocketInstances[0].simulateOpen();

      const countBeforeBackground = mockWebSocketInstances.length;

      if (appStateCallback) {
        appStateCallback('background');
        appStateCallback('active');
      }

      expect(mockWebSocketInstances.length).toBeGreaterThan(
        countBeforeBackground,
      );
    });

    it('does not reconnect on foreground if no subscriptions', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      const unsubscribe = manager.subscribeToGame('123', callback);
      mockWebSocketInstances[0].simulateOpen();

      unsubscribe();

      const countAfterUnsubscribe = mockWebSocketInstances.length;

      if (appStateCallback) {
        appStateCallback('background');
        appStateCallback('active');
      }

      expect(mockWebSocketInstances.length).toBe(countAfterUnsubscribe);
    });
  });

  describe('RTDS AppState handling', () => {
    it('disconnects RTDS on app background when connected', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToCryptoPrices(['btc/usd'], callback);
      const rtdsInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      rtdsInstance.simulateOpen();

      expect(appStateCallback).not.toBeNull();
      if (appStateCallback) {
        appStateCallback('background');
      }

      expect(rtdsInstance.readyState).toBe(MockWebSocket.CLOSED);
    });

    it('reconnects RTDS on app foreground with active subscriptions', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToCryptoPrices(['btc/usd'], callback);
      const rtdsInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      rtdsInstance.simulateOpen();

      const countBeforeBackground = mockWebSocketInstances.length;

      if (appStateCallback) {
        appStateCallback('background');
        appStateCallback('active');
      }

      expect(mockWebSocketInstances.length).toBeGreaterThan(
        countBeforeBackground,
      );
    });

    it('does not reconnect RTDS on foreground if no subscriptions', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      const unsubscribe = manager.subscribeToCryptoPrices(
        ['btc/usd'],
        callback,
      );
      const rtdsInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      rtdsInstance.simulateOpen();

      unsubscribe();
      const countAfterUnsubscribe = mockWebSocketInstances.length;

      if (appStateCallback) {
        appStateCallback('background');
        appStateCallback('active');
      }

      expect(mockWebSocketInstances.length).toBe(countAfterUnsubscribe);
    });
  });

  describe('ping/heartbeat', () => {
    it('sends ping at configured interval after connection opens', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToGame('123', callback);
      mockWebSocketInstances[0].simulateOpen();
      mockWebSocketInstances[0].send.mockClear();

      jest.advanceTimersByTime(50000);

      expect(mockWebSocketInstances[0].send).toHaveBeenCalledWith('PING');
    });

    it('stops ping on disconnect', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      const unsubscribe = manager.subscribeToGame('123', callback);
      mockWebSocketInstances[0].simulateOpen();

      unsubscribe();
      mockWebSocketInstances[0].send.mockClear();

      jest.advanceTimersByTime(100000);

      expect(mockWebSocketInstances[0].send).not.toHaveBeenCalledWith('PING');
    });
  });

  describe('RTDS ping/heartbeat', () => {
    it('sends lowercase ping at 5-second interval after connection opens', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToCryptoPrices(['btc/usd'], callback);
      const rtdsInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      rtdsInstance.simulateOpen();
      rtdsInstance.send.mockClear();

      jest.advanceTimersByTime(5000);

      expect(rtdsInstance.send).toHaveBeenCalledWith('ping');
    });

    it('stops ping on disconnect', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      const unsubscribe = manager.subscribeToCryptoPrices(
        ['btc/usd'],
        callback,
      );
      const rtdsInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      rtdsInstance.simulateOpen();

      unsubscribe();
      rtdsInstance.send.mockClear();

      jest.advanceTimersByTime(10000);

      expect(rtdsInstance.send).not.toHaveBeenCalledWith('ping');
    });
  });

  describe('RTDS connection edge cases', () => {
    it('reuses existing connection for second subscriber', () => {
      const manager = WebSocketManager.getInstance();

      manager.subscribeToCryptoPrices(['btc/usd'], jest.fn());
      manager.subscribeToCryptoPrices(['eth/usd'], jest.fn());

      const rtdsInstances = mockWebSocketInstances.filter(
        (ws) => ws.url === 'wss://ws-live-data.polymarket.com',
      );
      expect(rtdsInstances).toHaveLength(1);
    });

    it('reuses the broad topic subscription for new symbols', () => {
      const manager = WebSocketManager.getInstance();

      manager.subscribeToCryptoPrices(['btc/usd'], jest.fn());
      const rtdsInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      rtdsInstance.simulateOpen();
      rtdsInstance.send.mockClear();

      manager.subscribeToCryptoPrices(['eth/usd'], jest.fn());

      expect(rtdsInstance.send).not.toHaveBeenCalled();
    });

    it('does not create new connection when WS is in CONNECTING state', () => {
      const manager = WebSocketManager.getInstance();

      manager.subscribeToCryptoPrices(['btc/usd'], jest.fn());
      const countAfterFirst = mockWebSocketInstances.length;

      manager.subscribeToCryptoPrices(['eth/usd'], jest.fn());

      expect(mockWebSocketInstances.length).toBe(countAfterFirst);
    });

    it('calls multiple subscriber callbacks for same symbol', () => {
      const manager = WebSocketManager.getInstance();
      const callback1 = jest.fn();
      const callback2 = jest.fn();

      manager.subscribeToCryptoPrices(['btc/usd'], callback1);
      manager.subscribeToCryptoPrices(['btc/usd'], callback2);
      const rtdsInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      rtdsInstance.simulateOpen();
      rtdsInstance.simulateMessage({
        topic: 'crypto_prices_chainlink',
        type: 'update',
        timestamp: 1700000000,
        payload: { symbol: 'btc/usd', timestamp: 1700000000, value: 67234.5 },
      });

      jest.advanceTimersByTime(250);

      expect(callback1).toHaveBeenCalled();
      expect(callback2).toHaveBeenCalled();
    });

    it('delivers updates to multiple subscriptions with overlapping symbols', () => {
      const manager = WebSocketManager.getInstance();
      const callbackA = jest.fn();
      const callbackB = jest.fn();

      manager.subscribeToCryptoPrices(['btc/usd'], callbackA);
      manager.subscribeToCryptoPrices(['btc/usd', 'eth/usd'], callbackB);
      const rtdsInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      rtdsInstance.simulateOpen();

      rtdsInstance.simulateMessage({
        topic: 'crypto_prices_chainlink',
        type: 'update',
        timestamp: 1700000000,
        payload: { symbol: 'btc/usd', timestamp: 1700000000, value: 67234.5 },
      });
      jest.advanceTimersByTime(250);

      expect(callbackA).toHaveBeenCalledTimes(1);
      expect(callbackB).toHaveBeenCalledTimes(1);

      callbackA.mockClear();
      callbackB.mockClear();

      rtdsInstance.simulateMessage({
        topic: 'crypto_prices_chainlink',
        type: 'update',
        timestamp: 1700000001,
        payload: { symbol: 'eth/usd', timestamp: 1700000001, value: 3500.0 },
      });
      jest.advanceTimersByTime(250);

      expect(callbackA).not.toHaveBeenCalled();
      expect(callbackB).toHaveBeenCalledTimes(1);
    });

    it('ignores messages with non-crypto_prices_chainlink topic', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToCryptoPrices(['btc/usd'], callback);
      const rtdsInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      rtdsInstance.simulateOpen();
      rtdsInstance.simulateMessage({
        topic: 'orderbook',
        type: 'update',
        timestamp: 1700000000,
        payload: { symbol: 'btc/usd', timestamp: 1700000000, value: 67234.5 },
      });

      jest.advanceTimersByTime(250);

      expect(callback).not.toHaveBeenCalled();
    });

    it('ignores messages with missing payload', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToCryptoPrices(['btc/usd'], callback);
      const rtdsInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      rtdsInstance.simulateOpen();
      rtdsInstance.simulateMessage({
        topic: 'crypto_prices_chainlink',
        type: 'update',
        timestamp: 1700000000,
      });

      jest.advanceTimersByTime(250);

      expect(callback).not.toHaveBeenCalled();
    });

    it('handles onerror without crashing', () => {
      const manager = WebSocketManager.getInstance();

      manager.subscribeToCryptoPrices(['btc/usd'], jest.fn());
      const rtdsInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];

      expect(() => rtdsInstance.simulateError()).not.toThrow();
    });

    it('does not send subscribe when WS is not open', () => {
      const manager = WebSocketManager.getInstance();

      manager.subscribeToCryptoPrices(['btc/usd'], jest.fn());
      const rtdsInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];

      expect(rtdsInstance.send).not.toHaveBeenCalled();
    });

    it('does not send unsubscribe when WS is not open', () => {
      const manager = WebSocketManager.getInstance();

      const unsubscribe = manager.subscribeToCryptoPrices(
        ['btc/usd'],
        jest.fn(),
      );
      const rtdsInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      rtdsInstance.send.mockClear();

      unsubscribe();

      expect(rtdsInstance.send).not.toHaveBeenCalled();
    });

    it('cleans up RTDS connection with throttle timer active', () => {
      const manager = WebSocketManager.getInstance();

      manager.subscribeToCryptoPrices(['btc/usd'], jest.fn());
      const rtdsInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      rtdsInstance.simulateOpen();

      rtdsInstance.simulateMessage({
        topic: 'crypto_prices_chainlink',
        type: 'update',
        timestamp: 1700000000,
        payload: { symbol: 'btc/usd', timestamp: 1700000000, value: 67234.5 },
      });

      WebSocketManager.resetInstance();

      expect(() => jest.advanceTimersByTime(100)).not.toThrow();
    });

    it('handles cleanup when rtdsWs is null', () => {
      WebSocketManager.getInstance();

      expect(() => WebSocketManager.resetInstance()).not.toThrow();
    });

    it('resubscribes all symbols on reconnect after close', () => {
      const manager = WebSocketManager.getInstance();

      manager.subscribeToCryptoPrices(['btc/usd'], jest.fn());
      manager.subscribeToCryptoPrices(['eth/usd'], jest.fn());
      const firstInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      firstInstance.simulateOpen();
      firstInstance.simulateClose();

      jest.advanceTimersByTime(3000);

      const secondInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      secondInstance.simulateOpen();

      expect(secondInstance.send).toHaveBeenCalledWith(
        JSON.stringify({
          action: 'subscribe',
          subscriptions: [
            {
              topic: 'crypto_prices_chainlink',
              type: 'update',
            },
          ],
        }),
      );
    });

    it('reconnectAll only connects RTDS when only RTDS has subscriptions', () => {
      const manager = WebSocketManager.getInstance();

      manager.subscribeToCryptoPrices(['btc/usd'], jest.fn());
      const rtdsInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      rtdsInstance.simulateOpen();

      const countBefore = mockWebSocketInstances.length;

      if (appStateCallback) {
        appStateCallback('background');
        appStateCallback('active');
      }

      expect(mockWebSocketInstances.length).toBe(countBefore + 1);
      expect(
        mockWebSocketInstances[mockWebSocketInstances.length - 1].url,
      ).toBe('wss://ws-live-data.polymarket.com');
    });

    it('clears throttle timer when buffer empties after flush', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToCryptoPrices(['btc/usd'], callback);
      const rtdsInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      rtdsInstance.simulateOpen();

      rtdsInstance.simulateMessage({
        topic: 'crypto_prices_chainlink',
        type: 'update',
        timestamp: 1700000000,
        payload: { symbol: 'btc/usd', timestamp: 1700000000, value: 67234.5 },
      });

      jest.advanceTimersByTime(250);
      expect(callback).toHaveBeenCalledTimes(1);

      callback.mockClear();
      jest.advanceTimersByTime(250);

      expect(callback).not.toHaveBeenCalled();
    });
  });

  describe('getConnectionStatus', () => {
    it('returns connection status with all fields populated', () => {
      const manager = WebSocketManager.getInstance();

      expect(manager.getConnectionStatus()).toEqual({
        sportsConnected: false,
        marketConnected: false,
        rtdsConnected: false,
        gameSubscriptionCount: 0,
        priceSubscriptionCount: 0,
        cryptoPriceSubscriptionCount: 0,
        orderbookSubscriptionCount: 0,
      });

      manager.subscribeToGame('123', jest.fn());
      mockWebSocketInstances[0].simulateOpen();

      manager.subscribeToMarketPrices(['token1'], jest.fn());
      mockWebSocketInstances[1].simulateOpen();

      manager.subscribeToCryptoPrices(['btc/usd'], jest.fn());
      mockWebSocketInstances[2].simulateOpen();

      manager.subscribeToOrderbook('token2', jest.fn());

      expect(manager.getConnectionStatus()).toEqual({
        sportsConnected: true,
        marketConnected: true,
        rtdsConnected: true,
        gameSubscriptionCount: 1,
        priceSubscriptionCount: 1,
        cryptoPriceSubscriptionCount: 1,
        orderbookSubscriptionCount: 1,
      });
    });
  });

  describe('subscribeToConnectionStatus', () => {
    it('invokes the callback immediately with the current status', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToConnectionStatus(callback);

      expect(callback).toHaveBeenCalledTimes(1);
      expect(callback).toHaveBeenCalledWith({
        sportsConnected: false,
        marketConnected: false,
        rtdsConnected: false,
      });
    });

    it('emits again only when a channel actually transitions', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToConnectionStatus(callback);
      // Initial push.
      expect(callback).toHaveBeenCalledTimes(1);

      manager.subscribeToMarketPrices(['token1'], jest.fn());
      mockWebSocketInstances[0].simulateOpen();

      expect(callback).toHaveBeenCalledTimes(2);
      expect(callback).toHaveBeenLastCalledWith({
        sportsConnected: false,
        marketConnected: true,
        rtdsConnected: false,
      });
    });

    it('does not emit on redundant open events (dedup at the source)', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.subscribeToConnectionStatus(callback);
      manager.subscribeToMarketPrices(['token1'], jest.fn());
      mockWebSocketInstances[0].simulateOpen();

      const callsAfterOpen = callback.mock.calls.length;

      // A second open with no derived-state change must not fan out again.
      mockWebSocketInstances[0].simulateOpen();

      expect(callback).toHaveBeenCalledTimes(callsAfterOpen);
    });

    it('fans out a single transition to all subscribers', () => {
      const manager = WebSocketManager.getInstance();
      const callback1 = jest.fn();
      const callback2 = jest.fn();

      manager.subscribeToConnectionStatus(callback1);
      manager.subscribeToConnectionStatus(callback2);

      manager.subscribeToMarketPrices(['token1'], jest.fn());
      mockWebSocketInstances[0].simulateOpen();

      expect(callback1).toHaveBeenLastCalledWith({
        sportsConnected: false,
        marketConnected: true,
        rtdsConnected: false,
      });
      expect(callback2).toHaveBeenLastCalledWith({
        sportsConnected: false,
        marketConnected: true,
        rtdsConnected: false,
      });
    });

    it('stops notifying after unsubscribe', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      const unsubscribe = manager.subscribeToConnectionStatus(callback);
      const callsBefore = callback.mock.calls.length;
      unsubscribe();

      manager.subscribeToMarketPrices(['token1'], jest.fn());
      mockWebSocketInstances[0].simulateOpen();

      expect(callback).toHaveBeenCalledTimes(callsBefore);
    });
  });

  describe('cleanup', () => {
    it('cleans up AppState listener on reset', () => {
      mockRemoveListener.mockClear();

      WebSocketManager.getInstance();
      WebSocketManager.resetInstance();

      expect(mockRemoveListener).toHaveBeenCalled();
    });

    it('closes all connections', () => {
      const manager = WebSocketManager.getInstance();

      manager.subscribeToGame('123', jest.fn());
      mockWebSocketInstances[0].simulateOpen();

      manager.subscribeToMarketPrices(['token1'], jest.fn());
      mockWebSocketInstances[1].simulateOpen();

      manager.subscribeToCryptoPrices(['btc/usd'], jest.fn());
      mockWebSocketInstances[2].simulateOpen();

      WebSocketManager.resetInstance();

      expect(mockWebSocketInstances[0].close).toHaveBeenCalled();
      expect(mockWebSocketInstances[1].close).toHaveBeenCalled();
      expect(mockWebSocketInstances[2].close).toHaveBeenCalled();
    });

    it('clears all subscriptions', () => {
      const manager = WebSocketManager.getInstance();

      manager.subscribeToGame('123', jest.fn());
      manager.subscribeToMarketPrices(['token1'], jest.fn());
      manager.subscribeToCryptoPrices(['btc/usd'], jest.fn());

      expect(manager.getConnectionStatus().gameSubscriptionCount).toBe(1);
      expect(manager.getConnectionStatus().priceSubscriptionCount).toBe(1);
      expect(manager.getConnectionStatus().cryptoPriceSubscriptionCount).toBe(
        1,
      );

      WebSocketManager.resetInstance();
      const newManager = WebSocketManager.getInstance();

      expect(newManager.getConnectionStatus().gameSubscriptionCount).toBe(0);
      expect(newManager.getConnectionStatus().priceSubscriptionCount).toBe(0);
      expect(
        newManager.getConnectionStatus().cryptoPriceSubscriptionCount,
      ).toBe(0);
    });
  });

  describe('market subscriber callback isolation', () => {
    it('continues invoking remaining subscribers under same subscription key when one callback throws', () => {
      const manager = WebSocketManager.getInstance();
      const throwingCallback = jest.fn(() => {
        throw new Error('market subscriber failed');
      });
      const healthyCallback = jest.fn();

      manager.subscribeToMarketPrices(['token1'], throwingCallback);
      manager.subscribeToMarketPrices(['token1'], healthyCallback);
      mockWebSocketInstances[0].simulateOpen();
      mockWebSocketInstances[0].simulateMessage({
        event_type: 'price_change',
        market: 'market-1',
        price_changes: [
          {
            asset_id: 'token1',
            price: '0.65',
            best_bid: '0.64',
            best_ask: '0.65',
          },
        ],
        timestamp: '2025-01-12T12:00:00Z',
      });

      expect(throwingCallback).toHaveBeenCalledTimes(1);
      expect(healthyCallback).toHaveBeenCalledTimes(1);
    });

    it('continues invoking subscribers across different subscription keys when one callback throws', () => {
      const manager = WebSocketManager.getInstance();
      const throwingCallback = jest.fn(() => {
        throw new Error('market subscriber failed');
      });
      const healthyCallback = jest.fn();

      manager.subscribeToMarketPrices(['token1'], throwingCallback);
      manager.subscribeToMarketPrices(['token2'], healthyCallback);
      mockWebSocketInstances[0].simulateOpen();
      mockWebSocketInstances[0].simulateMessage({
        event_type: 'price_change',
        market: 'market-1',
        price_changes: [
          {
            asset_id: 'token1',
            price: '0.65',
            best_bid: '0.64',
            best_ask: '0.65',
          },
          {
            asset_id: 'token2',
            price: '0.35',
            best_bid: '0.34',
            best_ask: '0.35',
          },
        ],
        timestamp: '2025-01-12T12:00:00Z',
      });

      expect(throwingCallback).toHaveBeenCalledTimes(1);
      expect(healthyCallback).toHaveBeenCalledTimes(1);
    });

    it('keeps delivering updates to a healthy subscriber after a peer threw on a prior message', () => {
      const manager = WebSocketManager.getInstance();
      const throwingCallback = jest.fn().mockImplementationOnce(() => {
        throw new Error('market subscriber failed');
      });
      const healthyCallback = jest.fn();

      manager.subscribeToMarketPrices(['token1'], throwingCallback);
      manager.subscribeToMarketPrices(['token1'], healthyCallback);
      mockWebSocketInstances[0].simulateOpen();

      mockWebSocketInstances[0].simulateMessage({
        event_type: 'price_change',
        market: 'market-1',
        price_changes: [
          {
            asset_id: 'token1',
            price: '0.65',
            best_bid: '0.64',
            best_ask: '0.65',
          },
        ],
        timestamp: '2025-01-12T12:00:00Z',
      });
      mockWebSocketInstances[0].simulateMessage({
        event_type: 'price_change',
        market: 'market-1',
        price_changes: [
          {
            asset_id: 'token1',
            price: '0.66',
            best_bid: '0.65',
            best_ask: '0.66',
          },
        ],
        timestamp: '2025-01-12T12:00:01Z',
      });
      // Price emission is throttled: the first message flushes immediately
      // (leading edge) and the second is coalesced into the trailing flush.
      jest.advanceTimersByTime(250);

      expect(throwingCallback).toHaveBeenCalledTimes(2);
      expect(healthyCallback).toHaveBeenCalledTimes(2);
    });
  });

  describe('error observability', () => {
    it('logs to Logger.error with structured context when a market subscriber throws', () => {
      const manager = WebSocketManager.getInstance();
      const throwingCallback = jest.fn(() => {
        throw new Error('market subscriber failed');
      });

      manager.subscribeToMarketPrices(['token1'], throwingCallback);
      mockWebSocketInstances[0].simulateOpen();
      mockedLoggerError.mockClear();
      mockWebSocketInstances[0].simulateMessage({
        event_type: 'price_change',
        market: 'market-1',
        price_changes: [
          {
            asset_id: 'token1',
            price: '0.65',
            best_bid: '0.64',
            best_ask: '0.65',
          },
        ],
        timestamp: '2025-01-12T12:00:00Z',
      });

      expect(mockedLoggerError).toHaveBeenCalledTimes(1);
      const [errorArg, optionsArg] = mockedLoggerError.mock.calls[0];
      expect(errorArg).toBeInstanceOf(Error);
      expect((errorArg as Error).message).toBe('market subscriber failed');
      expect(optionsArg).toMatchObject({
        tags: {
          feature: PREDICT_CONSTANTS.FEATURE_NAME,
          provider: POLYMARKET_PROVIDER_ID,
          channel: 'market',
        },
        context: {
          name: 'WebSocketManager',
          data: {
            method: 'flushMarketPriceUpdates',
            subscriptionKey: 'token1',
          },
        },
      });
    });

    it('does not report transient market WebSocket onerror events', () => {
      const manager = WebSocketManager.getInstance();
      manager.subscribeToMarketPrices(['token1'], jest.fn());
      mockedLoggerError.mockClear();

      mockWebSocketInstances[0].simulateError();

      expect(mockedLoggerError).not.toHaveBeenCalled();
    });

    it('does not report transient sports WebSocket onerror events', () => {
      const manager = WebSocketManager.getInstance();
      manager.subscribeToGame('123', jest.fn());
      mockedLoggerError.mockClear();

      mockWebSocketInstances[0].simulateError();

      expect(mockedLoggerError).not.toHaveBeenCalled();
    });

    it('does not report transient RTDS WebSocket onerror events', () => {
      const manager = WebSocketManager.getInstance();
      manager.subscribeToCryptoPrices(['btc/usd'], jest.fn());
      const rtdsInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      mockedLoggerError.mockClear();

      rtdsInstance.simulateError();

      expect(mockedLoggerError).not.toHaveBeenCalled();
    });
  });

  describe('reconnect scheduling mutex', () => {
    it('does not stack timeouts when sports onclose fires multiple times in succession', () => {
      const manager = WebSocketManager.getInstance();
      manager.subscribeToGame('123', jest.fn());
      mockWebSocketInstances[0].simulateOpen();

      const countAfterOpen = mockWebSocketInstances.length;

      mockWebSocketInstances[0].simulateClose();
      mockWebSocketInstances[0].simulateClose();

      jest.advanceTimersByTime(60000);

      expect(mockWebSocketInstances.length).toBe(countAfterOpen + 1);
    });

    it('does not stack timeouts when market onclose fires multiple times in succession', () => {
      const manager = WebSocketManager.getInstance();
      manager.subscribeToMarketPrices(['token1'], jest.fn());
      mockWebSocketInstances[0].simulateOpen();

      const countAfterOpen = mockWebSocketInstances.length;

      mockWebSocketInstances[0].simulateClose();
      mockWebSocketInstances[0].simulateClose();

      jest.advanceTimersByTime(60000);

      expect(mockWebSocketInstances.length).toBe(countAfterOpen + 1);
    });

    it('does not stack timeouts when RTDS onclose fires multiple times in succession', () => {
      const manager = WebSocketManager.getInstance();
      manager.subscribeToCryptoPrices(['btc/usd'], jest.fn());
      const rtdsInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      rtdsInstance.simulateOpen();

      const countAfterOpen = mockWebSocketInstances.length;

      rtdsInstance.simulateClose();
      rtdsInstance.simulateClose();

      jest.advanceTimersByTime(60000);

      expect(mockWebSocketInstances.length).toBe(countAfterOpen + 1);
    });

    it('does not burn reconnect attempt budget when sports onclose fires duplicate times before the first reconnect fires', () => {
      const manager = WebSocketManager.getInstance();
      manager.subscribeToGame('123', jest.fn());
      mockWebSocketInstances[0].simulateOpen();

      mockWebSocketInstances[0].simulateClose();
      mockWebSocketInstances[0].simulateClose();
      mockWebSocketInstances[0].simulateClose();

      jest.advanceTimersByTime(3000);
      expect(mockWebSocketInstances).toHaveLength(2);

      for (let i = 1; i <= 4; i++) {
        const lastIdx = mockWebSocketInstances.length - 1;
        mockWebSocketInstances[lastIdx].simulateClose();
        jest.advanceTimersByTime((i + 1) * 3000);
      }

      expect(mockWebSocketInstances).toHaveLength(6);

      // Sports keeps retrying past the old attempt cap (delay capped at 30s
      // once attempts exceed the linear backoff window).
      const lastIdx = mockWebSocketInstances.length - 1;
      mockWebSocketInstances[lastIdx].simulateClose();
      jest.advanceTimersByTime(18000);
      expect(mockWebSocketInstances).toHaveLength(7);
    });
  });

  describe('market price cache', () => {
    const simulatePriceMessage = (
      ws: MockWebSocket,
      tokenId: string,
      price: string,
    ) => {
      ws.simulateMessage({
        event_type: 'price_change',
        market: 'm1',
        price_changes: [
          {
            asset_id: tokenId,
            price,
            best_bid: price,
            best_ask: price,
          },
        ],
        timestamp: '2025-01-12T12:00:00Z',
      });
    };

    it('does not replay a quote from before the last subscriber left', () => {
      const manager = WebSocketManager.getInstance();
      const unsubscribe = manager.subscribeToMarketPrices(
        ['token1'],
        jest.fn(),
      );
      // A second subscription keeps the socket open after `unsubscribe`.
      manager.subscribeToMarketPrices(['token-other'], jest.fn());
      mockWebSocketInstances[0].simulateOpen();
      simulatePriceMessage(mockWebSocketInstances[0], 'token1', '0.40');

      unsubscribe();
      const returningCallback = jest.fn();
      manager.subscribeToMarketPrices(['token1'], returningCallback);

      expect(returningCallback).not.toHaveBeenCalled();
    });

    it('keeps replaying a quote another subscriber still receives', () => {
      const manager = WebSocketManager.getInstance();
      const unsubscribeHome = manager.subscribeToMarketPrices(
        ['token1', 'token2'],
        jest.fn(),
      );
      manager.subscribeToMarketPrices(['token1'], jest.fn());
      mockWebSocketInstances[0].simulateOpen();
      simulatePriceMessage(mockWebSocketInstances[0], 'token1', '0.40');

      unsubscribeHome();
      const lateCallback = jest.fn();
      manager.subscribeToMarketPrices(['token1'], lateCallback);

      expect(lateCallback).toHaveBeenCalledWith([
        expect.objectContaining({ tokenId: 'token1', price: 0.4 }),
      ]);
    });

    it('delivers cached prices synchronously to a new subscriber when prices are available', () => {
      const manager = WebSocketManager.getInstance();
      const firstCallback = jest.fn();
      manager.subscribeToMarketPrices(['token1'], firstCallback);
      mockWebSocketInstances[0].simulateOpen();
      simulatePriceMessage(mockWebSocketInstances[0], 'token1', '0.65');
      firstCallback.mockClear();

      const lateCallback = jest.fn();
      manager.subscribeToMarketPrices(['token1'], lateCallback);

      expect(lateCallback).toHaveBeenCalledTimes(1);
      expect(lateCallback).toHaveBeenCalledWith([
        { tokenId: 'token1', price: 0.65, bestBid: 0.65, bestAsk: 0.65 },
      ]);
    });

    it('does not invoke a new subscriber if no cached prices exist for the requested tokens', () => {
      const manager = WebSocketManager.getInstance();
      const firstCallback = jest.fn();
      manager.subscribeToMarketPrices(['token1'], firstCallback);
      mockWebSocketInstances[0].simulateOpen();
      simulatePriceMessage(mockWebSocketInstances[0], 'token1', '0.65');

      const otherTokenCallback = jest.fn();
      manager.subscribeToMarketPrices(['token2'], otherTokenCallback);

      expect(otherTokenCallback).not.toHaveBeenCalled();
    });

    it('only delivers cached prices for tokens the new subscriber requested', () => {
      const manager = WebSocketManager.getInstance();
      manager.subscribeToMarketPrices(['token1', 'token2'], jest.fn());
      mockWebSocketInstances[0].simulateOpen();
      mockWebSocketInstances[0].simulateMessage({
        event_type: 'price_change',
        market: 'm1',
        price_changes: [
          {
            asset_id: 'token1',
            price: '0.10',
            best_bid: '0.10',
            best_ask: '0.10',
          },
          {
            asset_id: 'token2',
            price: '0.90',
            best_bid: '0.90',
            best_ask: '0.90',
          },
        ],
        timestamp: '2025-01-12T12:00:00Z',
      });

      const lateCallback = jest.fn();
      manager.subscribeToMarketPrices(['token2'], lateCallback);

      expect(lateCallback).toHaveBeenCalledTimes(1);
      expect(lateCallback.mock.calls[0][0]).toEqual([
        { tokenId: 'token2', price: 0.9, bestBid: 0.9, bestAsk: 0.9 },
      ]);
    });

    it('serves the most recent price after multiple updates for the same token', () => {
      const manager = WebSocketManager.getInstance();
      manager.subscribeToMarketPrices(['token1'], jest.fn());
      mockWebSocketInstances[0].simulateOpen();
      simulatePriceMessage(mockWebSocketInstances[0], 'token1', '0.50');
      simulatePriceMessage(mockWebSocketInstances[0], 'token1', '0.65');
      simulatePriceMessage(mockWebSocketInstances[0], 'token1', '0.72');

      const lateCallback = jest.fn();
      manager.subscribeToMarketPrices(['token1'], lateCallback);

      expect(lateCallback).toHaveBeenCalledWith([
        { tokenId: 'token1', price: 0.72, bestBid: 0.72, bestAsk: 0.72 },
      ]);
    });

    it('clears cache on resetInstance so a fresh manager has no stale prices', () => {
      const manager = WebSocketManager.getInstance();
      manager.subscribeToMarketPrices(['token1'], jest.fn());
      mockWebSocketInstances[0].simulateOpen();
      simulatePriceMessage(mockWebSocketInstances[0], 'token1', '0.65');

      WebSocketManager.resetInstance();
      mockWebSocketInstances = [];

      const freshManager = WebSocketManager.getInstance();
      const lateCallback = jest.fn();
      freshManager.subscribeToMarketPrices(['token1'], lateCallback);

      expect(lateCallback).not.toHaveBeenCalled();
    });

    it('clears cache when the last subscriber unsubscribes so the next subscription gets fresh data', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();
      const unsubscribe = manager.subscribeToMarketPrices(['token1'], callback);
      mockWebSocketInstances[0].simulateOpen();
      simulatePriceMessage(mockWebSocketInstances[0], 'token1', '0.65');

      unsubscribe();

      const lateCallback = jest.fn();
      manager.subscribeToMarketPrices(['token1'], lateCallback);

      expect(lateCallback).not.toHaveBeenCalled();
    });

    it('clears cache when the app goes to background so resumed sessions do not replay stale prices', () => {
      const manager = WebSocketManager.getInstance();
      manager.subscribeToMarketPrices(['token1'], jest.fn());
      mockWebSocketInstances[0].simulateOpen();
      simulatePriceMessage(mockWebSocketInstances[0], 'token1', '0.65');

      expect(appStateCallback).not.toBeNull();
      if (appStateCallback) {
        appStateCallback('background');
      }

      const lateCallback = jest.fn();
      manager.subscribeToMarketPrices(['token1'], lateCallback);

      expect(lateCallback).not.toHaveBeenCalled();
    });

    it('isolates a throwing callback during cached snapshot delivery and logs to Logger.error', () => {
      const manager = WebSocketManager.getInstance();
      manager.subscribeToMarketPrices(['token1'], jest.fn());
      mockWebSocketInstances[0].simulateOpen();
      simulatePriceMessage(mockWebSocketInstances[0], 'token1', '0.65');
      mockedLoggerError.mockClear();

      const throwingCallback = jest.fn(() => {
        throw new Error('subscriber threw on snapshot');
      });
      expect(() =>
        manager.subscribeToMarketPrices(['token1'], throwingCallback),
      ).not.toThrow();

      expect(throwingCallback).toHaveBeenCalledTimes(1);
      expect(mockedLoggerError).toHaveBeenCalledTimes(1);
      expect(mockedLoggerError.mock.calls[0][1]).toMatchObject({
        tags: { channel: 'market' },
        context: { data: { method: 'subscribeToMarketPrices' } },
      });
    });
  });

  describe('market heartbeat staleness detection', () => {
    it('closes the socket and reconnects when no message arrives within the stale threshold', () => {
      const manager = WebSocketManager.getInstance();
      manager.subscribeToMarketPrices(['token1'], jest.fn());
      const ws = mockWebSocketInstances[0];
      ws.simulateOpen();

      const countAfterOpen = mockWebSocketInstances.length;

      jest.advanceTimersByTime(60000 + 5000);

      expect(ws.close).toHaveBeenCalled();

      ws.simulateClose();
      jest.advanceTimersByTime(3000);

      expect(mockWebSocketInstances.length).toBeGreaterThan(countAfterOpen);
    });

    it('does not close the socket while messages keep arriving below the stale threshold', () => {
      const manager = WebSocketManager.getInstance();
      manager.subscribeToMarketPrices(['token1'], jest.fn());
      const ws = mockWebSocketInstances[0];
      ws.simulateOpen();

      for (let i = 0; i < 10; i++) {
        jest.advanceTimersByTime(5000);
        ws.simulateMessage({
          event_type: 'price_change',
          market: 'm1',
          price_changes: [
            {
              asset_id: 'token1',
              price: '0.50',
              best_bid: '0.50',
              best_ask: '0.50',
            },
          ],
          timestamp: '2025-01-12T12:00:00Z',
        });
      }

      expect(ws.close).not.toHaveBeenCalled();
    });

    it('logs to Logger.error with structured context when market heartbeat fires reconnect', () => {
      const manager = WebSocketManager.getInstance();
      manager.subscribeToMarketPrices(['token1'], jest.fn());
      mockWebSocketInstances[0].simulateOpen();
      mockedLoggerError.mockClear();

      jest.advanceTimersByTime(65000);

      expect(mockedLoggerError).toHaveBeenCalled();
      const optionsArg = mockedLoggerError.mock.calls[0][1];
      expect(optionsArg).toMatchObject({
        tags: { channel: 'market' },
        context: {
          name: 'WebSocketManager',
          data: { method: 'marketHeartbeat' },
        },
      });
    });

    it('stops the heartbeat timer on disconnect so it does not fire after unsubscribe', () => {
      const manager = WebSocketManager.getInstance();
      const unsubscribe = manager.subscribeToMarketPrices(
        ['token1'],
        jest.fn(),
      );
      const ws = mockWebSocketInstances[0];
      ws.simulateOpen();
      unsubscribe();
      mockedLoggerError.mockClear();

      jest.advanceTimersByTime(120000);

      expect(mockedLoggerError).not.toHaveBeenCalled();
    });
  });

  describe('RTDS heartbeat staleness detection', () => {
    it('closes the RTDS socket and reconnects when no message arrives within the RTDS stale threshold', () => {
      const manager = WebSocketManager.getInstance();
      manager.subscribeToCryptoPrices(['btc/usd'], jest.fn());
      const rtdsInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      rtdsInstance.simulateOpen();

      const countAfterOpen = mockWebSocketInstances.length;

      jest.advanceTimersByTime(15000 + 5000);

      expect(rtdsInstance.close).toHaveBeenCalled();

      rtdsInstance.simulateClose();
      jest.advanceTimersByTime(3000);

      expect(mockWebSocketInstances.length).toBeGreaterThan(countAfterOpen);
    });

    it('does not close the RTDS socket while messages keep arriving below the threshold', () => {
      const manager = WebSocketManager.getInstance();
      manager.subscribeToCryptoPrices(['btc/usd'], jest.fn());
      const rtdsInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      rtdsInstance.simulateOpen();

      for (let i = 0; i < 5; i++) {
        jest.advanceTimersByTime(4000);
        rtdsInstance.simulateMessage({
          topic: 'crypto_prices_chainlink',
          type: 'update',
          timestamp: 1700000000 + i,
          payload: {
            symbol: 'btc/usd',
            timestamp: 1700000000 + i,
            value: 67234.5,
          },
        });
      }

      expect(rtdsInstance.close).not.toHaveBeenCalled();
    });

    it('does not call Logger.error on the first RTDS heartbeat timeout (transient blip)', () => {
      const manager = WebSocketManager.getInstance();
      manager.subscribeToCryptoPrices(['btc/usd'], jest.fn());
      const rtdsInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      rtdsInstance.simulateOpen();
      mockedLoggerError.mockClear();

      // First timeout: should NOT reach Sentry (treated as a transient blip)
      jest.advanceTimersByTime(20000);

      expect(mockedLoggerError).not.toHaveBeenCalled();
    });

    it('logs to Logger.error with structured context on repeated RTDS heartbeat timeouts', () => {
      const manager = WebSocketManager.getInstance();
      manager.subscribeToCryptoPrices(['btc/usd'], jest.fn());
      const rtdsInstance =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      rtdsInstance.simulateOpen();
      mockedLoggerError.mockClear();

      // First timeout: close fired, onclose schedules reconnect
      jest.advanceTimersByTime(20000);
      expect(mockedLoggerError).not.toHaveBeenCalled();

      // Simulate reconnect: new socket opens but stays stale again
      const rtdsInstance2 =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      rtdsInstance2.simulateOpen();

      // Second timeout: now Logger.error should fire
      jest.advanceTimersByTime(20000);

      expect(mockedLoggerError).toHaveBeenCalled();
      expect(mockedLoggerError.mock.calls[0][1]).toMatchObject({
        tags: { channel: 'rtds' },
        context: {
          name: 'WebSocketManager',
          data: { method: 'rtdsHeartbeat' },
        },
      });
    });
  });

  describe('sports heartbeat staleness detection', () => {
    it('closes the socket and reconnects when no message arrives within the stale threshold', () => {
      const manager = WebSocketManager.getInstance();
      manager.subscribeToGame('123', jest.fn());
      const ws = mockWebSocketInstances[0];
      ws.simulateOpen();

      const countAfterOpen = mockWebSocketInstances.length;

      jest.advanceTimersByTime(60000 + 5000);

      expect(ws.close).toHaveBeenCalled();

      ws.simulateClose();
      jest.advanceTimersByTime(3000);

      expect(mockWebSocketInstances.length).toBeGreaterThan(countAfterOpen);
    });

    it('does not close the socket while messages keep arriving below the stale threshold', () => {
      const manager = WebSocketManager.getInstance();
      manager.subscribeToGame('123', jest.fn());
      const ws = mockWebSocketInstances[0];
      ws.simulateOpen();

      // Run well past the 60s threshold: every game data or PONG message must
      // reset the staleness clock.
      for (let i = 0; i < 16; i++) {
        jest.advanceTimersByTime(5000);
        if (i % 2 === 0) {
          ws.simulateMessage({
            gameId: 123,
            score: '21-14',
            elapsed: '12:34',
            period: 'Q2',
            live: true,
            ended: false,
          });
        } else {
          ws.simulateRawMessage('PONG');
        }
      }

      expect(ws.close).not.toHaveBeenCalled();
    });

    it('does not call Logger.error on the first sports heartbeat timeout (transient blip)', () => {
      const manager = WebSocketManager.getInstance();
      manager.subscribeToGame('123', jest.fn());
      mockWebSocketInstances[0].simulateOpen();
      mockedLoggerError.mockClear();

      jest.advanceTimersByTime(60000 + 5000);

      expect(mockedLoggerError).not.toHaveBeenCalled();
    });

    it('logs to Logger.error with structured context on the second consecutive sports heartbeat timeout', () => {
      const manager = WebSocketManager.getInstance();
      manager.subscribeToGame('123', jest.fn());
      mockWebSocketInstances[0].simulateOpen();
      mockedLoggerError.mockClear();

      // First timeout: close fired, onclose schedules reconnect.
      jest.advanceTimersByTime(60000 + 5000);
      expect(mockedLoggerError).not.toHaveBeenCalled();

      mockWebSocketInstances[0].simulateClose();
      jest.advanceTimersByTime(3000);

      // Simulate reconnect: new socket opens but stays stale again.
      const reconnected =
        mockWebSocketInstances[mockWebSocketInstances.length - 1];
      reconnected.simulateOpen();
      jest.advanceTimersByTime(60000 + 5000);

      expect(mockedLoggerError).toHaveBeenCalledTimes(1);
      expect(mockedLoggerError.mock.calls[0][1]).toMatchObject({
        tags: { channel: 'sports' },
        context: {
          name: 'WebSocketManager',
          data: { method: 'sportsHeartbeat' },
        },
      });
    });

    it('stops the heartbeat timer on disconnect so it does not fire after unsubscribe', () => {
      const manager = WebSocketManager.getInstance();
      const unsubscribe = manager.subscribeToGame('123', jest.fn());
      mockWebSocketInstances[0].simulateOpen();
      unsubscribe();
      mockedLoggerError.mockClear();

      jest.advanceTimersByTime(120000);

      expect(mockedLoggerError).not.toHaveBeenCalled();
    });
  });

  describe('PolyBolt crypto prices', () => {
    it('defers PolyBolt subscriptions until the outage clears', () => {
      const manager = WebSocketManager.getInstance();
      setPolymarketUnavailable(true);
      manager.useCryptoFeed({
        mode: 'polybolt',
        credentials: { apiKey: 'key', secret: 'secret', passphrase: 'pass' },
      });
      manager.subscribeToCryptoPrices(['btc/usd'], jest.fn());
      expect(mockWebSocketInstances).toHaveLength(0);
      setPolymarketUnavailable(false);
      appStateCallback?.('active');
      expect(mockWebSocketInstances.map((socket) => socket.url)).toEqual([
        'wss://ws-live-v2.polymarket.com/ws',
      ]);
    });
    it('subscribes with btcusd and reports the caller symbol', () => {
      const manager = WebSocketManager.getInstance();
      const callback = jest.fn();

      manager.useCryptoFeed({
        mode: 'polybolt',
        credentials: {
          apiKey: 'key',
          secret: 'secret',
          passphrase: 'pass',
        },
      });
      manager.subscribeToCryptoPrices(['btc/usd'], callback, {
        twapWindowSeconds: 30,
      });

      expect(
        mockWebSocketInstances.some((socket) =>
          socket.url.includes('ws-live-data.polymarket.com'),
        ),
      ).toBe(false);

      const socket = mockWebSocketInstances.find(
        (candidate) => candidate.url === 'wss://ws-live-v2.polymarket.com/ws',
      );
      if (!socket) {
        throw new Error('PolyBolt socket was not opened');
      }

      socket.simulateOpen();
      const authFrame = JSON.parse(socket.send.mock.calls[0][0] as string) as {
        rid: string;
      };
      socket.simulateMessage({ op: 'authed', rid: authFrame.rid });

      expect(JSON.parse(socket.send.mock.calls[1][0] as string)).toEqual(
        expect.objectContaining({
          op: 'subscribe',
          subscriptions: [
            {
              channel: 'price.crypto.twap',
              filter: {
                symbol: 'btcusd',
                window_seconds: 60,
                provider: 'chainlink',
              },
            },
          ],
        }),
      );

      socket.simulateMessage({
        v: 1,
        channel: 'price.crypto.twap',
        snapshot: true,
        payload: {
          symbol: 'btcusd',
          window_seconds: 60,
          source: 'chainlink',
          data: [
            { timestamp: 2, full_accuracy_value: '11' },
            { timestamp: 1, full_accuracy_value: '10' },
          ],
        },
      });

      expect(callback).toHaveBeenNthCalledWith(1, {
        symbol: 'btc/usd',
        price: 10,
        timestamp: 1,
        twapWindowSeconds: 60,
      });
      expect(callback).toHaveBeenNthCalledWith(2, {
        symbol: 'btc/usd',
        price: 11,
        timestamp: 2,
        twapWindowSeconds: 60,
      });
    });

    const openPolyboltSocket = () => {
      const socket = mockWebSocketInstances.find(
        (candidate) => candidate.url === 'wss://ws-live-v2.polymarket.com/ws',
      );
      if (!socket) {
        throw new Error('PolyBolt socket was not opened');
      }
      socket.simulateOpen();
      const authFrame = JSON.parse(socket.send.mock.calls[0][0] as string) as {
        rid: string;
      };
      socket.simulateMessage({ op: 'authed', rid: authFrame.rid });
      return socket;
    };

    const livePoint = (source: string, value: string) => ({
      v: 1,
      channel: 'price.crypto',
      seq: 1,
      ts: 1,
      payload: {
        symbol: 'btcusd',
        value: Number(value),
        full_accuracy_value: value,
        timestamp: 1_000,
        source,
      },
    });

    it('keeps a Chainlink and a Binance BTC market apart', () => {
      const manager = WebSocketManager.getInstance();
      const chainlinkCallback = jest.fn();
      const binanceCallback = jest.fn();
      manager.useCryptoFeed({
        mode: 'polybolt',
        credentials: { apiKey: 'key', secret: 'secret', passphrase: 'pass' },
      });

      manager.subscribeToCryptoPrices(['btc/usd'], chainlinkCallback);
      manager.subscribeToCryptoPrices(['btc/usd'], binanceCallback, {
        provider: 'binance',
      });
      const socket = openPolyboltSocket();

      const subscriptions = socket.send.mock.calls
        .map(([frame]) => JSON.parse(frame as string))
        .filter((frame) => frame.op === 'subscribe')
        .map((frame) => frame.subscriptions);
      expect(subscriptions).toEqual([
        [
          {
            channel: 'price.crypto',
            filter: { symbol: 'btcusd', provider: 'chainlink' },
          },
        ],
        [
          {
            channel: 'price.crypto',
            filter: { symbol: 'btcusd', provider: 'binance' },
          },
        ],
      ]);

      socket.simulateMessage(livePoint('chainlink', '100'));
      socket.simulateMessage(livePoint('binance', '101'));
      jest.advanceTimersByTime(250);

      expect(chainlinkCallback).toHaveBeenCalledTimes(1);
      expect(chainlinkCallback).toHaveBeenCalledWith({
        symbol: 'btc/usd',
        price: 100,
        timestamp: 1_000,
      });
      expect(binanceCallback).toHaveBeenCalledTimes(1);
      expect(binanceCallback).toHaveBeenCalledWith({
        symbol: 'btc/usd',
        price: 101,
        timestamp: 1_000,
      });
    });

    it('sends one Chainlink stream whether or not the market names Chainlink', () => {
      const manager = WebSocketManager.getInstance();
      manager.useCryptoFeed({
        mode: 'polybolt',
        credentials: { apiKey: 'key', secret: 'secret', passphrase: 'pass' },
      });

      manager.subscribeToCryptoPrices(['btc/usd'], jest.fn(), {
        provider: 'chainlink',
      });
      manager.subscribeToCryptoPrices(['btc/usd'], jest.fn());
      const socket = openPolyboltSocket();

      const subscribeFrames = socket.send.mock.calls
        .map(([frame]) => JSON.parse(frame as string))
        .filter((frame) => frame.op === 'subscribe');
      expect(subscribeFrames).toHaveLength(1);
      expect(subscribeFrames[0].subscriptions).toEqual([
        {
          channel: 'price.crypto',
          filter: { symbol: 'btcusd', provider: 'chainlink' },
        },
      ]);
    });

    it('serves gold and silver on price.equity next to BTC on price.crypto', () => {
      const manager = WebSocketManager.getInstance();
      const goldCallback = jest.fn();
      const silverCallback = jest.fn();
      const btcCallback = jest.fn();
      manager.useCryptoFeed({
        mode: 'polybolt',
        credentials: { apiKey: 'key', secret: 'secret', passphrase: 'pass' },
      });

      manager.subscribeToCryptoPrices(['xau/usd'], goldCallback, {
        provider: 'chainlink',
      });
      manager.subscribeToCryptoPrices(['xag/usd'], silverCallback);
      manager.subscribeToCryptoPrices(['btc/usd'], btcCallback);
      const socket = openPolyboltSocket();

      const subscriptions = socket.send.mock.calls
        .map(([frame]) => JSON.parse(frame as string))
        .filter((frame) => frame.op === 'subscribe')
        .flatMap((frame) => frame.subscriptions);
      expect(subscriptions).toEqual(
        expect.arrayContaining([
          {
            channel: 'price.equity',
            filter: { symbol: 'xauusd', provider: 'chainlink' },
          },
          {
            channel: 'price.equity',
            filter: { symbol: 'xagusd', provider: 'chainlink' },
          },
          {
            channel: 'price.crypto',
            filter: { symbol: 'btcusd', provider: 'chainlink' },
          },
        ]),
      );
      expect(subscriptions).toHaveLength(3);

      socket.simulateMessage({
        v: 1,
        channel: 'price.equity',
        seq: 1,
        ts: 1_000,
        payload: {
          symbol: 'xauusd',
          value: 4029.91,
          full_accuracy_value: '4029.91',
          timestamp: 1_000,
          market_status: 'open',
          source: 'chainlink',
        },
      });
      socket.simulateMessage(livePoint('chainlink', '100'));
      jest.advanceTimersByTime(250);

      expect(goldCallback).toHaveBeenCalledWith({
        symbol: 'xau/usd',
        price: 4029.91,
        timestamp: 1_000,
      });
      expect(silverCallback).not.toHaveBeenCalled();
      expect(btcCallback).toHaveBeenCalledTimes(1);
      expect(btcCallback).toHaveBeenCalledWith({
        symbol: 'btc/usd',
        price: 100,
        timestamp: 1_000,
      });
    });

    it('unsubscribes gold from price.equity when its last listener leaves', () => {
      const manager = WebSocketManager.getInstance();
      manager.useCryptoFeed({
        mode: 'polybolt',
        credentials: { apiKey: 'key', secret: 'secret', passphrase: 'pass' },
      });
      const unsubscribeGold = manager.subscribeToCryptoPrices(
        ['xau/usd'],
        jest.fn(),
      );
      manager.subscribeToCryptoPrices(['btc/usd'], jest.fn());
      const socket = openPolyboltSocket();

      unsubscribeGold();

      const unsubscribeFrames = socket.send.mock.calls
        .map(([frame]) => JSON.parse(frame as string))
        .filter((frame) => frame.op === 'unsubscribe');
      expect(unsubscribeFrames).toHaveLength(1);
      expect(unsubscribeFrames[0].subscriptions).toEqual([
        {
          channel: 'price.equity',
          filter: { symbol: 'xauusd', provider: 'chainlink' },
        },
      ]);
    });

    const polyboltCredentials = {
      apiKey: 'key',
      secret: 'secret',
      passphrase: 'pass',
    };
    const rtdsSockets = () =>
      mockWebSocketInstances.filter((socket) =>
        socket.url.includes('ws-live-data.polymarket.com'),
      );

    it('names Chainlink for 5m, 15m, 4h and 1h markets, keeps Binance pins, and delivers each price', () => {
      const manager = WebSocketManager.getInstance();
      manager.useCryptoFeed({
        mode: 'polybolt',
        credentials: polyboltCredentials,
      });
      // Options as the market hooks build them from Gamma: 5m and 15m are
      // Chainlink spot, 4h and the new 1h are Chainlink TWAP, and a 1h market
      // created before the Chainlink move still settles on Binance.
      const fiveMinute = jest.fn();
      const fifteenMinute = jest.fn();
      const fourHour = jest.fn();
      const oneHour = jest.fn();
      const binanceHour = jest.fn();
      manager.subscribeToCryptoPrices(['btc/usd'], fiveMinute, {
        provider: 'chainlink',
      });
      manager.subscribeToCryptoPrices(['eth/usd'], fifteenMinute);
      manager.subscribeToCryptoPrices(['btc/usd'], fourHour, {
        twapWindowSeconds: 60,
        provider: 'chainlink',
      });
      manager.subscribeToCryptoPrices(['sol/usd'], oneHour, {
        twapWindowSeconds: 60,
      });
      manager.subscribeToCryptoPrices(['xrp/usd'], binanceHour, {
        provider: 'binance',
      });
      const socket = openPolyboltSocket();

      const subscribeFrames = socket.send.mock.calls
        .map(([frame]) => JSON.parse(frame as string))
        .filter((frame) => frame.op === 'subscribe');
      expect(subscribeFrames.map((frame) => frame.subscriptions)).toEqual([
        [
          {
            channel: 'price.crypto',
            filter: { symbol: 'btcusd', provider: 'chainlink' },
          },
          {
            channel: 'price.crypto',
            filter: { symbol: 'ethusd', provider: 'chainlink' },
          },
          {
            channel: 'price.crypto.twap',
            filter: {
              symbol: 'btcusd',
              window_seconds: 60,
              provider: 'chainlink',
            },
          },
          {
            channel: 'price.crypto.twap',
            filter: {
              symbol: 'solusd',
              window_seconds: 60,
              provider: 'chainlink',
            },
          },
        ],
        [
          {
            channel: 'price.crypto',
            filter: { symbol: 'xrpusd', provider: 'binance' },
          },
        ],
      ]);

      const point = (
        channel: string,
        symbol: string,
        source: string,
        value: string,
      ) => ({
        v: 1,
        channel,
        seq: 1,
        ts: 1,
        payload: {
          symbol,
          full_accuracy_value: value,
          timestamp: 1_000,
          source,
          ...(channel === 'price.crypto.twap' && { window_seconds: 60 }),
        },
      });
      socket.simulateMessage(point('price.crypto', 'btcusd', 'chainlink', '1'));
      socket.simulateMessage(point('price.crypto', 'ethusd', 'chainlink', '2'));
      socket.simulateMessage(
        point('price.crypto.twap', 'btcusd', 'chainlink', '3'),
      );
      socket.simulateMessage(
        point('price.crypto.twap', 'solusd', 'chainlink', '4'),
      );
      socket.simulateMessage(point('price.crypto', 'xrpusd', 'binance', '5'));
      jest.advanceTimersByTime(250);

      expect(fiveMinute).toHaveBeenCalledWith(
        expect.objectContaining({ symbol: 'btc/usd', price: 1 }),
      );
      expect(fifteenMinute).toHaveBeenCalledWith(
        expect.objectContaining({ symbol: 'eth/usd', price: 2 }),
      );
      expect(fourHour).toHaveBeenCalledWith(
        expect.objectContaining({ symbol: 'btc/usd', price: 3 }),
      );
      expect(oneHour).toHaveBeenCalledWith(
        expect.objectContaining({ symbol: 'sol/usd', price: 4 }),
      );
      expect(binanceHour).toHaveBeenCalledWith(
        expect.objectContaining({ symbol: 'xrp/usd', price: 5 }),
      );
    });

    it('passes the Chainlink key through to the first PolyBolt auth frame', () => {
      const manager = WebSocketManager.getInstance();
      manager.useCryptoFeed({
        mode: 'polybolt',
        credentials: {
          ...polyboltCredentials,
          chainlinkApiKey: 'fake-chainlink-key-for-tests',
        },
      });
      manager.subscribeToCryptoPrices(['btc/usd'], jest.fn());
      const socket = mockWebSocketInstances.find(
        (candidate) => candidate.url === 'wss://ws-live-v2.polymarket.com/ws',
      );
      socket?.simulateOpen();

      expect(JSON.parse(socket?.send.mock.calls[0][0] as string)).toEqual(
        expect.objectContaining({
          op: 'auth',
          chainlink_api_key: 'fake-chainlink-key-for-tests',
        }),
      );
    });

    it('reconnects PolyBolt with a Chainlink key that arrives later, and ignores it on RTDS', () => {
      const manager = WebSocketManager.getInstance();
      manager.updateCryptoFeedCredentials({
        ...polyboltCredentials,
        chainlinkApiKey: 'fake-chainlink-key-for-tests',
      });
      manager.subscribeToCryptoPrices(['btc/usd'], jest.fn());
      expect(
        mockWebSocketInstances.some(
          (socket) => socket.url === 'wss://ws-live-v2.polymarket.com/ws',
        ),
      ).toBe(false);

      manager.useCryptoFeed({
        mode: 'polybolt',
        credentials: polyboltCredentials,
      });
      const first = openPolyboltSocket();
      manager.updateCryptoFeedCredentials({
        ...polyboltCredentials,
        chainlinkApiKey: 'fake-chainlink-key-for-tests',
      });

      expect(first.close).toHaveBeenCalled();
      const second = mockWebSocketInstances.filter(
        (socket) => socket.url === 'wss://ws-live-v2.polymarket.com/ws',
      )[1];
      second.simulateOpen();
      expect(JSON.parse(second.send.mock.calls[0][0] as string)).toEqual(
        expect.objectContaining({
          op: 'auth',
          chainlink_api_key: 'fake-chainlink-key-for-tests',
        }),
      );
    });

    it('closes PolyBolt and resubscribes over RTDS when switched back', () => {
      const manager = WebSocketManager.getInstance();
      manager.useCryptoFeed({
        mode: 'polybolt',
        credentials: polyboltCredentials,
      });
      manager.subscribeToCryptoPrices(['btc/usd'], jest.fn());
      const polybolt = openPolyboltSocket();
      expect(rtdsSockets()).toHaveLength(0);

      manager.useCryptoFeed({ mode: 'rtds' });

      expect(polybolt.close).toHaveBeenCalled();
      expect(rtdsSockets()).toHaveLength(1);

      manager.useCryptoFeed({ mode: 'rtds' });
      expect(rtdsSockets()).toHaveLength(1);
    });

    it('closes the PolyBolt socket when the last price unsubscribes', () => {
      const manager = WebSocketManager.getInstance();
      manager.useCryptoFeed({
        mode: 'polybolt',
        credentials: polyboltCredentials,
      });
      const unsubscribeBtc = manager.subscribeToCryptoPrices(
        ['btc/usd'],
        jest.fn(),
      );
      const unsubscribeEth = manager.subscribeToCryptoPrices(
        ['eth/usd'],
        jest.fn(),
      );
      const socket = openPolyboltSocket();
      socket.send.mockClear();

      unsubscribeBtc();
      expect(socket.close).not.toHaveBeenCalled();
      expect(JSON.parse(socket.send.mock.calls[0][0] as string)).toEqual(
        expect.objectContaining({
          op: 'unsubscribe',
          subscriptions: [
            {
              channel: 'price.crypto',
              filter: { symbol: 'btcusd', provider: 'chainlink' },
            },
          ],
        }),
      );

      unsubscribeEth();
      expect(socket.close).toHaveBeenCalled();
      expect(rtdsSockets()).toHaveLength(0);
    });

    it('does not send PolyBolt a symbol that is not a USD pair', () => {
      const manager = WebSocketManager.getInstance();
      manager.useCryptoFeed({
        mode: 'polybolt',
        credentials: polyboltCredentials,
      });

      manager.subscribeToCryptoPrices(['btcusdt', 'eth/usd'], jest.fn());
      const socket = openPolyboltSocket();

      const subscribeFrames = socket.send.mock.calls
        .map(([frame]) => JSON.parse(frame as string))
        .filter((frame) => frame.op === 'subscribe');
      expect(subscribeFrames).toHaveLength(1);
      expect(subscribeFrames[0].subscriptions).toEqual([
        {
          channel: 'price.crypto',
          filter: { symbol: 'ethusd', provider: 'chainlink' },
        },
      ]);
    });
  });
});
