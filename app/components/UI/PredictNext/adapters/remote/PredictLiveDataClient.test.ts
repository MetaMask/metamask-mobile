import type { AppStateStatus } from 'react-native';
import Logger from '../../../../../util/Logger';
import {
  endTrace,
  trace,
  TraceName,
  TraceOperation,
} from '../../../../../util/trace';
import { PREDICT_NEXT_FEATURE_NAME } from '../../constants';
import type { PredictEntityId, PredictVenueId } from '../../types';
import {
  PREDICT_LIVE_DATA_DEFAULT_GAME_MAX_PER_CONNECTION,
  PREDICT_LIVE_DATA_DISCONNECT_LINGER_MS,
  PREDICT_LIVE_DATA_EXPIRY_RECONNECT_JITTER_MS,
  PREDICT_LIVE_DATA_MAX_RECONNECT_ATTEMPTS,
  PREDICT_LIVE_DATA_RECONNECT_BASE_MS,
  PREDICT_LIVE_DATA_RECONNECT_MAX_MS,
  PREDICT_LIVE_DATA_TOKEN_EXPIRED_CLOSE_CODE,
  PREDICT_LIVE_DATA_UNAUTHORIZED_CLOSE_CODE,
  PredictLiveDataClient,
} from './PredictLiveDataClient';

jest.mock('../../../../../util/trace', () => {
  const actual = jest.requireActual('../../../../../util/trace');
  return {
    ...actual,
    trace: jest.fn(),
    endTrace: jest.fn(),
  };
});

const venueId = 'kalshi' as PredictVenueId;
const eventId = 'KXTEST-EVENT' as PredictEntityId;
const marketId = 'KXTEST-EVENT-A' as PredictEntityId;

const quoteFrame = {
  venueId,
  marketId,
  outcomes: [
    { id: `${marketId}:yes`, side: 'yes', bidPrice: '0.45', askPrice: '0.53' },
    { id: `${marketId}:no`, side: 'no', bidPrice: '0.47', askPrice: '0.55' },
  ],
  lastPrice: '0.50',
  volume: '100.00',
  updatedAt: '2026-09-08T13:00:00.000Z',
};

// Mirrors the fields the gateway actually sends, not just the ones mobile reads.
const welcomeFrame = {
  type: 'welcome',
  protocol: 1,
  heartbeatMs: 30000,
  topics: ['market', 'game'],
  venues: ['kalshi'],
  limits: {
    market: { maxPerConnection: 250, maxPerMessage: 100 },
    game: { maxPerConnection: 50, maxPerMessage: 100 },
  },
};

class MockWebSocket {
  static instances: MockWebSocket[] = [];
  readonly url: string;
  readyState = 0;
  onopen: (() => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event?: { code?: number }) => void) | null = null;
  onerror: (() => void) | null = null;
  /** Every frame the client sent, in order, including `auth`. */
  readonly sent: string[] = [];
  /**
   * Frames the gateway closes a socket for: anything sent before `welcome`
   * other than one leading `auth` frame.
   */
  readonly violations: string[] = [];
  welcomed = false;
  send = jest.fn((data: string) => {
    const { type } = JSON.parse(data) as { type?: unknown };
    if (!this.welcomed && (this.sent.length > 0 || type !== 'auth')) {
      this.violations.push(data);
    }
    this.sent.push(data);
  });
  close = jest.fn(() => {
    this.readyState = 3;
    this.onclose?.();
  });

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
  }

  /**
   * Opens the socket and lets the client send its `auth` frame. `send` then
   * holds only what follows; `sent` keeps every frame.
   */
  open(): void {
    this.readyState = 1;
    this.onopen?.();
    this.send.mockClear();
  }

  message(value: unknown): void {
    if ((value as { type?: unknown } | null)?.type === 'welcome') {
      this.welcomed = true;
    }
    this.onmessage?.({ data: JSON.stringify(value) } as MessageEvent);
  }
}

const createAppState = () => {
  let onChange: ((state: AppStateStatus) => void) | undefined;
  const remove = jest.fn();
  return {
    addEventListener: jest.fn(
      (_type: 'change', listener: (state: AppStateStatus) => void) => {
        onChange = listener;
        return { remove };
      },
    ),
    change: (state: AppStateStatus) => onChange?.(state),
    remove,
  };
};

const createClient = (
  onGameUpdate = jest.fn(),
  appState = createAppState(),
  getBearerToken: () => Promise<string | undefined> = async () => 'test-token',
  onQuoteUpdate = jest.fn(),
) =>
  new PredictLiveDataClient({
    baseUrl: 'http://localhost:3333',
    getBearerToken,
    WebSocket: MockWebSocket as unknown as typeof WebSocket,
    AppState: appState,
    onGameUpdate,
    onQuoteUpdate,
  });

// Connecting resolves a bearer token before opening the socket. Fake timers
// leave the microtask queue live, so a few awaits settle the token chain.
const flushConnect = async (): Promise<void> => {
  for (let tick = 0; tick < 5; tick += 1) {
    await Promise.resolve();
  }
};

const streamUrl = 'ws://localhost:3333/v1/stream/live-data';
const authFrame = (token: string): string =>
  JSON.stringify({ type: 'auth', token });

const openAndWelcome = (socket = MockWebSocket.instances[0]): MockWebSocket => {
  socket.open();
  socket.message(welcomeFrame);
  return socket;
};

describe('PredictLiveDataClient', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.mocked(trace).mockClear();
    jest.mocked(endTrace).mockClear();
    MockWebSocket.instances = [];
  });

  afterEach(() => {
    MockWebSocket.instances.forEach((socket) =>
      expect(socket.violations).toEqual([]),
    );
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('keeps the token out of the URL and sends it as the only frame before welcome', async () => {
    const client = createClient();

    client.subscribe('game', venueId, [eventId]);
    await flushConnect();
    const socket = MockWebSocket.instances[0];
    socket.open();

    expect(socket.url).toBe(streamUrl);
    expect(socket.url).not.toContain('test-token');
    expect(socket.sent).toEqual([authFrame('test-token')]);

    socket.message(welcomeFrame);

    expect(socket.sent).toEqual([
      authFrame('test-token'),
      JSON.stringify({
        type: 'subscribe',
        topic: 'game',
        venueId,
        events: [eventId],
      }),
    ]);
  });

  it('does not send auth on a socket it already replaced', async () => {
    const client = createClient();
    client.subscribe('game', venueId, [eventId]);
    await flushConnect();
    const socket = MockWebSocket.instances[0];

    client.disconnect();
    socket.readyState = 1;
    socket.onopen?.();

    expect(socket.sent).toEqual([]);
  });

  it('does not connect without a token, then connects once one is available', async () => {
    const log = jest.spyOn(Logger, 'log').mockImplementation(jest.fn());
    const getBearerToken = jest
      .fn<Promise<string | undefined>, []>()
      .mockResolvedValueOnce(undefined)
      .mockResolvedValue('late-token');
    const client = createClient(jest.fn(), createAppState(), getBearerToken);

    client.subscribe('game', venueId, [eventId]);
    await flushConnect();

    expect(MockWebSocket.instances).toHaveLength(0);
    expect(log).toHaveBeenCalledWith(
      'PredictLiveDataClient: no bearer token available for stream',
    );

    jest.advanceTimersByTime(PREDICT_LIVE_DATA_RECONNECT_BASE_MS);
    await flushConnect();

    expect(MockWebSocket.instances).toHaveLength(1);
    MockWebSocket.instances[0].open();
    expect(MockWebSocket.instances[0].sent).toEqual([authFrame('late-token')]);
  });

  it('treats a rejecting token provider as a missing token', async () => {
    const log = jest.spyOn(Logger, 'log').mockImplementation(jest.fn());
    const client = createClient(jest.fn(), createAppState(), async () => {
      throw new Error('wallet is locked');
    });

    client.subscribe('game', venueId, [eventId]);
    await flushConnect();

    expect(MockWebSocket.instances).toHaveLength(0);
    expect(log).toHaveBeenCalledWith(
      'PredictLiveDataClient: no bearer token available for stream',
    );
  });

  it('fetches a fresh token for every connection attempt', async () => {
    const getBearerToken = jest
      .fn<Promise<string | undefined>, []>()
      .mockResolvedValueOnce('first-token')
      .mockResolvedValue('second-token');
    const client = createClient(jest.fn(), createAppState(), getBearerToken);
    client.subscribe('game', venueId, [eventId]);
    await flushConnect();
    openAndWelcome();

    MockWebSocket.instances[0].onclose?.();
    jest.advanceTimersByTime(PREDICT_LIVE_DATA_RECONNECT_BASE_MS);
    await flushConnect();

    expect(getBearerToken).toHaveBeenCalledTimes(2);
    MockWebSocket.instances[1].open();
    expect(MockWebSocket.instances[1].sent).toEqual([
      authFrame('second-token'),
    ]);
  });

  it('does not open a socket when disconnect happens while the token resolves', async () => {
    const client = createClient();

    client.subscribe('game', venueId, [eventId]);
    client.disconnect();
    await flushConnect();

    expect(MockWebSocket.instances).toHaveLength(0);
  });

  it('does not open a socket when the app backgrounds while the token resolves', async () => {
    const appState = createAppState();
    const client = createClient(jest.fn(), appState);

    client.subscribe('game', venueId, [eventId]);
    appState.change('background');
    await flushConnect();

    expect(MockWebSocket.instances).toHaveLength(0);
  });

  it('connects on foreground after backgrounding during an in-flight token fetch', async () => {
    let resolveFirstToken: (value: string | undefined) => void = () =>
      undefined;
    const getBearerToken = jest
      .fn<Promise<string | undefined>, []>()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirstToken = resolve;
          }),
      )
      .mockResolvedValue('fresh-token');
    const appState = createAppState();
    const client = createClient(jest.fn(), appState, getBearerToken);

    client.subscribe('game', venueId, [eventId]);
    appState.change('background');
    appState.change('active');
    await flushConnect();
    resolveFirstToken('stale-token');
    await flushConnect();

    expect(MockWebSocket.instances).toHaveLength(1);
    MockWebSocket.instances[0].open();
    expect(MockWebSocket.instances[0].sent).toEqual([authFrame('fresh-token')]);
  });

  it('opens a socket when subscribe follows disconnect during an in-flight token fetch', async () => {
    const client = createClient();

    client.subscribe('game', venueId, [eventId]);
    client.disconnect();
    client.subscribe('game', venueId, [eventId]);
    await flushConnect();

    expect(MockWebSocket.instances).toHaveLength(1);
  });

  it('logs an unauthorized close and reconnects with a fresh token', async () => {
    const log = jest.spyOn(Logger, 'log').mockImplementation(jest.fn());
    const client = createClient();
    client.subscribe('game', venueId, [eventId]);
    await flushConnect();
    openAndWelcome();

    MockWebSocket.instances[0].onclose?.({
      code: PREDICT_LIVE_DATA_UNAUTHORIZED_CLOSE_CODE,
    });

    expect(log).toHaveBeenCalledWith(
      'PredictLiveDataClient: connection refused as unauthorized (4401); retrying with backoff',
    );

    jest.advanceTimersByTime(PREDICT_LIVE_DATA_RECONNECT_BASE_MS);
    await flushConnect();

    expect(MockWebSocket.instances).toHaveLength(2);
  });

  it('logs unauthorized closes once until a socket is welcomed again', async () => {
    const log = jest.spyOn(Logger, 'log').mockImplementation(jest.fn());
    const unauthorized = (socket: MockWebSocket): void =>
      socket.onclose?.({ code: PREDICT_LIVE_DATA_UNAUTHORIZED_CLOSE_CODE });
    const unauthorizedLogs = (): number =>
      log.mock.calls.filter(([line]) =>
        String(line).includes('refused as unauthorized'),
      ).length;
    const client = createClient();
    client.subscribe('game', venueId, [eventId]);
    await flushConnect();

    MockWebSocket.instances[0].open();
    unauthorized(MockWebSocket.instances[0]);
    jest.advanceTimersByTime(PREDICT_LIVE_DATA_RECONNECT_BASE_MS);
    await flushConnect();
    MockWebSocket.instances[1].open();
    unauthorized(MockWebSocket.instances[1]);

    expect(unauthorizedLogs()).toBe(1);

    jest.advanceTimersByTime(PREDICT_LIVE_DATA_RECONNECT_BASE_MS * 2);
    await flushConnect();
    openAndWelcome(MockWebSocket.instances[2]);
    unauthorized(MockWebSocket.instances[2]);

    expect(unauthorizedLogs()).toBe(2);
  });

  it('sends nothing but auth between open and welcome, then subscribes everything held', async () => {
    const client = createClient();
    client.subscribe('game', venueId, [eventId]);
    await flushConnect();
    const socket = MockWebSocket.instances[0];
    socket.open();

    client.subscribe('game', venueId, ['KX-LATE' as PredictEntityId]);

    expect(socket.sent).toEqual([authFrame('test-token')]);

    socket.message(welcomeFrame);

    expect(JSON.parse(socket.sent[1]).events).toEqual([eventId, 'KX-LATE']);
  });

  it('ignores a late welcome from a socket it already replaced', async () => {
    const client = createClient();
    client.subscribe('game', venueId, [eventId]);
    await flushConnect();
    const replaced = MockWebSocket.instances[0];
    replaced.open();
    replaced.onclose?.({ code: 1006 });
    jest.advanceTimersByTime(PREDICT_LIVE_DATA_RECONNECT_BASE_MS);
    await flushConnect();
    const current = MockWebSocket.instances[1];
    current.open();

    replaced.message(welcomeFrame);

    expect(current.sent).toEqual([authFrame('test-token')]);

    current.message(welcomeFrame);

    expect(current.sent).toHaveLength(2);
  });

  describe('token expiry close', () => {
    const expire = (socket: MockWebSocket): void =>
      socket.onclose?.({ code: PREDICT_LIVE_DATA_TOKEN_EXPIRED_CLOSE_CODE });

    it('reconnects within the jitter window with a fresh token and resubscribes', async () => {
      jest.spyOn(Math, 'random').mockReturnValue(0.5);
      const getBearerToken = jest
        .fn<Promise<string | undefined>, []>()
        .mockResolvedValueOnce('expiring-token')
        .mockResolvedValue('refreshed-token');
      const client = createClient(jest.fn(), createAppState(), getBearerToken);
      client.subscribe('game', venueId, [eventId]);
      await flushConnect();
      openAndWelcome();

      expire(MockWebSocket.instances[0]);
      jest.advanceTimersByTime(
        PREDICT_LIVE_DATA_EXPIRY_RECONNECT_JITTER_MS / 2 - 1,
      );
      await flushConnect();
      expect(MockWebSocket.instances).toHaveLength(1);

      jest.advanceTimersByTime(1);
      await flushConnect();
      const next = MockWebSocket.instances[1];
      next.open();
      next.message(welcomeFrame);

      expect(getBearerToken).toHaveBeenCalledTimes(2);
      expect(next.sent).toEqual([
        authFrame('refreshed-token'),
        JSON.stringify({
          type: 'subscribe',
          topic: 'game',
          venueId,
          events: [eventId],
        }),
      ]);
    });

    it.each([
      [0, 0],
      [0.999, Math.floor(0.999 * PREDICT_LIVE_DATA_EXPIRY_RECONNECT_JITTER_MS)],
    ])('with Math.random() = %s waits %s ms', async (random, delayMs) => {
      jest.spyOn(Math, 'random').mockReturnValue(random);
      const client = createClient();
      client.subscribe('game', venueId, [eventId]);
      await flushConnect();
      openAndWelcome();

      expire(MockWebSocket.instances[0]);
      if (delayMs > 0) {
        jest.advanceTimersByTime(delayMs - 1);
        await flushConnect();
        expect(MockWebSocket.instances).toHaveLength(1);
      }
      jest.advanceTimersByTime(delayMs > 0 ? 1 : 0);
      await flushConnect();

      expect(MockWebSocket.instances).toHaveLength(2);
    });

    it('falls back to the base backoff when the reconnect after expiry drops', async () => {
      jest.spyOn(Math, 'random').mockReturnValue(0);
      const client = createClient();
      client.subscribe('game', venueId, [eventId]);
      await flushConnect();
      openAndWelcome();

      expire(MockWebSocket.instances[0]);
      jest.advanceTimersByTime(0);
      await flushConnect();
      MockWebSocket.instances[1].onclose?.({ code: 1006 });
      jest.advanceTimersByTime(PREDICT_LIVE_DATA_RECONNECT_BASE_MS - 1);
      await flushConnect();
      expect(MockWebSocket.instances).toHaveLength(2);

      jest.advanceTimersByTime(1);
      await flushConnect();

      expect(MockWebSocket.instances).toHaveLength(3);
    });

    it('backs off on a 4440 that arrives before welcome', async () => {
      jest.spyOn(Math, 'random').mockReturnValue(0);
      const client = createClient();
      client.subscribe('game', venueId, [eventId]);
      await flushConnect();
      MockWebSocket.instances[0].open();

      expire(MockWebSocket.instances[0]);
      jest.advanceTimersByTime(PREDICT_LIVE_DATA_RECONNECT_BASE_MS - 1);
      await flushConnect();
      expect(MockWebSocket.instances).toHaveLength(1);

      jest.advanceTimersByTime(1);
      await flushConnect();

      expect(MockWebSocket.instances).toHaveLength(2);
    });

    it('does not reconnect when the app backgrounds during the jitter window', async () => {
      jest.spyOn(Math, 'random').mockReturnValue(0.5);
      const appState = createAppState();
      const client = createClient(jest.fn(), appState);
      client.subscribe('game', venueId, [eventId]);
      await flushConnect();
      openAndWelcome();

      expire(MockWebSocket.instances[0]);
      appState.change('background');
      jest.advanceTimersByTime(PREDICT_LIVE_DATA_EXPIRY_RECONNECT_JITTER_MS);
      await flushConnect();

      expect(MockWebSocket.instances).toHaveLength(1);
    });

    it('does not fetch a token when the last watcher leaves during the jitter window', async () => {
      jest.spyOn(Math, 'random').mockReturnValue(0.5);
      const getBearerToken = jest
        .fn<Promise<string | undefined>, []>()
        .mockResolvedValue('test-token');
      const client = createClient(jest.fn(), createAppState(), getBearerToken);
      client.subscribe('game', venueId, [eventId]);
      await flushConnect();
      openAndWelcome();

      expire(MockWebSocket.instances[0]);
      client.unsubscribe('game', venueId, [eventId]);
      jest.advanceTimersByTime(PREDICT_LIVE_DATA_EXPIRY_RECONNECT_JITTER_MS);
      await flushConnect();

      expect(getBearerToken).toHaveBeenCalledTimes(1);
      expect(MockWebSocket.instances).toHaveLength(1);
    });

    it('does not reconnect after expiry when nothing is watched', async () => {
      const client = createClient();
      client.subscribe('game', venueId, [eventId]);
      await flushConnect();
      openAndWelcome();
      client.unsubscribe('game', venueId, [eventId]);

      expire(MockWebSocket.instances[0]);
      jest.advanceTimersByTime(PREDICT_LIVE_DATA_EXPIRY_RECONNECT_JITTER_MS);
      await flushConnect();

      expect(MockWebSocket.instances).toHaveLength(1);
    });
  });

  it('subscribes to game updates after the welcome frame', async () => {
    const client = createClient();

    client.subscribe('game', venueId, [eventId]);
    await flushConnect();
    const socket = openAndWelcome();

    expect(socket.send).toHaveBeenCalledWith(
      JSON.stringify({
        type: 'subscribe',
        topic: 'game',
        venueId,
        events: [eventId],
      }),
    );
  });

  it('forwards game and game_snapshot frames and disconnects after the linger', async () => {
    const onGameUpdate = jest.fn();
    const client = new PredictLiveDataClient({
      baseUrl: 'https://predict.example',
      getBearerToken: async () => 'test-token',
      WebSocket: MockWebSocket as unknown as typeof WebSocket,
      onGameUpdate,
      onQuoteUpdate: jest.fn(),
    });
    client.subscribe('game', venueId, [eventId]);
    await flushConnect();
    const socket = openAndWelcome();
    const game = {
      venueId,
      eventId,
      type: 'football_game',
      status: 'in_progress',
      score: { home: '7', away: '0' },
      observedAt: '2026-09-08T13:00:00.000Z',
    };

    socket.message({ type: 'game', game });
    socket.message({ type: 'game_snapshot', game });
    client.unsubscribe('game', venueId, [eventId]);

    expect(onGameUpdate).toHaveBeenNthCalledWith(1, game);
    expect(onGameUpdate).toHaveBeenNthCalledWith(2, game);
    expect(socket.send).toHaveBeenLastCalledWith(
      JSON.stringify({
        type: 'unsubscribe',
        topic: 'game',
        venueId,
        events: [eventId],
      }),
    );
    expect(socket.close).not.toHaveBeenCalled();

    jest.advanceTimersByTime(PREDICT_LIVE_DATA_DISCONNECT_LINGER_MS);

    expect(socket.close).toHaveBeenCalledTimes(1);
  });

  it('does not forward game frames after the last watcher releases the Event', async () => {
    const onGameUpdate = jest.fn();
    const client = createClient(onGameUpdate);
    client.subscribe('game', venueId, [eventId]);
    await flushConnect();
    const socket = openAndWelcome();
    const game = {
      venueId,
      eventId,
      type: 'football_game',
      status: 'in_progress',
      score: { home: '7', away: '0' },
      observedAt: '2026-09-08T13:00:00.000Z',
    };

    client.unsubscribe('game', venueId, [eventId]);
    onGameUpdate.mockClear();
    socket.message({ type: 'game', game });
    socket.message({ type: 'game_snapshot', game });

    expect(onGameUpdate).not.toHaveBeenCalled();
  });

  it('keeps an Event subscribed while another watcher still holds it', async () => {
    const client = createClient();
    client.subscribe('game', venueId, [eventId]);
    await flushConnect();
    const socket = openAndWelcome();
    socket.send.mockClear();

    client.subscribe('game', venueId, [eventId]);
    const released = client.unsubscribe('game', venueId, [eventId]);

    expect(released).toEqual([]);
    expect(socket.send).not.toHaveBeenCalled();
    expect(socket.close).not.toHaveBeenCalled();

    expect(client.unsubscribe('game', venueId, [eventId])).toEqual([eventId]);
    expect(socket.send).toHaveBeenCalledWith(
      JSON.stringify({
        type: 'unsubscribe',
        topic: 'game',
        venueId,
        events: [eventId],
      }),
    );
    expect(socket.close).not.toHaveBeenCalled();

    jest.advanceTimersByTime(PREDICT_LIVE_DATA_DISCONNECT_LINGER_MS);

    expect(socket.close).toHaveBeenCalledTimes(1);
  });

  it('keeps the socket open when a new subscribe arrives during the linger', async () => {
    const client = createClient();
    client.subscribe('game', venueId, [eventId]);
    await flushConnect();
    const socket = openAndWelcome();
    client.unsubscribe('game', venueId, [eventId]);
    socket.send.mockClear();

    client.subscribe('game', venueId, [eventId]);
    jest.advanceTimersByTime(PREDICT_LIVE_DATA_DISCONNECT_LINGER_MS);
    await flushConnect();

    expect(socket.close).not.toHaveBeenCalled();
    expect(socket.send).toHaveBeenCalledWith(
      JSON.stringify({
        type: 'subscribe',
        topic: 'game',
        venueId,
        events: [eventId],
      }),
    );
    expect(MockWebSocket.instances).toHaveLength(1);
  });

  it('reconnects with backoff and resubscribes after the socket closes while Events are still watched', async () => {
    const client = createClient();
    client.subscribe('game', venueId, [eventId]);
    await flushConnect();
    const socket = openAndWelcome();

    socket.onclose?.();

    expect(MockWebSocket.instances).toHaveLength(1);

    jest.advanceTimersByTime(PREDICT_LIVE_DATA_RECONNECT_BASE_MS - 1);
    await flushConnect();

    expect(MockWebSocket.instances).toHaveLength(1);

    jest.advanceTimersByTime(1);
    await flushConnect();
    const nextSocket = openAndWelcome(MockWebSocket.instances[1]);

    expect(MockWebSocket.instances).toHaveLength(2);
    expect(nextSocket.send).toHaveBeenCalledWith(
      JSON.stringify({
        type: 'subscribe',
        topic: 'game',
        venueId,
        events: [eventId],
      }),
    );
  });

  it('doubles the reconnect delay after a second close', async () => {
    const client = createClient();
    client.subscribe('game', venueId, [eventId]);
    await flushConnect();
    openAndWelcome();

    MockWebSocket.instances[0].onclose?.();
    jest.advanceTimersByTime(PREDICT_LIVE_DATA_RECONNECT_BASE_MS);
    await flushConnect();
    MockWebSocket.instances[1].onclose?.();

    expect(MockWebSocket.instances).toHaveLength(2);

    jest.advanceTimersByTime(PREDICT_LIVE_DATA_RECONNECT_BASE_MS * 2 - 1);
    await flushConnect();

    expect(MockWebSocket.instances).toHaveLength(2);

    jest.advanceTimersByTime(1);
    await flushConnect();

    expect(MockWebSocket.instances).toHaveLength(3);
  });

  it('resets reconnect backoff after a welcome frame', async () => {
    const client = createClient();
    client.subscribe('game', venueId, [eventId]);
    await flushConnect();
    openAndWelcome();
    MockWebSocket.instances[0].onclose?.();
    jest.advanceTimersByTime(PREDICT_LIVE_DATA_RECONNECT_BASE_MS);
    await flushConnect();
    openAndWelcome(MockWebSocket.instances[1]);
    MockWebSocket.instances[1].onclose?.();

    jest.advanceTimersByTime(PREDICT_LIVE_DATA_RECONNECT_BASE_MS - 1);
    await flushConnect();

    expect(MockWebSocket.instances).toHaveLength(2);

    jest.advanceTimersByTime(1);
    await flushConnect();

    expect(MockWebSocket.instances).toHaveLength(3);
  });

  it('keeps reconnecting at the max delay after the attempt cap', async () => {
    const log = jest.spyOn(Logger, 'log').mockImplementation(jest.fn());
    const client = createClient();
    client.subscribe('game', venueId, [eventId]);
    await flushConnect();

    for (
      let attempt = 0;
      attempt < PREDICT_LIVE_DATA_MAX_RECONNECT_ATTEMPTS;
      attempt++
    ) {
      MockWebSocket.instances[attempt].onclose?.();
      jest.advanceTimersByTime(
        Math.min(
          PREDICT_LIVE_DATA_RECONNECT_MAX_MS,
          PREDICT_LIVE_DATA_RECONNECT_BASE_MS * 2 ** attempt,
        ),
      );
      await flushConnect();
    }

    const socketsAfterCap = MockWebSocket.instances.length;
    MockWebSocket.instances[socketsAfterCap - 1].onclose?.();
    jest.advanceTimersByTime(PREDICT_LIVE_DATA_RECONNECT_MAX_MS - 1);
    await flushConnect();

    expect(MockWebSocket.instances).toHaveLength(socketsAfterCap);

    jest.advanceTimersByTime(1);
    await flushConnect();
    MockWebSocket.instances[socketsAfterCap].onclose?.();
    jest.advanceTimersByTime(PREDICT_LIVE_DATA_RECONNECT_MAX_MS);
    await flushConnect();

    expect(MockWebSocket.instances).toHaveLength(socketsAfterCap + 2);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(
      'PredictLiveDataClient: capping reconnect delay after max attempts',
    );
  });

  it('opens a new socket immediately when subscribe is called after the reconnect cap', async () => {
    const client = createClient();
    client.subscribe('game', venueId, [eventId]);
    await flushConnect();

    for (
      let attempt = 0;
      attempt < PREDICT_LIVE_DATA_MAX_RECONNECT_ATTEMPTS;
      attempt++
    ) {
      MockWebSocket.instances[attempt].onclose?.();
      jest.advanceTimersByTime(
        Math.min(
          PREDICT_LIVE_DATA_RECONNECT_MAX_MS,
          PREDICT_LIVE_DATA_RECONNECT_BASE_MS * 2 ** attempt,
        ),
      );
      await flushConnect();
    }

    MockWebSocket.instances[MockWebSocket.instances.length - 1].onclose?.();
    client.subscribe('game', venueId, [eventId]);
    await flushConnect();
    const nextSocket = openAndWelcome(
      MockWebSocket.instances[MockWebSocket.instances.length - 1],
    );

    expect(MockWebSocket.instances).toHaveLength(
      PREDICT_LIVE_DATA_MAX_RECONNECT_ATTEMPTS + 2,
    );
    expect(nextSocket.send).toHaveBeenCalledWith(
      JSON.stringify({
        type: 'subscribe',
        topic: 'game',
        venueId,
        events: [eventId],
      }),
    );
  });

  it('cancels a pending reconnect when disconnect is called', async () => {
    const client = createClient();
    client.subscribe('game', venueId, [eventId]);
    await flushConnect();
    openAndWelcome();
    MockWebSocket.instances[0].onclose?.();

    client.disconnect();
    jest.advanceTimersByTime(PREDICT_LIVE_DATA_RECONNECT_BASE_MS);
    await flushConnect();

    expect(MockWebSocket.instances).toHaveLength(1);
  });

  it('opens a new socket when subscribe is called for already-watched Events after the socket is closed', async () => {
    const client = createClient();
    client.subscribe('game', venueId, [eventId]);
    await flushConnect();
    const socket = openAndWelcome();
    socket.readyState = 3;

    client.subscribe('game', venueId, [eventId]);
    await flushConnect();
    const nextSocket = openAndWelcome(MockWebSocket.instances[1]);

    expect(MockWebSocket.instances).toHaveLength(2);
    expect(nextSocket.send).toHaveBeenCalledWith(
      JSON.stringify({
        type: 'subscribe',
        topic: 'game',
        venueId,
        events: [eventId],
      }),
    );
  });

  it('preserves a path prefix on the API base URL', async () => {
    const client = new PredictLiveDataClient({
      baseUrl: 'https://predict.example/predict',
      getBearerToken: async () => 'test-token',
      WebSocket: MockWebSocket as unknown as typeof WebSocket,
      onGameUpdate: jest.fn(),
      onQuoteUpdate: jest.fn(),
    });

    client.subscribe('game', venueId, [eventId]);
    await flushConnect();

    expect(MockWebSocket.instances[0].url).toBe(
      'wss://predict.example/predict/v1/stream/live-data',
    );
  });

  it('does not open a socket when the API URL is not configured', async () => {
    const client = new PredictLiveDataClient({
      getBearerToken: async () => 'test-token',
      WebSocket: MockWebSocket as unknown as typeof WebSocket,
      onGameUpdate: jest.fn(),
      onQuoteUpdate: jest.fn(),
    });

    client.subscribe('game', venueId, [eventId]);
    await flushConnect();

    expect(MockWebSocket.instances).toHaveLength(0);
  });

  it('does not open a socket when the API URL is malformed', async () => {
    const client = new PredictLiveDataClient({
      baseUrl: 'not a URL',
      getBearerToken: async () => 'test-token',
      WebSocket: MockWebSocket as unknown as typeof WebSocket,
      onGameUpdate: jest.fn(),
      onQuoteUpdate: jest.fn(),
    });

    client.subscribe('game', venueId, [eventId]);
    await flushConnect();

    expect(MockWebSocket.instances).toHaveLength(0);
  });

  it('does not open a new socket after disconnect', async () => {
    const client = createClient();
    client.subscribe('game', venueId, [eventId]);
    await flushConnect();

    client.disconnect();
    jest.advanceTimersByTime(PREDICT_LIVE_DATA_RECONNECT_MAX_MS);
    await flushConnect();

    expect(MockWebSocket.instances).toHaveLength(1);
  });

  it('ignores malformed frames', async () => {
    const onGameUpdate = jest.fn();
    const client = createClient(onGameUpdate);
    client.subscribe('game', venueId, [eventId]);
    await flushConnect();
    const socket = openAndWelcome();

    socket.message({ type: 'game', game: { eventId } });

    expect(onGameUpdate).not.toHaveBeenCalled();
  });

  it('returns no released ids when unsubscribing an Event that was never watched', async () => {
    const client = createClient();
    client.subscribe('game', venueId, [eventId]);
    await flushConnect();
    const socket = openAndWelcome();
    socket.send.mockClear();

    const released = client.unsubscribe('game', venueId, [
      'KXOTHER' as PredictEntityId,
    ]);

    expect(released).toEqual([]);
    expect(socket.send).not.toHaveBeenCalled();
    expect(socket.close).not.toHaveBeenCalled();
  });

  it('logs server error frames without forwarding a Game update', async () => {
    const onGameUpdate = jest.fn();
    const log = jest.spyOn(Logger, 'log').mockImplementation(jest.fn());
    const client = createClient(onGameUpdate);
    client.subscribe('game', venueId, [eventId]);
    await flushConnect();
    const socket = openAndWelcome();

    socket.message({
      type: 'error',
      code: 'SUBSCRIPTION_LIMIT',
      message: 'too many events',
    });

    expect(onGameUpdate).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith(
      'PredictLiveDataClient: server error',
      'SUBSCRIPTION_LIMIT',
      'too many events',
    );
  });

  it('stops connecting after a protocol version mismatch', async () => {
    const log = jest.spyOn(Logger, 'log').mockImplementation(jest.fn());
    const client = createClient();
    client.subscribe('game', venueId, [eventId]);
    await flushConnect();
    const socket = MockWebSocket.instances[0];
    socket.open();

    socket.message({ type: 'welcome', protocol: 2 });
    client.subscribe('game', venueId, [eventId]);
    jest.advanceTimersByTime(PREDICT_LIVE_DATA_RECONNECT_BASE_MS);
    await flushConnect();

    expect(socket.close).toHaveBeenCalledTimes(1);
    expect(MockWebSocket.instances).toHaveLength(1);
    expect(log).toHaveBeenCalledWith(
      'PredictLiveDataClient: unsupported live-data protocol',
      2,
    );
  });

  it('logs once when the stream URL is not configured', async () => {
    const log = jest.spyOn(Logger, 'log').mockImplementation(jest.fn());
    const client = new PredictLiveDataClient({
      getBearerToken: async () => 'test-token',
      WebSocket: MockWebSocket as unknown as typeof WebSocket,
      onGameUpdate: jest.fn(),
      onQuoteUpdate: jest.fn(),
    });

    client.subscribe('game', venueId, [eventId]);
    client.subscribe('game', venueId, [eventId]);
    await flushConnect();

    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(
      'PredictLiveDataClient: stream URL is missing or invalid',
    );
  });

  it('caps game subscribes at the welcome maxPerConnection and fills freed slots', async () => {
    const log = jest.spyOn(Logger, 'log').mockImplementation(jest.fn());
    const eventIds = Array.from(
      { length: PREDICT_LIVE_DATA_DEFAULT_GAME_MAX_PER_CONNECTION + 1 },
      (_, index) => `KX-${index}` as PredictEntityId,
    );
    const client = createClient();
    client.subscribe('game', venueId, eventIds);
    await flushConnect();
    const socket = openAndWelcome();

    expect(JSON.parse(socket.send.mock.calls[0][0]).events).toHaveLength(
      PREDICT_LIVE_DATA_DEFAULT_GAME_MAX_PER_CONNECTION,
    );
    expect(log).toHaveBeenCalledWith(
      'PredictLiveDataClient: truncating game subscribe to connection limit',
      eventIds.length,
      PREDICT_LIVE_DATA_DEFAULT_GAME_MAX_PER_CONNECTION,
      PREDICT_LIVE_DATA_DEFAULT_GAME_MAX_PER_CONNECTION,
    );

    socket.send.mockClear();
    client.unsubscribe('game', venueId, [eventIds[0]]);

    expect(socket.send).toHaveBeenNthCalledWith(
      1,
      JSON.stringify({
        type: 'unsubscribe',
        topic: 'game',
        venueId,
        events: [eventIds[0]],
      }),
    );
    expect(socket.send).toHaveBeenNthCalledWith(
      2,
      JSON.stringify({
        type: 'subscribe',
        topic: 'game',
        venueId,
        events: [eventIds[PREDICT_LIVE_DATA_DEFAULT_GAME_MAX_PER_CONNECTION]],
      }),
    );
  });

  it('chunks subscribe messages using the welcome maxPerMessage', async () => {
    const client = createClient();
    client.subscribe('game', venueId, [
      'KX-1' as PredictEntityId,
      'KX-2' as PredictEntityId,
      'KX-3' as PredictEntityId,
    ]);
    await flushConnect();
    const socket = MockWebSocket.instances[0];
    socket.open();

    socket.message({
      ...welcomeFrame,
      limits: {
        ...welcomeFrame.limits,
        game: { maxPerConnection: 50, maxPerMessage: 2 },
      },
    });

    expect(socket.send).toHaveBeenNthCalledWith(
      1,
      JSON.stringify({
        type: 'subscribe',
        topic: 'game',
        venueId,
        events: ['KX-1', 'KX-2'],
      }),
    );
    expect(socket.send).toHaveBeenNthCalledWith(
      2,
      JSON.stringify({
        type: 'subscribe',
        topic: 'game',
        venueId,
        events: ['KX-3'],
      }),
    );
  });

  it('closes the socket on background and does not reconnect until foreground', async () => {
    const appState = createAppState();
    const client = createClient(jest.fn(), appState);
    client.subscribe('game', venueId, [eventId]);
    await flushConnect();
    const socket = openAndWelcome();

    appState.change('background');
    jest.advanceTimersByTime(PREDICT_LIVE_DATA_RECONNECT_MAX_MS);
    await flushConnect();

    expect(socket.close).toHaveBeenCalledTimes(1);
    expect(MockWebSocket.instances).toHaveLength(1);

    appState.change('active');
    await flushConnect();
    const nextSocket = openAndWelcome(MockWebSocket.instances[1]);

    expect(MockWebSocket.instances).toHaveLength(2);
    expect(nextSocket.send).toHaveBeenCalledWith(
      JSON.stringify({
        type: 'subscribe',
        topic: 'game',
        venueId,
        events: [eventId],
      }),
    );
  });

  it('does not reconnect on foreground when no Events are watched', async () => {
    const appState = createAppState();
    const client = createClient(jest.fn(), appState);
    client.subscribe('game', venueId, [eventId]);
    await flushConnect();
    openAndWelcome();
    client.unsubscribe('game', venueId, [eventId]);

    appState.change('background');
    appState.change('active');
    await flushConnect();

    expect(MockWebSocket.instances).toHaveLength(1);
  });

  it('does not close the socket on inactive', async () => {
    const appState = createAppState();
    const client = createClient(jest.fn(), appState);
    client.subscribe('game', venueId, [eventId]);
    await flushConnect();
    const socket = openAndWelcome();

    appState.change('inactive');

    expect(socket.close).not.toHaveBeenCalled();
    expect(MockWebSocket.instances).toHaveLength(1);
  });

  it('does not open a socket on subscribe while backgrounded', async () => {
    const appState = createAppState();
    const client = createClient(jest.fn(), appState);
    client.subscribe('game', venueId, [eventId]);
    await flushConnect();
    openAndWelcome();
    appState.change('background');

    client.subscribe('game', venueId, ['KX-NEXT' as PredictEntityId]);
    await flushConnect();

    expect(MockWebSocket.instances).toHaveLength(1);

    appState.change('active');
    await flushConnect();
    const nextSocket = openAndWelcome(MockWebSocket.instances[1]);

    expect(JSON.parse(nextSocket.send.mock.calls[0][0]).events).toEqual([
      eventId,
      'KX-NEXT',
    ]);
  });

  describe('market topic', () => {
    it('subscribes with market ids under the markets key', async () => {
      const client = createClient();
      client.subscribe('market', venueId, [marketId]);
      await flushConnect();
      const socket = openAndWelcome();

      expect(socket.send).toHaveBeenCalledTimes(1);
      expect(socket.send).toHaveBeenCalledWith(
        JSON.stringify({
          type: 'subscribe',
          topic: 'market',
          venueId,
          markets: [marketId],
        }),
      );
    });

    it('forwards quote and quote_snapshot frames only for watched markets', async () => {
      const onGameUpdate = jest.fn();
      const onQuoteUpdate = jest.fn();
      const client = createClient(
        onGameUpdate,
        createAppState(),
        async () => 'test-token',
        onQuoteUpdate,
      );
      client.subscribe('market', venueId, [marketId]);
      await flushConnect();
      const socket = openAndWelcome();

      socket.message({ type: 'quote_snapshot', quote: quoteFrame });
      socket.message({ type: 'quote', quote: quoteFrame });
      socket.message({
        type: 'quote',
        quote: { ...quoteFrame, marketId: 'KX-OTHER' },
      });

      expect(onQuoteUpdate).toHaveBeenCalledTimes(2);
      expect(onQuoteUpdate).toHaveBeenNthCalledWith(1, quoteFrame);
      expect(onGameUpdate).not.toHaveBeenCalled();
    });

    it('ignores a quote whose prices fail the decimal refinement', async () => {
      const onQuoteUpdate = jest.fn();
      const client = createClient(
        jest.fn(),
        createAppState(),
        async () => 'test-token',
        onQuoteUpdate,
      );
      client.subscribe('market', venueId, [marketId]);
      await flushConnect();
      const socket = openAndWelcome();

      socket.message({
        type: 'quote',
        quote: {
          ...quoteFrame,
          outcomes: [
            { ...quoteFrame.outcomes[0], askPrice: '1.4' },
            quoteFrame.outcomes[1],
          ],
        },
      });

      expect(onQuoteUpdate).not.toHaveBeenCalled();
    });

    it('holds game and market watches on one socket and lingers only when both are empty', async () => {
      const client = createClient();
      client.subscribe('game', venueId, [eventId]);
      client.subscribe('market', venueId, [marketId]);
      await flushConnect();
      const socket = openAndWelcome();

      expect(MockWebSocket.instances).toHaveLength(1);
      expect(socket.send).toHaveBeenCalledTimes(2);
      expect(JSON.parse(socket.send.mock.calls[0][0])).toMatchObject({
        topic: 'game',
        events: [eventId],
      });
      expect(JSON.parse(socket.send.mock.calls[1][0])).toMatchObject({
        topic: 'market',
        markets: [marketId],
      });

      client.unsubscribe('game', venueId, [eventId]);
      jest.advanceTimersByTime(PREDICT_LIVE_DATA_DISCONNECT_LINGER_MS);
      expect(socket.close).not.toHaveBeenCalled();

      client.unsubscribe('market', venueId, [marketId]);
      jest.advanceTimersByTime(PREDICT_LIVE_DATA_DISCONNECT_LINGER_MS);
      expect(socket.close).toHaveBeenCalledTimes(1);
    });

    it('applies the market limits from welcome independently of game limits', async () => {
      const log = jest.spyOn(Logger, 'log').mockImplementation(jest.fn());
      const client = createClient();
      client.subscribe('market', venueId, [
        'KX-1' as PredictEntityId,
        'KX-2' as PredictEntityId,
        'KX-3' as PredictEntityId,
      ]);
      await flushConnect();
      const socket = MockWebSocket.instances[0];
      socket.open();

      socket.message({
        ...welcomeFrame,
        limits: {
          ...welcomeFrame.limits,
          market: { maxPerConnection: 2, maxPerMessage: 1 },
        },
      });

      expect(socket.send).toHaveBeenCalledTimes(2);
      expect(JSON.parse(socket.send.mock.calls[0][0]).markets).toEqual([
        'KX-1',
      ]);
      expect(JSON.parse(socket.send.mock.calls[1][0]).markets).toEqual([
        'KX-2',
      ]);
      expect(log).toHaveBeenCalledWith(
        'PredictLiveDataClient: truncating market subscribe to connection limit',
        3,
        2,
        2,
      );
    });
  });

  // Unit, not component-view: the span lives on the WebSocket client, below
  // the controller seam, and a screen test cannot see the Sentry calls.
  it('traces a connect until welcome without the token or socket URL', async () => {
    const client = createClient();

    client.subscribe('game', venueId, [eventId]);
    await flushConnect();
    openAndWelcome();

    const traced = JSON.stringify([
      jest.mocked(trace).mock.calls,
      jest.mocked(endTrace).mock.calls,
    ]);
    expect(traced).not.toContain('test-token');
    expect(traced).not.toContain('localhost');
    expect(trace).toHaveBeenCalledTimes(1);
    expect(trace).toHaveBeenCalledWith({
      name: TraceName.PredictNextLiveDataConnect,
      op: TraceOperation.PredictDataFetch,
      id: 'live-data-connect-1',
      tags: {
        feature: PREDICT_NEXT_FEATURE_NAME,
        venueId,
        reconnectAttempt: 0,
      },
    });
    expect(endTrace).toHaveBeenCalledTimes(1);
    expect(endTrace).toHaveBeenCalledWith({
      name: TraceName.PredictNextLiveDataConnect,
      id: 'live-data-connect-1',
      data: {
        success: true,
        reason: 'welcome',
        marketWatchCount: 0,
        gameWatchCount: 1,
        indexWatchCount: 0,
      },
    });
  });

  it('ends the connect span when no token is available, then traces the retry', async () => {
    const getBearerToken = jest
      .fn<Promise<string | undefined>, []>()
      .mockResolvedValueOnce(undefined)
      .mockResolvedValue('late-token');
    const client = createClient(jest.fn(), createAppState(), getBearerToken);

    client.subscribe('game', venueId, [eventId]);
    await flushConnect();

    expect(endTrace).toHaveBeenCalledWith({
      name: TraceName.PredictNextLiveDataConnect,
      id: 'live-data-connect-1',
      data: { success: false, reason: 'no_token' },
    });

    jest.advanceTimersByTime(PREDICT_LIVE_DATA_RECONNECT_BASE_MS);
    await flushConnect();
    openAndWelcome(MockWebSocket.instances[0]);

    const traced = JSON.stringify([
      jest.mocked(trace).mock.calls,
      jest.mocked(endTrace).mock.calls,
    ]);
    expect(traced).not.toContain('late-token');
    expect(trace).toHaveBeenLastCalledWith({
      name: TraceName.PredictNextLiveDataConnect,
      op: TraceOperation.PredictDataFetch,
      id: 'live-data-connect-2',
      tags: {
        feature: PREDICT_NEXT_FEATURE_NAME,
        venueId,
        reconnectAttempt: 1,
      },
    });
    expect(endTrace).toHaveBeenLastCalledWith({
      name: TraceName.PredictNextLiveDataConnect,
      id: 'live-data-connect-2',
      data: {
        success: true,
        reason: 'welcome',
        marketWatchCount: 0,
        gameWatchCount: 1,
        indexWatchCount: 0,
      },
    });
  });

  it('ends the connect span as abandoned when disconnect wins the token fetch', async () => {
    const client = createClient();

    client.subscribe('game', venueId, [eventId]);
    client.disconnect();
    await flushConnect();

    expect(MockWebSocket.instances).toHaveLength(0);
    expect(endTrace).toHaveBeenCalledTimes(1);
    expect(endTrace).toHaveBeenCalledWith({
      name: TraceName.PredictNextLiveDataConnect,
      id: 'live-data-connect-1',
      data: { success: false, reason: 'abandoned' },
    });
  });

  it('ends the connect span when the socket closes before welcome', async () => {
    const client = createClient();

    client.subscribe('game', venueId, [eventId]);
    await flushConnect();
    const socket = MockWebSocket.instances[0];
    socket.open();
    socket.onclose?.({ code: PREDICT_LIVE_DATA_UNAUTHORIZED_CLOSE_CODE });

    expect(endTrace).toHaveBeenCalledWith({
      name: TraceName.PredictNextLiveDataConnect,
      id: 'live-data-connect-1',
      data: { success: false, reason: 'unauthorized' },
    });
    expect(trace).toHaveBeenCalledTimes(1);
  });

  it('ends the connect span when the welcome protocol is rejected', async () => {
    const client = createClient();

    client.subscribe('game', venueId, [eventId]);
    await flushConnect();
    const socket = MockWebSocket.instances[0];
    socket.open();
    socket.message({ type: 'welcome', protocol: 2 });

    expect(endTrace).toHaveBeenCalledWith({
      name: TraceName.PredictNextLiveDataConnect,
      id: 'live-data-connect-1',
      data: { success: false, reason: 'protocol' },
    });
    expect(endTrace).toHaveBeenCalledTimes(1);
  });

  it('removes the AppState listener on destroy', () => {
    const appState = createAppState();
    const client = createClient(jest.fn(), appState);

    client.destroy();

    expect(appState.remove).toHaveBeenCalledTimes(1);
  });
});
