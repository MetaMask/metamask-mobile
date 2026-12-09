import React from 'react';
import { act, fireEvent, screen } from '@testing-library/react-native';
import renderWithProvider from '../../../../util/test/renderWithProvider';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import Routes from '../../../../constants/navigation/Routes';
import SocialV0View from './SocialV0View';
import { SocialV0ViewSelectorsIDs } from './SocialV0View.testIds';
import { SCROLLABLE_SCREEN_SAFE_AREA_EDGES } from '../shared/scrollableScreenSafeArea';
import { expectHeaderIncludesTopInset } from '../shared/scrollableScreenSafeArea.testUtils';

const mockPlaySelection = jest.fn().mockResolvedValue(undefined);
const mockTrack = jest.fn();
const mockGoBack = jest.fn();
const mockNavigate = jest.fn();
const mockCanGoBack = jest.fn(() => true);

let mockRouteName = 'SocialV0View';
const mockOpenSystemSettings = jest.fn();
const mockHasNotificationPreferences = jest.fn(() => false);
let mockRouteParams: {
  showNotificationsBanner?: boolean;
  landingTab?: 'leaderboard' | 'feed';
  landingFeedAudience?: 'all' | 'following';
} = {};

// TSA-1042 landing A/B test. The landing itself is driven by the route params
// the entry point sends; this mock lets the tests assert the exposure gate.
const mockUseABTest = jest.fn();
jest.mock('../../../../hooks/useABTest', () => ({
  useABTest: (...args: unknown[]) => {
    mockUseABTest(...args);
    return { variant: undefined, variantName: 'control', isActive: false };
  },
}));

jest.mock('../analytics', () => {
  const actual = jest.requireActual('../analytics');
  return {
    ...actual,
    useSocialLeaderboardAnalytics: () => ({ track: mockTrack }),
  };
});

jest.mock('react-native-pager-view', () => {
  const ReactActual = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  const MockPagerView = ReactActual.forwardRef(
    (
      props: {
        children?: React.ReactNode;
        onPageSelected?: (e: { nativeEvent: { position: number } }) => void;
        testID?: string;
      },
      _ref: React.Ref<unknown>,
    ) => (
      <View testID={props.testID} onPageSelected={props.onPageSelected}>
        {props.children}
      </View>
    ),
  );
  MockPagerView.displayName = 'MockPagerView';
  return { __esModule: true, default: MockPagerView };
});

jest.mock('../../../../util/haptics', () => ({
  playSelection: () => mockPlaySelection(),
}));

jest.mock(
  '../../../../util/notifications/services/NotificationService',
  () => ({
    __esModule: true,
    default: { openSystemSettings: () => mockOpenSystemSettings() },
  }),
);

jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  let navigation:
    | { goBack: jest.Mock; navigate: jest.Mock; canGoBack: jest.Mock }
    | undefined;
  return {
    ...actual,
    useNavigation: () => {
      if (!navigation) {
        navigation = {
          goBack: mockGoBack,
          navigate: mockNavigate,
          canGoBack: mockCanGoBack,
        };
      }
      return navigation;
    },
    useRoute: () => ({ params: mockRouteParams, name: mockRouteName }),
  };
});

jest.mock('../../../../../locales/i18n', () => ({
  strings: (key: string) => key,
}));

jest.mock(
  '../../Settings/NotificationsSettings/hooks/useNotificationStoragePreferences',
  () => ({
    useNotificationStoragePreferences: () => ({
      hasNotificationPreferences: mockHasNotificationPreferences(),
      isLoading: false,
    }),
  }),
);

const mockUsePrefetchTraderFeeds = jest.fn();
jest.mock('../FeedView/hooks/usePrefetchTraderFeeds', () => ({
  usePrefetchTraderFeeds: (enabled?: boolean) =>
    mockUsePrefetchTraderFeeds(enabled),
}));

let mockSettleLeaderboardOnMount = false;

jest.mock('../TopTradersView', () => {
  const ReactActual = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({
      isActive,
      onVisibleLeaderboardSettled,
    }: {
      isActive?: boolean;
      onVisibleLeaderboardSettled?: () => void;
    }) => {
      ReactActual.useEffect(() => {
        if (mockSettleLeaderboardOnMount) {
          onVisibleLeaderboardSettled?.();
        }
      }, [onVisibleLeaderboardSettled]);
      return (
        <View
          testID="mock-top-traders"
          accessibilityState={{ selected: isActive === true }}
        />
      );
    },
  };
});

let mockHasSpotItem = true;
let mockOnSpotAvailabilityChange: ((hasSpotItem: boolean) => void) | undefined;
let mockDeferBuyActionRef = false;
let mockAttachBuyActionRef: (() => void) | null = null;

const setMockHasSpotItem = (hasSpotItem: boolean) => {
  mockHasSpotItem = hasSpotItem;
  mockOnSpotAvailabilityChange?.(hasSpotItem);
};

jest.mock('../FeedView', () => {
  const ReactActual = jest.requireActual('react');
  const { View, Pressable } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({
      isActive,
      initialAudience,
      onQuickBuy,
      onSpotAvailabilityChange,
    }: {
      isActive?: boolean;
      initialAudience?: 'all' | 'following';
      onQuickBuy?: (target: { tokenSymbol: string }) => void;
      onSpotAvailabilityChange?: (hasSpotItem: boolean) => void;
    }) => {
      ReactActual.useEffect(() => {
        mockOnSpotAvailabilityChange = onSpotAvailabilityChange;
        onSpotAvailabilityChange?.(mockHasSpotItem);
      }, [onSpotAvailabilityChange]);
      return (
        <View
          testID="mock-feed"
          initialAudience={initialAudience}
          accessibilityState={{ selected: isActive === true }}
        >
          <Pressable
            testID="mock-feed-quick-buy-trigger"
            onPress={() => onQuickBuy?.({ tokenSymbol: 'PEPE' })}
          />
        </View>
      );
    },
  };
});

const mockBuyActionOpen = jest.fn();
jest.mock('../FeedView/components/FeedSpotBuyAction', () => {
  const ReactActual = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ReactActual.forwardRef(
      ({ isActive }: { isActive?: boolean }, ref: React.Ref<unknown>) => {
        const [isRefAttached, setIsRefAttached] = ReactActual.useState(
          !mockDeferBuyActionRef,
        );

        mockAttachBuyActionRef = () => setIsRefAttached(true);

        ReactActual.useImperativeHandle(
          ref,
          () => (isRefAttached ? { open: mockBuyActionOpen } : null),
          [isRefAttached],
        );

        return (
          <View
            testID="mock-spot-buy-action"
            accessibilityState={{ selected: isActive === true }}
          />
        );
      },
    ),
  };
});

const mockUseScreenTransitionComplete = jest.fn(() => true);
jest.mock('../../../hooks/useScreenTransitionComplete', () => ({
  __esModule: true,
  default: () => mockUseScreenTransitionComplete(),
  useScreenTransitionComplete: () => mockUseScreenTransitionComplete(),
}));

describe('SocialV0View', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseScreenTransitionComplete.mockReturnValue(true);
    mockHasSpotItem = true;
    mockDeferBuyActionRef = false;
    mockAttachBuyActionRef = null;
    mockOnSpotAvailabilityChange = undefined;
    mockHasNotificationPreferences.mockReturnValue(false);
    mockRouteParams = {};
    mockSettleLeaderboardOnMount = false;
  });

  it('renders the header, tabs, and both pages', () => {
    renderWithProvider(<SocialV0View />);

    expect(
      screen.getByTestId(SocialV0ViewSelectorsIDs.CONTAINER),
    ).toBeOnTheScreen();
    expect(screen.getByTestId(SocialV0ViewSelectorsIDs.TABS)).toBeOnTheScreen();
    expect(
      screen.getByTestId(SocialV0ViewSelectorsIDs.TITLE),
    ).toBeOnTheScreen();
    expect(screen.getByTestId('mock-top-traders')).toBeOnTheScreen();
    expect(screen.getByTestId('mock-feed')).toBeOnTheScreen();
  });

  it('holds both pages back until the opening transition completes', () => {
    mockUseScreenTransitionComplete.mockReturnValue(false);

    renderWithProvider(<SocialV0View />);

    expect(screen.getByTestId(SocialV0ViewSelectorsIDs.TABS)).toBeOnTheScreen();
    expect(screen.queryByTestId('mock-top-traders')).toBeNull();
    expect(screen.queryByTestId('mock-feed')).toBeNull();
  });

  it('does not hold the pages back on a tab root, which has no transition', () => {
    mockUseScreenTransitionComplete.mockReturnValue(false);
    mockRouteName = Routes.SOCIAL.TAB;

    renderWithProvider(<SocialV0View />);

    expect(screen.getByTestId('mock-top-traders')).toBeOnTheScreen();
    mockRouteName = 'SocialV0View';
  });

  describe('safe area layout', () => {
    it('excludes bottom safe area so the scroll list extends to the screen edge', () => {
      renderWithProvider(<SocialV0View />);

      expect(
        screen.getByTestId(SocialV0ViewSelectorsIDs.CONTAINER).props.edges,
      ).toEqual(SCROLLABLE_SCREEN_SAFE_AREA_EDGES);
    });

    it('keeps the top inset on the header to prevent layout shift on push', () => {
      renderWithProvider(<SocialV0View />);

      expectHeaderIncludesTopInset(
        screen.getByTestId(SocialV0ViewSelectorsIDs.HEADER),
      );
    });
  });

  it('renders the tabbed screen title from the homepage Top Traders i18n key', () => {
    renderWithProvider(<SocialV0View />);

    expect(
      screen.getByTestId(SocialV0ViewSelectorsIDs.TITLE),
    ).toHaveTextContent('homepage.sections.top_traders');
    expect(
      screen.getByTestId(SocialV0ViewSelectorsIDs.HEADER_TITLE),
    ).toHaveTextContent('homepage.sections.top_traders');
  });

  it('calls goBack when the back button is pressed', () => {
    renderWithProvider(<SocialV0View />);

    fireEvent.press(screen.getByTestId(SocialV0ViewSelectorsIDs.BACK_BUTTON));

    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  describe('as a tab root rather than a pushed screen', () => {
    beforeEach(() => {
      mockRouteName = Routes.SOCIAL.TAB;
    });
    afterEach(() => {
      mockRouteName = 'SocialV0View';
    });

    it('renders the surface title and notification bell, with no back button', () => {
      renderWithProvider(<SocialV0View />);

      expect(
        screen.getByTestId(SocialV0ViewSelectorsIDs.HEADER_TITLE),
      ).toHaveTextContent('homepage.sections.top_traders');
      expect(
        screen.getByTestId(SocialV0ViewSelectorsIDs.NOTIFICATION_BUTTON),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(SocialV0ViewSelectorsIDs.BACK_BUTTON),
      ).not.toBeOnTheScreen();
    });

    it('opens notification settings from the bell, same as the pushed screen', () => {
      mockHasNotificationPreferences.mockReturnValue(false);

      renderWithProvider(<SocialV0View />);
      fireEvent.press(
        screen.getByTestId(SocialV0ViewSelectorsIDs.NOTIFICATION_BUTTON),
      );

      expect(mockNavigate).toHaveBeenCalledWith(Routes.SETTINGS_VIEW, {
        screen: Routes.SETTINGS.NOTIFICATIONS,
      });
    });

    it('drops the in-content title so it is not shown twice', () => {
      renderWithProvider(<SocialV0View />);

      expect(
        screen.queryByTestId(SocialV0ViewSelectorsIDs.TITLE),
      ).not.toBeOnTheScreen();
    });

    it('still renders the tabs and both pages', () => {
      renderWithProvider(<SocialV0View />);

      for (const present of [
        SocialV0ViewSelectorsIDs.TABS,
        SocialV0ViewSelectorsIDs.LEADERBOARD_PAGE,
        SocialV0ViewSelectorsIDs.FEED_PAGE,
      ]) {
        expect(screen.getByTestId(present)).toBeOnTheScreen();
      }
    });
  });

  it('navigates to the socialAI notification settings section when the bell is pressed and preferences exist', () => {
    mockHasNotificationPreferences.mockReturnValue(true);

    renderWithProvider(<SocialV0View />);
    fireEvent.press(
      screen.getByTestId(SocialV0ViewSelectorsIDs.NOTIFICATION_BUTTON),
    );

    expect(mockNavigate).toHaveBeenCalledWith(Routes.SETTINGS_VIEW, {
      screen: Routes.SETTINGS.NOTIFICATION_SETTINGS_SECTION,
      params: {
        type: 'socialAI',
        title: 'app_settings.notifications_opts.social_ai_title',
        description: 'app_settings.notifications_opts.social_ai_desc',
      },
    });
  });

  it('navigates to notification settings when the bell is pressed and preferences do not exist yet', () => {
    mockHasNotificationPreferences.mockReturnValue(false);

    renderWithProvider(<SocialV0View />);
    fireEvent.press(
      screen.getByTestId(SocialV0ViewSelectorsIDs.NOTIFICATION_BUTTON),
    );

    expect(mockNavigate).toHaveBeenCalledWith(Routes.SETTINGS_VIEW, {
      screen: Routes.SETTINGS.NOTIFICATIONS,
    });
  });

  describe('notifications nudge banner', () => {
    it('is hidden by default when the route param is unset', () => {
      renderWithProvider(<SocialV0View />);

      expect(
        screen.queryByTestId(SocialV0ViewSelectorsIDs.NOTIFICATIONS_BANNER),
      ).toBeNull();
    });

    it('renders when the showNotificationsBanner route param is set', () => {
      mockRouteParams = { showNotificationsBanner: true };

      renderWithProvider(<SocialV0View />);

      expect(
        screen.getByTestId(SocialV0ViewSelectorsIDs.NOTIFICATIONS_BANNER),
      ).toBeOnTheScreen();
    });

    it('opens system settings and dismisses when the CTA is pressed', () => {
      mockRouteParams = { showNotificationsBanner: true };

      renderWithProvider(<SocialV0View />);
      fireEvent.press(
        screen.getByText(
          'social_leaderboard.top_traders_view.notifications_banner.open_settings',
        ),
      );

      expect(mockOpenSystemSettings).toHaveBeenCalledTimes(1);
      expect(
        screen.queryByTestId(SocialV0ViewSelectorsIDs.NOTIFICATIONS_BANNER),
      ).toBeNull();
    });

    it('dismisses when the close button is pressed', () => {
      mockRouteParams = { showNotificationsBanner: true };

      renderWithProvider(<SocialV0View />);
      fireEvent.press(screen.getByLabelText('Close banner'));

      expect(mockOpenSystemSettings).not.toHaveBeenCalled();
      expect(
        screen.queryByTestId(SocialV0ViewSelectorsIDs.NOTIFICATIONS_BANNER),
      ).toBeNull();
    });

    it('auto-dismisses after the timeout window', () => {
      jest.useFakeTimers();
      try {
        mockRouteParams = { showNotificationsBanner: true };
        renderWithProvider(<SocialV0View />);

        expect(
          screen.getByTestId(SocialV0ViewSelectorsIDs.NOTIFICATIONS_BANNER),
        ).toBeOnTheScreen();

        act(() => {
          jest.advanceTimersByTime(20000);
        });

        expect(
          screen.queryByTestId(SocialV0ViewSelectorsIDs.NOTIFICATIONS_BANNER),
        ).toBeNull();
      } finally {
        jest.useRealTimers();
      }
    });
  });

  it('plays a selection haptic when switching to a different tab', () => {
    renderWithProvider(<SocialV0View />);

    fireEvent.press(
      screen.getByTestId(`${SocialV0ViewSelectorsIDs.TABS}-tab-1`),
    );

    expect(mockPlaySelection).toHaveBeenCalledTimes(1);
  });

  it('does not play a haptic when pressing the already-active tab', () => {
    renderWithProvider(<SocialV0View />);

    fireEvent.press(
      screen.getByTestId(`${SocialV0ViewSelectorsIDs.TABS}-tab-0`),
    );

    expect(mockPlaySelection).not.toHaveBeenCalled();
  });

  it('passes isActive=false to FeedView while the leaderboard tab is selected', () => {
    renderWithProvider(<SocialV0View />);

    expect(
      screen.getByTestId('mock-feed').props.accessibilityState?.selected,
    ).toBe(false);
  });

  it('passes isActive=true to FeedView when the feed tab is selected', () => {
    renderWithProvider(<SocialV0View />);

    fireEvent.press(
      screen.getByTestId(`${SocialV0ViewSelectorsIDs.TABS}-tab-1`),
    );

    expect(
      screen.getByTestId('mock-feed').props.accessibilityState?.selected,
    ).toBe(true);
  });

  it.each(['leaderboard', 'feed'] as const)(
    'activates the leaderboard only while selected with a %s landing tab',
    (landingTab) => {
      mockRouteParams = { landingTab };
      renderWithProvider(<SocialV0View />);
      const pager = screen.getByTestId(SocialV0ViewSelectorsIDs.PAGER);
      const isLeaderboardLanding = landingTab === 'leaderboard';

      expect(
        screen.getByTestId('mock-top-traders').props.accessibilityState
          ?.selected,
      ).toBe(isLeaderboardLanding);

      act(() => {
        pager.props.onPageSelected({ nativeEvent: { position: 1 } });
      });

      expect(
        screen.getByTestId('mock-top-traders').props.accessibilityState
          ?.selected,
      ).toBe(!isLeaderboardLanding);
    },
  );

  describe('landing tab (TSA-1042 A/B test)', () => {
    it('lands on the leaderboard when no landing tab is requested', () => {
      renderWithProvider(<SocialV0View />);

      expect(
        screen.getByTestId('mock-feed').props.accessibilityState?.selected,
      ).toBe(false);
      expect(
        screen.getByTestId('mock-feed').props.initialAudience,
      ).toBeUndefined();
    });

    it('lands on the feed with the requested audience when the entry point asks for it', () => {
      mockRouteParams = { landingTab: 'feed', landingFeedAudience: 'all' };

      renderWithProvider(<SocialV0View />);

      expect(
        screen.getByTestId('mock-feed').props.accessibilityState?.selected,
      ).toBe(true);
      expect(screen.getByTestId('mock-feed').props.initialAudience).toBe('all');
    });

    it('lands on the leaderboard when the entry point requests the leaderboard', () => {
      mockRouteParams = { landingTab: 'leaderboard' };

      renderWithProvider(<SocialV0View />);

      expect(
        screen.getByTestId('mock-feed').props.accessibilityState?.selected,
      ).toBe(false);
    });

    it('keeps Leaderboard as the leftmost tab by default', () => {
      renderWithProvider(<SocialV0View />);

      expect(
        screen.getByTestId(`${SocialV0ViewSelectorsIDs.TABS}-tab-0-label`),
      ).toHaveTextContent('social_leaderboard.feed.tabs.leaderboard');
      expect(
        screen.getByTestId(`${SocialV0ViewSelectorsIDs.TABS}-tab-1-label`),
      ).toHaveTextContent('social_leaderboard.feed.tabs.feed');
    });

    it('moves Feed to the leftmost tab when the feed is the landing tab', () => {
      mockRouteParams = { landingTab: 'feed', landingFeedAudience: 'all' };

      renderWithProvider(<SocialV0View />);

      expect(
        screen.getByTestId(`${SocialV0ViewSelectorsIDs.TABS}-tab-0-label`),
      ).toHaveTextContent('social_leaderboard.feed.tabs.feed');
      expect(
        screen.getByTestId(`${SocialV0ViewSelectorsIDs.TABS}-tab-1-label`),
      ).toHaveTextContent('social_leaderboard.feed.tabs.leaderboard');
    });

    it('deactivates the feed when the second tab is selected in a feed-first order', () => {
      mockRouteParams = { landingTab: 'feed', landingFeedAudience: 'all' };
      renderWithProvider(<SocialV0View />);

      fireEvent.press(
        screen.getByTestId(`${SocialV0ViewSelectorsIDs.TABS}-tab-1`),
      );

      expect(
        screen.getByTestId('mock-feed').props.accessibilityState?.selected,
      ).toBe(false);
      expect(mockTrack).toHaveBeenCalledWith(
        MetaMetricsEvents.SOCIAL_FOLLOW_TRADING_INTERACTION,
        expect.objectContaining({
          interaction_type: 'tab_changed',
          tab: 'tab_leaderboard',
        }),
      );
    });

    it('tracks exposure only for entry points that carry a landing tab', () => {
      mockRouteParams = { landingTab: 'leaderboard' };
      renderWithProvider(<SocialV0View />);

      expect(mockUseABTest).toHaveBeenCalledWith(
        'socialAiTSA1042AbtestLeaderboardLandingFeed',
        expect.anything(),
        expect.objectContaining({ trackExposure: true }),
      );
    });

    it('does not track exposure for entry points without a landing tab', () => {
      renderWithProvider(<SocialV0View />);

      expect(mockUseABTest).toHaveBeenCalledWith(
        'socialAiTSA1042AbtestLeaderboardLandingFeed',
        expect.anything(),
        expect.objectContaining({ trackExposure: false }),
      );
    });

    it('emits TSA-1122 exposure on the legacy Follow Trading home', () => {
      renderWithProvider(<SocialV0View />);

      expect(mockUseABTest).toHaveBeenCalledWith(
        'socialAiTSA1122AbtestSocialBundleV1',
        expect.anything(),
        expect.objectContaining({
          experimentName: 'Social V1',
          trackExposure: true,
        }),
      );
    });
  });

  it('holds feed prefetch back until the visible leaderboard query settles', () => {
    renderWithProvider(<SocialV0View />);

    expect(mockUsePrefetchTraderFeeds).toHaveBeenCalledWith(false);
    expect(mockUsePrefetchTraderFeeds).not.toHaveBeenCalledWith(true);
  });

  it('enables feed prefetch after the visible leaderboard query settles', () => {
    mockSettleLeaderboardOnMount = true;

    renderWithProvider(<SocialV0View />);

    expect(mockUsePrefetchTraderFeeds).toHaveBeenCalledWith(true);
  });

  it('mounts the spot Buy orchestrator (outside the pager) when the feed offers a spot Buy', () => {
    renderWithProvider(<SocialV0View />);

    expect(screen.getByTestId('mock-spot-buy-action')).toBeOnTheScreen();
  });

  it('does not mount the spot Buy orchestrator when the feed has no spot rows', () => {
    mockHasSpotItem = false;

    renderWithProvider(<SocialV0View />);

    expect(screen.queryByTestId('mock-spot-buy-action')).not.toBeOnTheScreen();
  });

  it('buffers a feed spot Buy until the orchestrator mounts', () => {
    mockHasSpotItem = false;

    renderWithProvider(<SocialV0View />);

    expect(screen.queryByTestId('mock-spot-buy-action')).not.toBeOnTheScreen();

    fireEvent.press(screen.getByTestId('mock-feed-quick-buy-trigger'));

    expect(screen.getByTestId('mock-spot-buy-action')).toBeOnTheScreen();
    expect(mockBuyActionOpen).toHaveBeenCalledWith({ tokenSymbol: 'PEPE' });
  });

  it('routes a feed spot Buy request to the buy action orchestrator', () => {
    renderWithProvider(<SocialV0View />);

    fireEvent.press(screen.getByTestId('mock-feed-quick-buy-trigger'));

    expect(mockBuyActionOpen).toHaveBeenCalledWith({ tokenSymbol: 'PEPE' });
  });

  it('flushes a buffered buy when the orchestrator ref attaches after mount', () => {
    mockDeferBuyActionRef = true;
    mockHasSpotItem = false;

    renderWithProvider(<SocialV0View />);

    fireEvent.press(screen.getByTestId('mock-feed-quick-buy-trigger'));

    expect(mockBuyActionOpen).not.toHaveBeenCalled();

    act(() => {
      mockAttachBuyActionRef?.();
    });

    expect(mockBuyActionOpen).toHaveBeenCalledWith({ tokenSymbol: 'PEPE' });
  });

  it('discards a buffered buy when spot availability goes false before flush', () => {
    mockDeferBuyActionRef = true;
    mockHasSpotItem = false;

    renderWithProvider(<SocialV0View />);

    fireEvent.press(screen.getByTestId('mock-feed-quick-buy-trigger'));
    expect(mockBuyActionOpen).not.toHaveBeenCalled();

    act(() => {
      setMockHasSpotItem(false);
    });
    mockBuyActionOpen.mockClear();

    act(() => {
      setMockHasSpotItem(true);
      mockAttachBuyActionRef?.();
    });

    expect(mockBuyActionOpen).not.toHaveBeenCalled();
  });

  it('tracks tab changes via Follow Trading Interaction when a different tab is pressed', () => {
    renderWithProvider(<SocialV0View />);

    fireEvent.press(
      screen.getByTestId(`${SocialV0ViewSelectorsIDs.TABS}-tab-1`),
    );

    expect(mockTrack).toHaveBeenCalledWith(
      MetaMetricsEvents.SOCIAL_FOLLOW_TRADING_INTERACTION,
      {
        interaction_type: 'tab_changed',
        tab: 'tab_feed',
        tab_change_method: 'tap',
      },
    );
  });

  it('tracks swipe tab changes via Follow Trading Interaction', () => {
    renderWithProvider(<SocialV0View />);

    fireEvent.press(
      screen.getByTestId(`${SocialV0ViewSelectorsIDs.TABS}-tab-1`),
    );
    mockTrack.mockClear();

    const pager = screen.getByTestId(SocialV0ViewSelectorsIDs.PAGER);
    act(() => {
      pager.props.onPageSelected({ nativeEvent: { position: 0 } });
    });

    expect(mockTrack).toHaveBeenCalledWith(
      MetaMetricsEvents.SOCIAL_FOLLOW_TRADING_INTERACTION,
      {
        interaction_type: 'tab_changed',
        tab: 'tab_leaderboard',
        tab_change_method: 'swipe',
      },
    );
  });

  it('does not mislabel a swipe as tap after tapping the already-active tab', () => {
    renderWithProvider(<SocialV0View />);

    fireEvent.press(
      screen.getByTestId(`${SocialV0ViewSelectorsIDs.TABS}-tab-0`),
    );
    expect(mockTrack).not.toHaveBeenCalled();
    mockTrack.mockClear();

    const pager = screen.getByTestId(SocialV0ViewSelectorsIDs.PAGER);
    act(() => {
      pager.props.onPageSelected({ nativeEvent: { position: 1 } });
    });

    expect(mockTrack).toHaveBeenCalledWith(
      MetaMetricsEvents.SOCIAL_FOLLOW_TRADING_INTERACTION,
      {
        interaction_type: 'tab_changed',
        tab: 'tab_feed',
        tab_change_method: 'swipe',
      },
    );
  });
});
