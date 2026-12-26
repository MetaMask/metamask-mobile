import { act, renderHook } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import { SocialEvent } from '../../Views/SocialLeaderboard/analytics/socialEvents';
import { useSocialScreenAnalytics } from '../../Views/SocialLeaderboard/analytics';
import {
  socialFeedScreenFor,
  useSocialFeedScreenView,
  useSocialFeedSessionAnalytics,
} from './socialFeedTracking';

const mockTrackFeedSession = jest.fn();

jest.mock('../../Views/SocialLeaderboard/analytics', () => ({
  ...jest.requireActual('../../Views/SocialLeaderboard/analytics/socialEvents'),
  useSocialScreenAnalytics: jest.fn(),
  useSocialFeedInteractions: jest.fn(() => ({})),
  useSocialInteraction: jest.fn(() => jest.fn()),
  useSocialAnalytics: jest.fn(() => ({
    trackFeedSession: mockTrackFeedSession,
  })),
}));

const { Screen, Tab } = SocialEvent;

describe('socialFeedScreenFor', () => {
  it('returns the screen a tracked feed location reports from', () => {
    expect(socialFeedScreenFor('social_trending')).toBe(Screen.TRENDING);
  });

  it('returns undefined when no location is known', () => {
    expect(socialFeedScreenFor(undefined)).toBeUndefined();
  });
});

describe('useSocialFeedScreenView', () => {
  it('records the Trending screen view from the feed state', () => {
    const state: [boolean, boolean, boolean] = [false, false, true];

    renderHook(() =>
      useSocialFeedScreenView('social_trending', undefined, state),
    );

    expect(jest.mocked(useSocialScreenAnalytics)).toHaveBeenCalledWith(
      Screen.TRENDING,
      { tabName: Tab.TRENDING, source: undefined, state, isActive: true },
    );
  });
});

describe('useSocialFeedSessionAnalytics', () => {
  let appStateListener: ((state: AppStateStatus) => void) | undefined;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-18T12:00:00Z'));
    mockTrackFeedSession.mockReset();
    appStateListener = undefined;
    jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation((_type, listener) => {
        appStateListener = listener;
        return { remove: jest.fn() };
      });
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('sends a session open event for a tracked feed', () => {
    renderHook(() =>
      useSocialFeedSessionAnalytics('social_trending', undefined),
    );

    expect(mockTrackFeedSession).toHaveBeenCalledTimes(1);
    expect(mockTrackFeedSession).toHaveBeenCalledWith({
      screen_name: Screen.TRENDING,
      tab_name: Tab.TRENDING,
      session_id: expect.any(String),
      session_time_in_feed: 0,
      scroll_count: 0,
      is_session_end: false,
    });
  });

  it('sends the session end with time and scroll count on unmount', () => {
    const { result, unmount } = renderHook(() =>
      useSocialFeedSessionAnalytics('social_trending', 'nux'),
    );

    act(() => {
      result.current.recordScroll();
      result.current.recordScroll();
      jest.advanceTimersByTime(12_400);
    });
    unmount();

    expect(mockTrackFeedSession).toHaveBeenCalledTimes(2);
    const [open, end] = mockTrackFeedSession.mock.calls.map(
      ([properties]) => properties,
    );
    expect(end).toEqual({
      screen_name: Screen.TRENDING,
      tab_name: Tab.TRENDING,
      source: 'nux',
      session_id: open.session_id,
      session_time_in_feed: 12,
      scroll_count: 2,
      is_session_end: true,
    });
  });

  it('does not track when analytics is disabled', () => {
    renderHook(() =>
      useSocialFeedSessionAnalytics('social_trending', undefined, {
        enabled: false,
      }),
    );

    expect(mockTrackFeedSession).not.toHaveBeenCalled();
  });

  it('does not track an untracked feed location', () => {
    renderHook(() =>
      useSocialFeedSessionAnalytics(
        'social_following_unknown' as never,
        undefined,
      ),
    );

    expect(mockTrackFeedSession).not.toHaveBeenCalled();
  });

  it('ends the session when the app backgrounds', () => {
    renderHook(() =>
      useSocialFeedSessionAnalytics('social_trending', undefined),
    );

    act(() => {
      jest.advanceTimersByTime(3000);
      appStateListener?.('background');
    });

    expect(mockTrackFeedSession).toHaveBeenLastCalledWith(
      expect.objectContaining({
        is_session_end: true,
        session_time_in_feed: 3,
      }),
    );
  });

  it('starts a new session when the app returns to the foreground', () => {
    renderHook(() =>
      useSocialFeedSessionAnalytics('social_trending', undefined),
    );
    act(() => {
      appStateListener?.('background');
    });
    mockTrackFeedSession.mockClear();

    act(() => {
      appStateListener?.('active');
    });

    expect(mockTrackFeedSession).toHaveBeenCalledTimes(1);
    expect(mockTrackFeedSession).toHaveBeenCalledWith(
      expect.objectContaining({ is_session_end: false, scroll_count: 0 }),
    );
  });

  it('keeps the session open when the app becomes inactive', () => {
    renderHook(() =>
      useSocialFeedSessionAnalytics('social_trending', undefined),
    );
    mockTrackFeedSession.mockClear();

    act(() => {
      appStateListener?.('inactive');
    });

    expect(mockTrackFeedSession).not.toHaveBeenCalled();
  });

  it('ends the session when the feed leaves the screen', () => {
    const { rerender } = renderHook(
      ({ isActive }: { isActive: boolean }) =>
        useSocialFeedSessionAnalytics('social_trending', undefined, {
          isActive,
        }),
      { initialProps: { isActive: true } },
    );

    rerender({ isActive: false });

    expect(mockTrackFeedSession).toHaveBeenCalledTimes(2);
    expect(mockTrackFeedSession).toHaveBeenLastCalledWith(
      expect.objectContaining({ is_session_end: true }),
    );
  });
});
