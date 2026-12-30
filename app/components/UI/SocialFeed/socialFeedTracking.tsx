import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState } from 'react-native';
import {
  SocialEvent,
  useSocialAnalytics,
  useSocialFeedInteractions,
  useSocialInteraction,
  useSocialScreenAnalytics,
} from '../../Views/SocialLeaderboard/analytics';
import type {
  SocialBlockedHandler,
  SocialBlockedReason,
  SocialCopyTradeAnalyticsProperties,
  SocialEventSource,
  SocialFeedSessionProperties,
  SocialPositionAnalyticsProperties,
  SocialScreenName,
  SocialTabName,
} from '../../Views/SocialLeaderboard/analytics/socialEvents';
import type { SocialSurfaceLocation } from './SocialFeedSurface';
import {
  createSocialFeedSession,
  type SocialFeedSession,
} from './utils/socialFeedSession';

const { Interaction, Screen, Source, Tab } = SocialEvent;

interface FeedTarget {
  screen: SocialScreenName;
  tab?: SocialTabName;
  source?: SocialEventSource;
  /** The feed query is this screen, so it decides the screen-view outcome. */
  view?: boolean;
}

/** Surfaces whose posts emit Social events. Anything else stays silent. */
const FEED_TRACKING: Partial<Record<SocialSurfaceLocation, FeedTarget>> = {
  social_trending: { screen: Screen.TRENDING, tab: Tab.TRENDING, view: true },
  social_following: { screen: Screen.FOLLOWING, tab: Tab.FOLLOWING },
  social_live: { screen: Screen.LIVE_TRADES, tab: Tab.LIVE_TRADES, view: true },
  my_profile: { screen: Screen.MY_PROFILE },
  trader_profile: { screen: Screen.TRADER_PROFILE },
  token_details: {
    screen: Screen.TOKEN_DETAILS_FEED,
    source: Source.TOKEN_DETAILS_FEED,
  },
  perps_home: { screen: Screen.TRENDING, source: Source.PERPS_HOME },
  perps_market_details: {
    screen: Screen.TRENDING,
    source: Source.PERP_ASSET_SCREEN,
  },
};

export const socialFeedTracksLocation = (
  location?: SocialSurfaceLocation,
): boolean => location != null && FEED_TRACKING[location] != null;

/** The screen a feed location reports its interactions from, if it tracks. */
export const socialFeedScreenFor = (
  location?: SocialSurfaceLocation,
): SocialScreenName | undefined =>
  location != null ? FEED_TRACKING[location]?.screen : undefined;

interface SocialFeedTracking {
  onCopyTradeInteraction?: (
    position: SocialCopyTradeAnalyticsProperties,
  ) => void;
  onCopyTradeBlocked?: (
    position: SocialPositionAnalyticsProperties,
    reason: SocialBlockedReason,
  ) => void;
  onActionBlocked?: SocialBlockedHandler;
  onReactionInteraction?: (
    action: 'added' | 'removed',
    emotion: string,
    subject?: { post_id?: string; author_trader_id?: string },
  ) => void;
  onReactionPickerOpened?: () => void;
  onAuthorTap?: (position: SocialPositionAnalyticsProperties) => void;
  onPositionTap?: (position: SocialPositionAnalyticsProperties) => void;
}

const EMPTY: SocialFeedTracking = {};
const Context = createContext<SocialFeedTracking>(EMPTY);

/**
 * One analytics subscription for a feed. Posts read it; hosts do not.
 * `source` overrides the origin implied by `location`.
 */
export const SocialFeedTrackingProvider: React.FC<{
  location: SocialSurfaceLocation;
  source?: SocialEventSource;
  enabled?: boolean;
  children: React.ReactNode;
}> = ({ location, source, enabled = true, children }) => {
  const mapped = FEED_TRACKING[location];
  const context = { source: source ?? mapped?.source, tab_name: mapped?.tab };
  const active = enabled && Boolean(mapped);
  const interactions = useSocialFeedInteractions(
    mapped?.screen ?? Screen.TRENDING,
    context,
    active,
  );
  const track = useSocialInteraction(
    mapped?.screen ?? Screen.TRENDING,
    context,
    active,
  );
  const value = useMemo<SocialFeedTracking>(
    () =>
      active
        ? {
            ...interactions,
            onAuthorTap: ({ trader_address, trader_username }) =>
              track(Interaction.TAP, {
                ...(trader_address ? { trader_address } : {}),
                ...(trader_username ? { trader_username } : {}),
              }),
          }
        : EMPTY,
    [active, interactions, track],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
};

export const useSocialFeedTracking = (): SocialFeedTracking =>
  useContext(Context);

/**
 * False while the app is backgrounded. `inactive` (iOS Control Center,
 * notification pull-down, app switcher) keeps the session open, and a null
 * state (not read yet) counts as foreground since the feed is on screen.
 */
const useIsAppInForeground = (): boolean => {
  const [appState, setAppState] = useState<string | null>(
    AppState.currentState,
  );
  useEffect(() => {
    const subscription = AppState.addEventListener('change', setAppState);
    return () => subscription.remove();
  }, []);
  return appState !== 'background';
};

/**
 * Feed session for `Social Feed Viewed`. A session runs while the feed is
 * open and the app is active. It starts on open and ends when the feed
 * leaves the screen, the app backgrounds, or the host unmounts.
 */
export const useSocialFeedSessionAnalytics = (
  location: SocialSurfaceLocation,
  source: SocialEventSource | undefined,
  {
    enabled = true,
    isActive = true,
  }: { enabled?: boolean; isActive?: boolean } = {},
): { recordScroll: () => void } => {
  const mapped = FEED_TRACKING[location];
  const { trackFeedSession } = useSocialAnalytics();
  const isAppInForeground = useIsAppInForeground();
  const sessionRef = useRef<SocialFeedSession | null>(null);
  // Read at send time so an analytics identity change does not end the session.
  const trackRef = useRef(trackFeedSession);
  trackRef.current = trackFeedSession;

  const screenName = mapped?.screen;
  const tabName = mapped?.tab;
  const resolvedSource = source ?? mapped?.source;
  const isOpen =
    enabled && Boolean(screenName) && isActive && isAppInForeground;

  useEffect(() => {
    if (!isOpen || !screenName) {
      return undefined;
    }
    const session = createSocialFeedSession();
    sessionRef.current = session;
    const context: Pick<
      SocialFeedSessionProperties,
      'screen_name' | 'tab_name' | 'source'
    > = {
      screen_name: screenName,
      ...(tabName ? { tab_name: tabName } : {}),
      ...(resolvedSource ? { source: resolvedSource } : {}),
    };
    trackRef.current({ ...context, ...session.snapshot(false) });
    return () => {
      sessionRef.current = null;
      trackRef.current({ ...context, ...session.snapshot(true) });
    };
  }, [isOpen, resolvedSource, screenName, tabName]);

  const recordScroll = useCallback(() => {
    sessionRef.current?.recordScroll();
  }, []);

  return { recordScroll };
};

/** Screen view for a feed that is the screen. Other surfaces no-op. */
export const useSocialFeedScreenView = (
  location: SocialSurfaceLocation,
  source: SocialEventSource | undefined,
  state: [boolean, boolean, boolean],
  isActive = true,
) => {
  const mapped = FEED_TRACKING[location];
  useSocialScreenAnalytics(mapped?.screen ?? Screen.TRENDING, {
    tabName: mapped?.tab,
    source: source ?? mapped?.source,
    state: mapped?.view ? state : undefined,
    isActive: Boolean(mapped?.view) && isActive,
  });
};
