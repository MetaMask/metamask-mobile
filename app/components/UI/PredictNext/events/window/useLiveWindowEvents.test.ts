import React from 'react';
import { act, renderHook } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';
import cryptoUpDownLiveFeed from '../../contracts/v1/fixtures/crypto-up-down-live-feed.json';
import { parsePredictFeed } from '../../contracts/v1/marketData';
import { useFeed } from '../../hooks/useFeed';
import type {
  PredictEntityId,
  PredictEvent,
  PredictFeedId,
  PredictTimestamp,
  PredictVenueId,
} from '../../types';
import {
  CLOSED_WINDOW_GRACE_MS,
  dropSupersededWindows,
  getLiveWindowRecoveryMs,
  LIVE_WINDOW_RECOVERY_MS,
  LIVE_WINDOW_SLOW_RECOVERY_MS,
  useLiveWindowEvents,
} from './useLiveWindowEvents';
import { useUpDownEnabled } from './useUpDownEnabled';

jest.mock('../../hooks/useFeed', () => ({ useFeed: jest.fn() }));
jest.mock('./useUpDownEnabled', () => ({ useUpDownEnabled: jest.fn() }));
jest.mock('../../../../../hooks/useNetworkTier', () => ({
  useNetworkTier: jest.fn(),
}));

const [TEMPLATE] = parsePredictFeed(cryptoUpDownLiveFeed).events;
const KALSHI = 'kalshi' as PredictVenueId;
const FEED = 'live-feed' as PredictFeedId;
const PARAMS = { limit: 4 };
const SHOWN = { isVisible: true };
const MINUTE = 60_000;
const BASE = Date.parse('2026-11-30T12:00:00.000Z');
const iso = (ms: number) => new Date(ms).toISOString() as PredictTimestamp;

const windowEvent = (
  id: string,
  coin: 'BTC' | 'ETH',
  opensAt: number,
): PredictEvent => ({
  ...TEMPLATE,
  id: id as PredictEntityId,
  startsAt: iso(opensAt),
  closesAt: iso(opensAt + 15 * MINUTE),
  window: {
    ...(TEMPLATE.window as NonNullable<PredictEvent['window']>),
    coin,
  },
});

const givenFeed = (...events: PredictEvent[]) =>
  jest.mocked(useFeed).mockReturnValue({
    data: { pages: [{ events }] },
    isLoading: false,
    isError: false,
  } as unknown as ReturnType<typeof useFeed>);

describe('dropSupersededWindows', () => {
  const closed = windowEvent('btc-1', 'BTC', BASE);
  const next = windowEvent('btc-2', 'BTC', BASE + 15 * MINUTE);
  const eth = windowEvent('eth-1', 'ETH', BASE);

  it('drops a window once a newer window of the same coin has opened', () => {
    const result = dropSupersededWindows(
      [closed, next, eth],
      BASE + 15 * MINUTE + 1,
    );

    expect(result.map((event) => event.id)).toEqual(['btc-2', 'eth-1']);
  });

  it('keeps the current window while the next one has not opened', () => {
    const result = dropSupersededWindows([closed, next], BASE + 5 * MINUTE);

    expect(result.map((event) => event.id)).toEqual(['btc-1', 'btc-2']);
  });

  it('keeps the only window of a coin just after its close', () => {
    expect(dropSupersededWindows([closed], BASE + 15 * MINUTE + 1_000)).toEqual(
      [closed],
    );
  });

  it('drops the only window of a coin once it has been closed for the grace time', () => {
    expect(
      dropSupersededWindows(
        [closed],
        BASE + 15 * MINUTE + CLOSED_WINDOW_GRACE_MS,
      ),
    ).toEqual([]);
  });
});

describe('useLiveWindowEvents', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(BASE + 14 * MINUTE);
    jest.mocked(useUpDownEnabled).mockReturnValue(true);
    jest.mocked(useNetworkTier).mockReturnValue('WIFI');
    givenFeed();
  });

  afterEach(() => {
    jest.clearAllMocks();
    jest.useRealTimers();
  });

  it('reads the Feed only when the Venue may show live windows', () => {
    jest.mocked(useUpDownEnabled).mockReturnValue(false);

    renderHook(() => useLiveWindowEvents(KALSHI, FEED, PARAMS, SHOWN));

    expect(useFeed).toHaveBeenCalledWith(
      KALSHI,
      undefined,
      PARAMS,
      expect.anything(),
    );
  });

  it('reads the Feed when it may', () => {
    renderHook(() => useLiveWindowEvents(KALSHI, FEED, PARAMS, SHOWN));

    expect(useFeed).toHaveBeenCalledWith(
      KALSHI,
      FEED,
      PARAMS,
      expect.anything(),
    );
  });

  it.each([
    ['WIFI', LIVE_WINDOW_RECOVERY_MS],
    ['FAST_CELLULAR', LIVE_WINDOW_RECOVERY_MS],
    ['SLOW_CELLULAR', LIVE_WINDOW_SLOW_RECOVERY_MS],
    [null, LIVE_WINDOW_RECOVERY_MS],
    ['NONE', false],
  ] as const)(
    'reads the shown Feed again on the recovery period of the %s tier',
    (tier, refetchInterval) => {
      jest.mocked(useNetworkTier).mockReturnValue(tier);

      renderHook(() => useLiveWindowEvents(KALSHI, FEED, PARAMS, SHOWN));

      expect(useFeed).toHaveBeenLastCalledWith(KALSHI, FEED, PARAMS, {
        refetchInterval,
      });
    },
  );

  it('sets no recovery read while the surface is hidden', () => {
    const { rerender } = renderHook(
      ({ isVisible }) =>
        useLiveWindowEvents(KALSHI, FEED, PARAMS, { isVisible }),
      { initialProps: { isVisible: true } },
    );
    expect(useFeed).toHaveBeenLastCalledWith(KALSHI, FEED, PARAMS, {
      refetchInterval: LIVE_WINDOW_RECOVERY_MS,
    });

    rerender({ isVisible: false });

    expect(useFeed).toHaveBeenLastCalledWith(KALSHI, FEED, PARAMS, {
      refetchInterval: false,
    });
  });

  it('asks the Venue and the flag together, never the flag alone', () => {
    renderHook(() =>
      useLiveWindowEvents('polymarket' as PredictVenueId, FEED, PARAMS, SHOWN),
    );

    expect(useUpDownEnabled).toHaveBeenCalledWith('polymarket');
  });

  it('leaves out an Event with no window', () => {
    givenFeed({ ...TEMPLATE, window: undefined });

    const { result } = renderHook(() =>
      useLiveWindowEvents(KALSHI, FEED, PARAMS, SHOWN),
    );

    expect(result.current.events).toEqual([]);
  });

  it('drops the closed window when the Feed lists the next one, as soon as it opens', () => {
    givenFeed(
      windowEvent('btc-1', 'BTC', BASE),
      windowEvent('btc-2', 'BTC', BASE + 15 * MINUTE),
    );

    const { result } = renderHook(() =>
      useLiveWindowEvents(KALSHI, FEED, PARAMS, SHOWN),
    );
    expect(result.current.events.map((event) => event.id)).toEqual([
      'btc-1',
      'btc-2',
    ]);

    act(() => {
      jest.advanceTimersByTime(MINUTE + 100);
    });

    expect(result.current.events.map((event) => event.id)).toEqual(['btc-2']);
  });

  it('drops the closed window when the Feed lists the next one only after it opened', () => {
    // The hook mounted at 12:14. The roll-over read arrives at 12:15:01 with
    // both windows: no timer was set for the open time, which is in the past.
    givenFeed(windowEvent('btc-1', 'BTC', BASE));
    const { result, rerender } = renderHook(() =>
      useLiveWindowEvents(KALSHI, FEED, PARAMS, SHOWN),
    );

    jest.setSystemTime(BASE + 15 * MINUTE + 1_000);
    givenFeed(
      windowEvent('btc-1', 'BTC', BASE),
      windowEvent('btc-2', 'BTC', BASE + 15 * MINUTE),
    );
    rerender({});

    expect(result.current.events.map((event) => event.id)).toEqual(['btc-2']);
  });

  it('drops a closed window that has no successor after the grace time', () => {
    jest.setSystemTime(BASE + 15 * MINUTE - 1_000);
    givenFeed(windowEvent('btc-1', 'BTC', BASE));
    const { result } = renderHook(() =>
      useLiveWindowEvents(KALSHI, FEED, PARAMS, SHOWN),
    );
    expect(result.current.events).toHaveLength(1);

    act(() => {
      jest.advanceTimersByTime(1_000 + CLOSED_WINDOW_GRACE_MS + 100);
    });

    expect(result.current.events).toEqual([]);
  });
});

describe('getLiveWindowRecoveryMs', () => {
  it('reads every minute by default and with an unknown tier', () => {
    expect(getLiveWindowRecoveryMs('WIFI')).toBe(LIVE_WINDOW_RECOVERY_MS);
    expect(getLiveWindowRecoveryMs(null)).toBe(LIVE_WINDOW_RECOVERY_MS);
  });

  it('reads every five minutes on a slow cellular link', () => {
    expect(getLiveWindowRecoveryMs('SLOW_CELLULAR')).toBe(
      LIVE_WINDOW_SLOW_RECOVERY_MS,
    );
  });

  it('never reads offline', () => {
    expect(getLiveWindowRecoveryMs('NONE')).toBeUndefined();
  });
});

describe('useLiveWindowEvents recovery read', () => {
  // The real Feed hook on a real query client, so the recovery period is
  // React Query's own interval.
  let queryClient: QueryClient;
  let serveFeed: jest.Mock;
  // React Query hands a read's result to the hook on a zero-delay timer, so
  // each step runs the clock a little past the read.
  const SETTLE_MS = 100;
  const advance = async (ms: number) => {
    await act(async () => {
      await jest.advanceTimersByTimeAsync(ms + SETTLE_MS);
    });
  };

  const wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: queryClient }, children);

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(BASE + 14 * MINUTE);
    jest.mocked(useUpDownEnabled).mockReturnValue(true);
    jest.mocked(useNetworkTier).mockReturnValue('WIFI');
    jest
      .mocked(useFeed)
      .mockImplementation(
        jest.requireActual<typeof import('../../hooks/useFeed')>(
          '../../hooks/useFeed',
        ).useFeed,
      );
    serveFeed = jest.fn();
    queryClient = new QueryClient({
      defaultOptions: { queries: { gcTime: Infinity, queryFn: serveFeed } },
    });
  });

  afterEach(() => {
    queryClient.clear();
    jest.clearAllMocks();
    jest.useRealTimers();
  });

  it('shows a window that a Feed empty at mount lists later, with no remount', async () => {
    // A venue gap: the first read lists nothing, so no card asks for a read.
    serveFeed.mockResolvedValueOnce({ events: [] }).mockResolvedValue({
      events: [windowEvent('btc-1', 'BTC', BASE + 14 * MINUTE)],
    });
    const { result } = renderHook(
      () => useLiveWindowEvents(KALSHI, FEED, PARAMS, SHOWN),
      { wrapper },
    );
    await advance(0);
    expect(serveFeed).toHaveBeenCalledTimes(1);
    expect(result.current.events).toEqual([]);

    await advance(LIVE_WINDOW_RECOVERY_MS);

    expect(serveFeed).toHaveBeenCalledTimes(2);
    expect(result.current.events.map((event) => event.id)).toEqual(['btc-1']);
  });

  it('reads no recovery while the surface is hidden', async () => {
    serveFeed.mockResolvedValue({ events: [] });
    renderHook(
      () => useLiveWindowEvents(KALSHI, FEED, PARAMS, { isVisible: false }),
      { wrapper },
    );
    await advance(0);

    await advance(LIVE_WINDOW_RECOVERY_MS * 3);

    expect(serveFeed).toHaveBeenCalledTimes(1);
  });
});
