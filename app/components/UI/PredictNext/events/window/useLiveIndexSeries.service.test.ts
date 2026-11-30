import { Messenger } from '@metamask/messenger';
import { act, renderHook } from '@testing-library/react-native';
import type {
  PredictIndexLive,
  PredictIndexSnapshot,
} from '../../contracts/v1/liveData';
import {
  PREDICT_LIVE_DATA_SERVICE_NAME,
  PredictLiveDataService,
  type PredictLiveDataServiceMessenger,
  type PredictLiveDataTransportCallbacks,
} from '../../services/PredictLiveDataService';
import type {
  PredictEntityId,
  PredictTimestamp,
  PredictVenueId,
} from '../../types';
import {
  LIVE_INDEX_FLUSH_INTERVAL_MS,
  LIVE_INDEX_STALE_AFTER_MS,
  useLiveIndexSeries,
} from './useLiveIndexSeries';

let mockMessenger: PredictLiveDataServiceMessenger;

jest.mock('../../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    get controllerMessenger() {
      return mockMessenger;
    },
  },
}));

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useIsFocused: () => true,
}));

const venueId = 'kalshi' as PredictVenueId;
const eventId = 'KXBTC15M-26NOV261815' as PredictEntityId;
const START = Date.parse('2026-11-26T23:00:00.000Z');

const iso = (seconds: number) => new Date(START + seconds * 1000).toISOString();

const tick = (seconds: number) =>
  ({
    venueId,
    eventId,
    coin: 'BTC',
    average60s: `${60000 + seconds}.00`,
    observedAt: iso(seconds),
  }) as PredictIndexLive;

const snapshot = (seconds: number, pointSeconds: number[]) =>
  ({
    ...tick(seconds),
    points: pointSeconds.map((time) => ({
      time: iso(time) as PredictTimestamp,
      value: `${60000 + time}.00`,
    })),
  }) as PredictIndexSnapshot;

const advance = (ms: number) =>
  act(() => {
    jest.advanceTimersByTime(ms);
  });

const setup = () => {
  mockMessenger = new Messenger({ namespace: PREDICT_LIVE_DATA_SERVICE_NAME });
  let callbacks!: PredictLiveDataTransportCallbacks;
  const service = new PredictLiveDataService({
    messenger: mockMessenger,
    createClient: (value) => {
      callbacks = value;
      return {
        subscribe: jest.fn(),
        unsubscribe: jest.fn(() => []),
        destroy: jest.fn(),
      };
    },
    resolveEvent: jest.fn(),
    venueId,
  });
  const watcher = () => renderHook(() => useLiveIndexSeries(venueId, eventId));
  return { service, server: () => callbacks, watcher };
};

describe('useLiveIndexSeries with PredictLiveDataService', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(START));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('keeps a stale watcher stale when a second watcher joins', () => {
    const { server, watcher } = setup();
    const first = watcher();
    act(() => server().onIndexSnapshot(snapshot(3, [0])));
    advance(LIVE_INDEX_STALE_AFTER_MS);
    expect(first.result.current.status).toBe('stale');

    const second = watcher();
    advance(LIVE_INDEX_FLUSH_INTERVAL_MS);

    expect(first.result.current.status).toBe('stale');
    expect(second.result.current.status).toBe('stale');
    expect(second.result.current.points).toHaveLength(1);
  });

  it('shows a joining watcher the stale state the server sent before it joined', () => {
    const { server, watcher } = setup();
    watcher();
    act(() => {
      server().onIndexSnapshot(snapshot(3, [0]));
      server().onIndexError({
        venueId,
        eventId,
        code: 'upstream_stale',
        message: 'upstream_stale',
      });
    });

    const second = watcher();
    advance(LIVE_INDEX_FLUSH_INTERVAL_MS);

    expect(second.result.current.status).toBe('stale');
    expect(second.result.current.latest?.observedAt).toBe(iso(3));
  });

  it('counts the silence of a replayed frame from when the service got it', () => {
    const { server, watcher } = setup();
    watcher();
    act(() => server().onIndexSnapshot(snapshot(3, [0])));
    advance(LIVE_INDEX_STALE_AFTER_MS - 1000);

    const second = watcher();
    expect(second.result.current.status).toBe('live');

    advance(1000);
    expect(second.result.current.status).toBe('stale');
  });

  it('goes live again for both watchers on the next tick', () => {
    const { server, watcher } = setup();
    const first = watcher();
    act(() => server().onIndexSnapshot(snapshot(3, [0])));
    advance(LIVE_INDEX_STALE_AFTER_MS);
    const second = watcher();

    act(() => server().onIndexUpdate(tick(20)));
    advance(LIVE_INDEX_FLUSH_INTERVAL_MS);

    expect(first.result.current.status).toBe('live');
    expect(second.result.current.status).toBe('live');
    expect(first.result.current.latest?.observedAt).toBe(iso(20));
    expect(second.result.current.latest?.observedAt).toBe(iso(20));
  });

  it('keeps the window history from a snapshot that comes after a newer tick', () => {
    const { server, watcher } = setup();
    const first = watcher();
    act(() => {
      server().onIndexUpdate(tick(12));
      server().onIndexSnapshot(snapshot(11, [0, 5, 10]));
    });
    advance(LIVE_INDEX_FLUSH_INTERVAL_MS);

    expect(first.result.current.latest?.observedAt).toBe(iso(12));
    expect(first.result.current.points.map(({ time }) => time)).toEqual([
      iso(0),
      iso(5),
      iso(10),
    ]);

    const second = watcher();
    expect(second.result.current.points.map(({ time }) => time)).toEqual([
      iso(0),
      iso(5),
      iso(10),
    ]);
  });
});
