import type React from 'react';
import type {
  ScrollHandlerProcessed,
  SharedValue,
} from 'react-native-reanimated';
import type { SocialFeedQuery } from '../data/socialFeedSource';
import type { SocialSurfaceLocation } from '../SocialFeedSurface';
import type { SocialFeedPageHandle, SocialV1FeedPost } from '../types';
import type { SocialEventSource } from '../../../Views/SocialLeaderboard/analytics/socialEvents';
import type { PendingPostSurface } from '../../../Views/SocialLeaderboard/pendingPosts/pendingPostsStore';
import type {
  SocialDataFetchTab,
  SocialPerformanceContext,
} from '#app/components/UI/SocialLeaderboard/socialPerformance';
import type { SocialFeedListState } from '../utils/getSocialFeedListState';
import type { SocialFeedPostShellProps } from './SocialFeedPostShell';

/** What the feed knows about a tapped post's position. */
export interface SocialFeedPositionPressContext {
  /** True when the feed was streaming socket revisions while showing the post. */
  isSnapshotLive: boolean;
}

/** A host row spliced into the list between posts. */
export interface SocialFeedInlineRow {
  /** Unique among the feed's inline rows. */
  key: string;
  /** Posts shown above this row. Past the last post, the row follows it. */
  afterIndex: number;
  render: () => React.ReactNode;
  /**
   * The feed draws the divider under this row. Set false when the row draws
   * its own, so a row that renders nothing leaves no line.
   */
  withDivider?: boolean;
}

/**
 * The query fields (`scope`, `chains`, `assetIds`, `profileId`,
 * `commentedOnly`) say which slice to load, as `SocialService:fetchFeed`
 * takes them. The component fetches it; the host does not. Memoize the arrays.
 */
interface SocialFeedBaseProps extends SocialFeedQuery {
  /** Where this feed is shown. Post events use it; the host does not track. */
  location: SocialSurfaceLocation;
  /** Entry point when it is not already implied by `location`. */
  analyticsSource?: SocialEventSource;
  /** Disables post interaction analytics for read-only profile surfaces. */
  analyticsEnabled?: boolean;
  /**
   * Shows the invented values posts still carry. Omitted keeps the outer
   * surface's choice.
   */
  showMockedFields?: boolean;
  /** Inactive tabs wait to record the screen view. Defaults to active. */
  isActive?: boolean;
  /** Optional heading above the posts. */
  title?: string;
  /**
   * Rendered below the title, scrolling with the posts. In virtualized mode it
   * can hold `SocialFeedLiveButton`.
   */
  renderHeader?: () => React.ReactNode;
  /** Keeps only matching posts, realtime ones included. Memoize it. */
  filterPost?: (post: SocialV1FeedPost) => boolean;
  /** Replaces the default empty line when the filtered feed has no posts. */
  emptyState?: React.ReactNode;
  onAuthorPress?: (post: SocialV1FeedPost) => void;
  onCopyTrade?: SocialFeedPostShellProps['onCopyTrade'];
  /** `context` is passed only by the virtualized feed. */
  onPositionPress?: (
    post: SocialV1FeedPost,
    context?: SocialFeedPositionPressContext,
  ) => void;
  /**
   * User's normalized ISO 639-1 language code. `<SocialFeed />` reads this
   * from `PreferencesController` and passes it down to comment translation UI.
   */
  userLanguage?: string;
  testID?: string;
}

export interface SocialFeedContentProps extends SocialFeedBaseProps {
  scrollMode?: 'content';
  /** Streams matching posts directly into the host scroll. */
  realtime?: boolean;
  /** Lets a host refresh the feed from its own pull-to-refresh control. */
  refreshRef?: React.Ref<SocialFeedRefreshHandle>;
  /** Lets the host react to skeleton, empty, and retry, for example padding. */
  onListStateChange?: (state: SocialFeedListState) => void;
}

export interface SocialFeedRefreshHandle {
  refresh: () => Promise<void>;
}

export interface SocialFeedVirtualizedProps extends SocialFeedBaseProps {
  scrollMode: 'virtualized';
  /**
   * Streams new posts in. Ignored for sources without a socket channel. Held
   * posts show a floating "N new posts" pill that reveals them.
   */
  realtime?: boolean;
  /** Holds new posts back; switching back to false reveals them. */
  paused?: boolean;
  /**
   * Pins the viewer's just-written posts on top, greyed out, until this feed
   * returns them (live or on a refresh) and its copy takes their place.
   */
  pendingPostsSurface?: PendingPostSurface;
  /**
   * Reorders the loaded posts, ties keeping the feed's order. Omitted keeps
   * the feed's newest-first order. Memoize it.
   */
  comparePosts?: (left: SocialV1FeedPost, right: SocialV1FeedPost) => number;
  /**
   * Host rows between posts, hidden while the first page loads. With no
   * posts they follow the empty state. Memoize the array.
   */
  inlineRows?: readonly SocialFeedInlineRow[];
  /**
   * Runs before the feed refetches a pull-to-refresh, so the host can drop a
   * stale service cache before the new pages are requested.
   */
  prepareRefresh?: () => void | Promise<void>;
  /** Called when the user pulls to refresh, for host analytics. */
  onRefresh?: () => void | Promise<void>;
  /** Lets the host hide chrome that only belongs above posts. */
  onListStateChange?: (state: SocialFeedListState) => void;
  /** Social V1 tab traces: the initial fetch and the first content. */
  performance?: Readonly<{
    tab: SocialDataFetchTab;
    context: SocialPerformanceContext;
  }>;
  /**
   * Turns the feed off without unmounting it: no fetching, no rows. A host
   * that embeds the list as its screen scroller sets this while the feed's
   * own tab is not showing. Defaults to on.
   */
  enabled?: boolean;
  /** Where the pull-to-refresh spinner starts, for hosts with a fixed header. */
  refreshProgressViewOffset?: number;
  /** Top padding for the list content, for hosts with a floating header. */
  contentTopInset?: number;
  /** Extra top gap between the header and first visible list item (e.g. header `pt-4`) so the Fox indicator centers across the full gap. */
  indicatorBottomInset?: number;
  /** Top offset for the floating new-posts pill, below a fixed header. */
  pendingPostsTopOffset?: number | SharedValue<number>;
  /** Host scroll handler, composed with the feed's own. */
  onScroll?: ScrollHandlerProcessed;
  pageRef?: React.Ref<SocialFeedPageHandle>;
  scrollTestID?: string;
}

export type SocialFeedProps =
  | SocialFeedContentProps
  | SocialFeedVirtualizedProps;
