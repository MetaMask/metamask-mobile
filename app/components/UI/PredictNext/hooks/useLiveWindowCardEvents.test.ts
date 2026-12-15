import { renderHook } from '@testing-library/react-native';
import { useIsFocused } from '@react-navigation/native';
import cryptoUpDownLiveFeed from '../contracts/v1/fixtures/crypto-up-down-live-feed.json';
import { parsePredictFeed } from '../contracts/v1/marketData';
import { useLiveWindowAllowed } from '../events/window/useLiveWindowAllowed';
import {
  LIVE_WINDOW_FEED_PARAMS,
  useLiveWindowEvents,
} from '../events/window/useLiveWindowEvents';
import type { PredictFeedId, PredictVenueId } from '../types';
import { useEventsWithLiveData } from './useEventsWithLiveData';
import { useLiveWindowCardEvents } from './useLiveWindowCardEvents';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useIsFocused: jest.fn(),
}));
jest.mock('../events/window/useLiveWindowAllowed', () => ({
  useLiveWindowAllowed: jest.fn(),
}));
jest.mock('../events/window/useLiveWindowEvents', () => ({
  ...jest.requireActual('../events/window/useLiveWindowEvents'),
  useLiveWindowEvents: jest.fn(),
}));
jest.mock('./useEventsWithLiveData', () => ({
  useEventsWithLiveData: jest.fn(),
}));

const [WINDOW_EVENT] = parsePredictFeed(cryptoUpDownLiveFeed).events;
const KALSHI = 'kalshi' as PredictVenueId;
const LIVE_FEED = 'crypto-up-down-live' as PredictFeedId;

describe('useLiveWindowCardEvents', () => {
  beforeEach(() => {
    jest.mocked(useIsFocused).mockReturnValue(true);
    jest.mocked(useLiveWindowAllowed).mockReturnValue(true);
    jest.mocked(useLiveWindowEvents).mockReturnValue({
      events: [WINDOW_EVENT],
      isLoading: false,
      isError: false,
    });
    jest
      .mocked(useEventsWithLiveData)
      .mockImplementation((_venueId, events) => events);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('returns the live windows with their live odds watched while focused, in view and allowed', () => {
    const { result } = renderHook(() =>
      useLiveWindowCardEvents(KALSHI, LIVE_FEED),
    );

    expect(result.current).toEqual({
      events: [WINDOW_EVENT],
      isLoading: false,
    });
    expect(useLiveWindowEvents).toHaveBeenCalledWith(
      KALSHI,
      LIVE_FEED,
      LIVE_WINDOW_FEED_PARAMS,
      { isVisible: true },
    );
    expect(useEventsWithLiveData).toHaveBeenLastCalledWith(
      KALSHI,
      [WINDOW_EVENT],
      { isVisible: true, marketScope: 'card' },
    );
  });

  it('reports the live Feed loading until its first read lands', () => {
    jest.mocked(useLiveWindowEvents).mockReturnValue({
      events: [],
      isLoading: true,
      isError: false,
    });

    const { result } = renderHook(() =>
      useLiveWindowCardEvents(KALSHI, LIVE_FEED),
    );

    expect(result.current.isLoading).toBe(true);
  });

  it('releases the live odds while the device does not allow live windows', () => {
    jest.mocked(useLiveWindowAllowed).mockReturnValue(false);

    renderHook(() => useLiveWindowCardEvents(KALSHI, LIVE_FEED));

    expect(useEventsWithLiveData).toHaveBeenLastCalledWith(
      KALSHI,
      [WINDOW_EVENT],
      { isVisible: false, marketScope: 'card' },
    );
  });

  it('releases the live odds while the block is scrolled out of view, and keeps the recovery read', () => {
    const { rerender } = renderHook(
      ({ isBlockVisible }) =>
        useLiveWindowCardEvents(KALSHI, LIVE_FEED, { isBlockVisible }),
      { initialProps: { isBlockVisible: true } },
    );

    rerender({ isBlockVisible: false });

    expect(useEventsWithLiveData).toHaveBeenLastCalledWith(
      KALSHI,
      [WINDOW_EVENT],
      { isVisible: false, marketScope: 'card' },
    );
    expect(useLiveWindowEvents).toHaveBeenLastCalledWith(
      KALSHI,
      LIVE_FEED,
      LIVE_WINDOW_FEED_PARAMS,
      { isVisible: true },
    );
  });

  it('releases the live odds and the recovery read while the screen is blurred', () => {
    jest.mocked(useIsFocused).mockReturnValue(false);

    renderHook(() => useLiveWindowCardEvents(KALSHI, LIVE_FEED));

    expect(useEventsWithLiveData).toHaveBeenLastCalledWith(
      KALSHI,
      [WINDOW_EVENT],
      { isVisible: false, marketScope: 'card' },
    );
    expect(useLiveWindowEvents).toHaveBeenLastCalledWith(
      KALSHI,
      LIVE_FEED,
      LIVE_WINDOW_FEED_PARAMS,
      { isVisible: false },
    );
  });
});
