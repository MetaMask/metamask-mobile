import { act, cleanup, renderHook } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { QueryClient } from '@tanstack/react-query';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';
import cryptoUpDownPriceTbdFeed from '../../contracts/v1/fixtures/crypto-up-down-live-feed-price-tbd.json';
import { parsePredictFeed } from '../../contracts/v1/marketData';
import type { PredictTimestamp } from '../../types';
import {
  PRICE_TO_BEAT_SLOW_RETRY_MS,
  PRICE_TO_BEAT_WAIT_MS,
  usePriceToBeatRefresh,
} from './usePriceToBeatRefresh';
import { WINDOW_ROLLOVER_RETRY_MS } from './useWindowRollover';

// No garbage-collection timer: it would keep Jest open after the tests.
const mockQueryClient = new QueryClient({
  defaultOptions: { queries: { gcTime: Infinity } },
});
jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQueryClient: () => mockQueryClient,
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useIsFocused: jest.fn(),
}));
jest.mock('../../../../../hooks/useNetworkTier', () => ({
  useNetworkTier: jest.fn(),
}));

const [TBD_EVENT] = parsePredictFeed(cryptoUpDownPriceTbdFeed).events;
const { venueId: VENUE, id: EVENT } = TBD_EVENT;
const OPENS_AT = TBD_EVENT.startsAt as PredictTimestamp;
const OPENS_AT_MS = Date.parse(OPENS_AT);

const seedFeed = () =>
  mockQueryClient.setQueryData(
    ['PredictMarketDataService:getFeed', VENUE, 'live', { limit: 4 }],
    { pages: [{ events: [TBD_EVENT] }] },
  );

const iso = (ms: number) => new Date(ms).toISOString() as PredictTimestamp;

const renderRefresh = (enabled = true, closesAt?: PredictTimestamp) =>
  renderHook(
    ({ isWaiting }) =>
      usePriceToBeatRefresh(VENUE, EVENT, {
        opensAt: OPENS_AT,
        closesAt,
        enabled: isWaiting,
      }),
    { initialProps: { isWaiting: enabled } },
  );

/** Lets each read settle: a read in flight is not repeated. */
const advance = async (ms: number) => {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
};

describe('usePriceToBeatRefresh', () => {
  let invalidate: jest.SpyInstance;
  let appState: AppStateStatus;
  let appStateListeners: ((state: AppStateStatus) => void)[];

  const setAppState = (state: AppStateStatus) =>
    act(() => {
      appState = state;
      appStateListeners.forEach((listener) => listener(state));
    });

  beforeEach(() => {
    jest.useFakeTimers();
    appState = 'active';
    appStateListeners = [];
    jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation((_event, handler) => {
        appStateListeners.push(handler);
        return { remove: jest.fn() };
      });
    Object.defineProperty(AppState, 'currentState', {
      configurable: true,
      get: () => appState,
    });
    // The hand-over: the window opened a few seconds ago, no price to beat.
    jest.setSystemTime(OPENS_AT_MS + 5_000);
    jest.mocked(useIsFocused).mockReturnValue(true);
    jest.mocked(useNetworkTier).mockReturnValue('WIFI');
    mockQueryClient.clear();
    seedFeed();
    invalidate = jest
      .spyOn(mockQueryClient, 'invalidateQueries')
      .mockResolvedValue(undefined);
  });

  afterEach(() => {
    // Unmount first, so no card's timer outlives its test.
    cleanup();
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('reads the Feed again every retry period while the price to beat is not set', async () => {
    renderRefresh();
    expect(invalidate).not.toHaveBeenCalled();

    await advance(WINDOW_ROLLOVER_RETRY_MS * 3);

    expect(invalidate).toHaveBeenCalledTimes(3);
    expect(invalidate.mock.calls[0][1]).toEqual({ cancelRefetch: false });
  });

  it('stops reading once the price to beat arrives', async () => {
    const { rerender } = renderRefresh();
    await advance(WINDOW_ROLLOVER_RETRY_MS * 2);
    expect(invalidate).toHaveBeenCalledTimes(2);

    rerender({ isWaiting: false });
    await advance(WINDOW_ROLLOVER_RETRY_MS * 5);

    expect(invalidate).toHaveBeenCalledTimes(2);
  });

  it('stops reading two minutes after the open', async () => {
    jest.setSystemTime(OPENS_AT_MS);
    renderRefresh();

    await advance(PRICE_TO_BEAT_WAIT_MS * 2);

    expect(invalidate).toHaveBeenCalledTimes(
      PRICE_TO_BEAT_WAIT_MS / WINDOW_ROLLOVER_RETRY_MS,
    );
  });

  it('reads nothing for a window that opened more than two minutes ago', async () => {
    jest.setSystemTime(OPENS_AT_MS + PRICE_TO_BEAT_WAIT_MS);
    renderRefresh();

    await advance(WINDOW_ROLLOVER_RETRY_MS * 5);

    expect(invalidate).not.toHaveBeenCalled();
  });

  it('waits for the open before the first read', async () => {
    jest.setSystemTime(OPENS_AT_MS - 60_000);
    renderRefresh();

    await advance(60_000);
    expect(invalidate).not.toHaveBeenCalled();

    await advance(WINDOW_ROLLOVER_RETRY_MS);
    expect(invalidate).toHaveBeenCalledTimes(1);
  });

  it('stops reading when the card unmounts', async () => {
    const { unmount } = renderRefresh();
    await advance(WINDOW_ROLLOVER_RETRY_MS);
    expect(invalidate).toHaveBeenCalledTimes(1);

    unmount();
    await advance(WINDOW_ROLLOVER_RETRY_MS * 5);

    expect(invalidate).toHaveBeenCalledTimes(1);
  });

  it('reads nothing while the screen is not focused', async () => {
    jest.mocked(useIsFocused).mockReturnValue(false);
    renderRefresh();

    await advance(WINDOW_ROLLOVER_RETRY_MS * 5);

    expect(invalidate).not.toHaveBeenCalled();
  });

  it('reads nothing while disabled', async () => {
    renderRefresh(false);

    await advance(WINDOW_ROLLOVER_RETRY_MS * 5);

    expect(invalidate).not.toHaveBeenCalled();
  });

  it('reads at the product default period while the network tier is unknown', async () => {
    jest.mocked(useNetworkTier).mockReturnValue(null);
    renderRefresh();

    await advance(WINDOW_ROLLOVER_RETRY_MS * 3);

    expect(invalidate).toHaveBeenCalledTimes(3);
  });

  it('reads rarely on a slow cellular link', async () => {
    jest.setSystemTime(OPENS_AT_MS);
    jest.mocked(useNetworkTier).mockReturnValue('SLOW_CELLULAR');
    renderRefresh();

    await advance(PRICE_TO_BEAT_SLOW_RETRY_MS - 1);
    expect(invalidate).not.toHaveBeenCalled();

    await advance(PRICE_TO_BEAT_WAIT_MS);
    expect(invalidate).toHaveBeenCalledTimes(
      PRICE_TO_BEAT_WAIT_MS / PRICE_TO_BEAT_SLOW_RETRY_MS,
    );
  });

  it('reads nothing without a network', async () => {
    jest.mocked(useNetworkTier).mockReturnValue('NONE');
    renderRefresh();

    await advance(WINDOW_ROLLOVER_RETRY_MS * 5);

    expect(invalidate).not.toHaveBeenCalled();
  });

  it('resumes reading when the screen is focused again', async () => {
    jest.mocked(useIsFocused).mockReturnValue(false);
    const { rerender } = renderRefresh();
    await advance(WINDOW_ROLLOVER_RETRY_MS * 2);
    expect(invalidate).not.toHaveBeenCalled();

    jest.mocked(useIsFocused).mockReturnValue(true);
    rerender({ isWaiting: true });
    await advance(WINDOW_ROLLOVER_RETRY_MS);

    expect(invalidate).toHaveBeenCalledTimes(1);
  });

  it('makes one read for two cards of the same window while a read is in flight', async () => {
    let finishRead: () => void = () => undefined;
    invalidate.mockReturnValue(
      new Promise<void>((resolve) => {
        finishRead = resolve;
      }),
    );
    renderRefresh();
    renderRefresh();

    await advance(WINDOW_ROLLOVER_RETRY_MS);

    expect(invalidate).toHaveBeenCalledTimes(1);
    // The in-flight check is shared by the module: end the read for later tests.
    await act(async () => finishRead());
  });

  it('reads on the open-time grid, so cards that start apart read together', async () => {
    const readTimes: number[] = [];
    // Each read takes one second, so reads at one moment collapse into one.
    invalidate.mockImplementation(async () => {
      readTimes.push(Date.now());
      await new Promise<void>((resolve) => setTimeout(resolve, 1_000));
    });
    renderRefresh();
    await advance(2_500);
    renderRefresh();

    await advance(3_500);

    expect(readTimes).toEqual([OPENS_AT_MS + 6_000, OPENS_AT_MS + 9_000]);
  });

  it('makes no read from a timer that fires after the two-minute limit', async () => {
    renderRefresh();

    // A suspended app delivers the pending timer late: the wall clock is
    // past the limit when it runs.
    jest.setSystemTime(OPENS_AT_MS + PRICE_TO_BEAT_WAIT_MS + 1);
    await advance(WINDOW_ROLLOVER_RETRY_MS);

    expect(invalidate).not.toHaveBeenCalled();
  });

  it('makes no read from a timer that fires after the window closed', async () => {
    const closesAtMs = OPENS_AT_MS + 60_000;
    renderRefresh(true, iso(closesAtMs));

    jest.setSystemTime(closesAtMs);
    await advance(WINDOW_ROLLOVER_RETRY_MS);

    expect(invalidate).not.toHaveBeenCalled();
  });

  it('sets no read at or after the close time', async () => {
    // The next read on the grid (6 s after the open) is the close.
    renderRefresh(true, iso(OPENS_AT_MS + 6_000));

    await advance(WINDOW_ROLLOVER_RETRY_MS * 5);

    expect(invalidate).not.toHaveBeenCalled();
  });

  it('reads up to the close of a window that closes before the two-minute limit', async () => {
    jest.setSystemTime(OPENS_AT_MS);
    renderRefresh(true, iso(OPENS_AT_MS + 10_000));

    await advance(PRICE_TO_BEAT_WAIT_MS);

    // Reads at 3, 6 and 9 s; the one at 12 s is past the close.
    expect(invalidate).toHaveBeenCalledTimes(3);
  });

  it('reads with no close time up to the two-minute limit', async () => {
    jest.setSystemTime(OPENS_AT_MS);
    renderRefresh(true, 'not-a-time' as PredictTimestamp);

    await advance(PRICE_TO_BEAT_WAIT_MS * 2);

    expect(invalidate).toHaveBeenCalledTimes(
      PRICE_TO_BEAT_WAIT_MS / WINDOW_ROLLOVER_RETRY_MS,
    );
  });

  it('stops while the app is in the background and resumes on the clock grid', async () => {
    renderRefresh();
    await advance(WINDOW_ROLLOVER_RETRY_MS);
    expect(invalidate).toHaveBeenCalledTimes(1);

    setAppState('background');
    await advance(30_000);
    expect(invalidate).toHaveBeenCalledTimes(1);

    // Resumed at 38 s after the open: the next read is at 39 s.
    setAppState('active');
    await advance(999);
    expect(invalidate).toHaveBeenCalledTimes(1);
    await advance(1);
    expect(invalidate).toHaveBeenCalledTimes(2);
  });

  it('makes no read on resume once the two-minute limit has passed', async () => {
    renderRefresh();
    setAppState('background');

    jest.setSystemTime(OPENS_AT_MS + PRICE_TO_BEAT_WAIT_MS + 1);
    setAppState('active');
    await advance(WINDOW_ROLLOVER_RETRY_MS * 5);

    expect(invalidate).not.toHaveBeenCalled();
  });
});
