import { act, renderHook } from '@testing-library/react-native';
import { QueryClient } from '@tanstack/react-query';
import {
  WINDOW_ROLLOVER_MAX_ATTEMPTS,
  WINDOW_ROLLOVER_RETRY_MS,
  refreshFeedsListingEvent,
  useWindowRollover,
} from './useWindowRollover';
import type { PredictEntityId, PredictVenueId } from '../../types';

// No garbage-collection timer: it would keep Jest open after the tests.
const mockQueryClient = new QueryClient({
  defaultOptions: { queries: { gcTime: Infinity } },
});
jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQueryClient: () => mockQueryClient,
}));

const VENUE = 'kalshi' as PredictVenueId;
const EVENT = 'KXBTC15M-26NOV261815' as PredictEntityId;
const FEED_NAME = 'PredictMarketDataService:getFeed';

const seedFeed = (feedId: string, ...ids: string[]) =>
  mockQueryClient.setQueryData([FEED_NAME, VENUE, feedId, { limit: 4 }], {
    pages: [{ events: ids.map((id) => ({ id })) }],
  });

describe('useWindowRollover', () => {
  let invalidate: jest.SpyInstance;

  beforeEach(() => {
    jest.useFakeTimers();
    mockQueryClient.clear();
    seedFeed('live', EVENT);
    invalidate = jest
      .spyOn(mockQueryClient, 'invalidateQueries')
      .mockResolvedValue(undefined);
  });

  afterEach(() => {
    invalidate.mockRestore();
    jest.useRealTimers();
  });

  it('reads nothing while the window is open', () => {
    renderHook(() => useWindowRollover(VENUE, EVENT, false));

    jest.advanceTimersByTime(WINDOW_ROLLOVER_RETRY_MS * 3);

    expect(invalidate).not.toHaveBeenCalled();
  });

  it('reads the Feeds at once when the window closes, then again on a timer, without cancelling a running read', async () => {
    renderHook(() => useWindowRollover(VENUE, EVENT, true));
    expect(invalidate).toHaveBeenCalledTimes(1);
    expect(invalidate.mock.calls[0][1]).toEqual({ cancelRefetch: false });

    // A read in flight is not repeated, so let each one settle before the next tick.
    await act(async () => {
      await jest.advanceTimersByTimeAsync(WINDOW_ROLLOVER_RETRY_MS * 2);
    });

    expect(invalidate).toHaveBeenCalledTimes(3);
  });

  it('gives up after the most attempts and tells the card to hide', async () => {
    const { result } = renderHook(() => useWindowRollover(VENUE, EVENT, true));
    expect(result.current).toBe(false);

    await act(async () => {
      await jest.advanceTimersByTimeAsync(WINDOW_ROLLOVER_RETRY_MS * 50);
    });

    expect(invalidate).toHaveBeenCalledTimes(WINDOW_ROLLOVER_MAX_ATTEMPTS);
    expect(result.current).toBe(true);
  });

  it('stops reading when the card unmounts', () => {
    const { unmount } = renderHook(() => useWindowRollover(VENUE, EVENT, true));

    unmount();
    jest.advanceTimersByTime(WINDOW_ROLLOVER_RETRY_MS * 5);

    expect(invalidate).toHaveBeenCalledTimes(1);
  });
});

describe('refreshFeedsListingEvent', () => {
  beforeEach(() => {
    mockQueryClient.clear();
  });

  it('refreshes only the Feeds of the Venue that list the Event', async () => {
    seedFeed('live', 'a', EVENT);
    seedFeed('other', 'a', 'b');
    const spy = jest.spyOn(mockQueryClient, 'invalidateQueries');

    await refreshFeedsListingEvent(mockQueryClient, VENUE, EVENT);

    const { queryKey, predicate } = spy.mock.calls[0][0] as {
      queryKey: unknown[];
      predicate: (query: { state: { data: unknown } }) => boolean;
    };
    expect(queryKey).toEqual([FEED_NAME, VENUE]);
    expect(
      predicate({ state: { data: { pages: [{ events: [{ id: EVENT }] }] } } }),
    ).toBe(true);
    expect(
      predicate({ state: { data: { pages: [{ events: [{ id: 'b' }] }] } } }),
    ).toBe(false);
    expect(predicate({ state: { data: undefined } })).toBe(false);
    spy.mockRestore();
  });

  it('makes no read when no Feed lists the Event', async () => {
    seedFeed('other', 'b');
    const spy = jest.spyOn(mockQueryClient, 'invalidateQueries');

    await refreshFeedsListingEvent(mockQueryClient, VENUE, EVENT);

    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('makes one read when two windows of the same Feeds close in the same second', async () => {
    seedFeed('trending', 'KXETH15M-26NOV261815', EVENT);
    seedFeed('live', EVENT, 'KXETH15M-26NOV261815');
    let finish: () => void = () => undefined;
    const spy = jest
      .spyOn(mockQueryClient, 'invalidateQueries')
      .mockReturnValue(
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
      );

    const first = refreshFeedsListingEvent(mockQueryClient, VENUE, EVENT);
    const second = refreshFeedsListingEvent(
      mockQueryClient,
      VENUE,
      'KXETH15M-26NOV261815' as PredictEntityId,
    );
    await second;

    expect(spy).toHaveBeenCalledTimes(1);

    finish();
    await first;
    await refreshFeedsListingEvent(mockQueryClient, VENUE, EVENT);
    expect(spy).toHaveBeenCalledTimes(2);
    spy.mockRestore();
  });
});
