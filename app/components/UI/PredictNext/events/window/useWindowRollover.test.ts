import { renderHook } from '@testing-library/react-native';
import {
  WINDOW_ROLLOVER_MAX_ATTEMPTS,
  WINDOW_ROLLOVER_RETRY_MS,
  refreshFeedsListingEvent,
  useWindowRollover,
} from './useWindowRollover';
import type { PredictEntityId, PredictVenueId } from '../../types';

const mockInvalidateQueries = jest.fn();
const mockQueryClient = { invalidateQueries: mockInvalidateQueries };
jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQueryClient: () => mockQueryClient,
}));

const VENUE = 'kalshi' as PredictVenueId;
const EVENT = 'KXBTC15M-26NOV261815' as PredictEntityId;

describe('useWindowRollover', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockInvalidateQueries.mockReset().mockResolvedValue(undefined);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('reads nothing while the window is open', () => {
    renderHook(() => useWindowRollover(VENUE, EVENT, false));

    jest.advanceTimersByTime(WINDOW_ROLLOVER_RETRY_MS * 3);

    expect(mockInvalidateQueries).not.toHaveBeenCalled();
  });

  it('reads the Feeds at once when the window closes, then again on a timer', () => {
    renderHook(() => useWindowRollover(VENUE, EVENT, true));
    expect(mockInvalidateQueries).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(WINDOW_ROLLOVER_RETRY_MS * 2);

    expect(mockInvalidateQueries).toHaveBeenCalledTimes(3);
  });

  it('gives up after the most attempts', () => {
    renderHook(() => useWindowRollover(VENUE, EVENT, true));

    jest.advanceTimersByTime(WINDOW_ROLLOVER_RETRY_MS * 50);

    expect(mockInvalidateQueries).toHaveBeenCalledTimes(
      WINDOW_ROLLOVER_MAX_ATTEMPTS,
    );
  });

  it('stops reading when the card unmounts', () => {
    const { unmount } = renderHook(() => useWindowRollover(VENUE, EVENT, true));

    unmount();
    jest.advanceTimersByTime(WINDOW_ROLLOVER_RETRY_MS * 5);

    expect(mockInvalidateQueries).toHaveBeenCalledTimes(1);
  });
});

describe('refreshFeedsListingEvent', () => {
  const feedData = (...ids: string[]) => ({
    pages: [{ events: ids.map((id) => ({ id })) }],
  });

  it('refreshes only the Feeds of the Venue that list the Event', async () => {
    const queryClient = { invalidateQueries: jest.fn() };
    queryClient.invalidateQueries.mockResolvedValue(undefined);

    await refreshFeedsListingEvent(queryClient as never, VENUE, EVENT);

    const { queryKey, predicate } = queryClient.invalidateQueries.mock
      .calls[0][0] as {
      queryKey: unknown[];
      predicate: (query: { state: { data: unknown } }) => boolean;
    };
    expect(queryKey).toEqual(['PredictMarketDataService:getFeed', VENUE]);
    expect(predicate({ state: { data: feedData('a', EVENT) } })).toBe(true);
    expect(predicate({ state: { data: feedData('a', 'b') } })).toBe(false);
    expect(predicate({ state: { data: undefined } })).toBe(false);
  });
});
