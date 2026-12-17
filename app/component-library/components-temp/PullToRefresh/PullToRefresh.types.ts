import type React from 'react';
import type {
  NativeScrollEvent,
  NativeSyntheticEvent,
  RefreshControlProps,
  ScrollView,
  ScrollViewProps,
} from 'react-native';
import type { useRiveFile } from '@rive-app/react-native';
import type { SharedValue } from 'react-native-reanimated';

export type RefreshHandler = () => void | Promise<void>;
export type PullToRefreshRiveSource = Parameters<typeof useRiveFile>[0];

export interface PullToRefreshScrollProps {
  /**
   * Scroll handler that tracks scroll offset on the JS thread.
   * Omitted when an external `scrollY` shared value is provided so callers can
   * keep their own Reanimated `useAnimatedScrollHandler`.
   */
  onScroll?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  /**
   * Frame-rate scroll event throttle (`16`ms) paired with `onScroll` so iOS
   * updates `scrollY` continuously during a drag back to the top instead of
   * waiting for scroll end (enabling single-gesture scroll-to-top + pull-to-refresh).
   * Omitted when an external `scrollY` shared value is provided.
   */
  scrollEventThrottle?: number;
  bounces?: boolean;
  overScrollMode?: ScrollViewProps['overScrollMode'];
  accessibilityActions?: ScrollViewProps['accessibilityActions'];
  accessibilityState?: ScrollViewProps['accessibilityState'];
  onAccessibilityAction?: ScrollViewProps['onAccessibilityAction'];
}

export interface PullToRefreshRenderProps {
  /** Props to spread onto the underlying scrollable (`ScrollView`, `FlashList`, `FlatList`, `SectionList`). */
  scrollProps: PullToRefreshScrollProps;
  /**
   * Native `<RefreshControl>` kept mounted to preserve the scroll subtree.
   * Its `enabled` prop indicates whether the native fallback handles pulls.
   */
  refreshControl: React.ReactElement<RefreshControlProps> | undefined;
  /** Whether the custom Rive pull-to-refresh gesture is currently active. */
  isCustomGestureActive: boolean;
  /**
   * Referentially stable `renderScrollComponent` callback that renders a
   * `forwardRef` `ScrollView` wrapped in a `Gesture.Native()` detector linked
   * simultaneously with the pull pan gesture. With an external `scrollY`, it
   * uses `Animated.ScrollView` so the caller can supply a scroll worklet.
   * Attaching `Gesture.Native()` directly to the inner `ScrollView` (instead of
   * a wrapper `ReactViewGroup` like FlashList v2's `CompatView`) lets both iOS
   * `UIScrollView` and Android `ReactScrollView` (`ScrollViewHook`) scroll back
   * to the top and transition into pull-to-refresh in a single continuous drag
   * without cancelling the pull pan gesture.
   * Kept as a function (not a bare `forwardRef` object) so both `FlashList` v2
   * (which wraps function renderers in `forwardRef` and passes `ref` in props)
   * and `FlatList` / `VirtualizedList` (which invoke `renderScrollComponent(props)`
   * directly) work and forward the inner `ScrollView` ref.
   */
  renderScrollComponent: (
    props: ScrollViewProps & { ref?: React.Ref<ScrollView> },
  ) => React.ReactElement<ScrollViewProps>;
}

export interface PullToRefreshProps {
  /** Render prop receiving scrollable props and the optional native `RefreshControl` fallback. */
  children: (renderProps: PullToRefreshRenderProps) => React.ReactNode;
  refreshing: boolean;
  onRefresh: RefreshHandler;
  indicatorTopInset?: number;
  refreshControlTopInset?: number;
  indicatorBottomInset?: number;
  /**
   * Optional external Reanimated `scrollY` shared value (e.g. from `useAnimatedScrollHandler`).
   * When provided, pull activation reads `scrollY.value` directly on the UI thread
   * and `scrollProps.onScroll` is omitted.
   */
  scrollY?: SharedValue<number>;
  /**
   * Resting `scrollY` value at the top of the scrollable (default `0`).
   * Set to `-contentInsetTop` on iOS scrollables that apply a top `contentInset`.
   */
  topScrollOffset?: number;
  /**
   * Enables the custom Fox Rive pull-to-refresh animation (default `true`).
   * Set to `false` to fall back to the native `RefreshControl` (e.g. for
   * screens that genuinely require the native spinner) while keeping haptics,
   * accessibility announcements, and focus gating.
   */
  enableAnimation?: boolean;
  /**
   * Controls whether the Rive indicator and custom pull gesture are active (default `true`).
   * Pass `isFocused` or a pager tab's `isActive` flag so background tabs unmount Rive.
   */
  isActive?: boolean;
  /** Optional caller `onScroll` callback composed when `scrollY` is not supplied. */
  onScroll?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  /** Preserved on the scrollable when falling back to the native `RefreshControl`. */
  bounces?: boolean;
  /** Preserved on the scrollable when falling back to the native `RefreshControl`. */
  overScrollMode?: ScrollViewProps['overScrollMode'];
  accessibilityActions?: ScrollViewProps['accessibilityActions'];
  accessibilityState?: ScrollViewProps['accessibilityState'];
  onAccessibilityAction?: ScrollViewProps['onAccessibilityAction'];
  /** Screen reader announcement when refresh starts (defaults to `strings('common.refreshing')`). */
  refreshingAnnouncement?: string;
  /** Screen reader announcement when refresh finishes (defaults to `strings('common.updated')`). */
  updatedAnnouncement?: string;
}

export interface PullToRefreshBaseProps extends PullToRefreshProps {
  /** Rive animation source passed to `useRiveFile`. */
  riveSource?: PullToRefreshRiveSource;
  /** Callback fired when the pull gesture crosses the commit threshold. */
  onThresholdReached?: () => void;
  /** Callback fired when a refresh attempt starts. */
  onRefreshStart?: () => void;
  /** Error reporter for Rive load/binding/refresh failures. */
  onError?: (error: Error, context: string) => void;
  /** Tint color for the native iOS `RefreshControl` fallback. */
  tintColor?: string;
  /** Spinner colors for the native Android `RefreshControl` fallback. */
  colors?: string[];
}

export interface PullToRefreshScrollViewProps {
  children: React.ReactNode;
  refreshing: boolean;
  onRefresh: RefreshHandler;
  enableAnimation?: boolean;
  indicatorTopInset?: number;
  refreshControlTopInset?: number;
  indicatorBottomInset?: number;
  scrollY?: SharedValue<number>;
  topScrollOffset?: number;
  isActive?: boolean;
  refreshingAnnouncement?: string;
  updatedAnnouncement?: string;
  scrollViewProps: ScrollViewProps;
}
