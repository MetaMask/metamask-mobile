import {
  type PerpsMarketData,
  type PerpsProviderType,
  type SortField,
} from '@metamask/perps-controller';
import {
  type RefreshControlProps,
  type StyleProp,
  type ViewStyle,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import type {
  PullToRefreshRenderProps,
  PullToRefreshScrollProps,
} from '../../../../../component-library/components-temp/PullToRefresh';

/**
 * Props for PerpsMarketList component
 * Reusable FlashList wrapper with consistent configuration
 */
export interface PerpsMarketListProps {
  /**
   * Markets to display
   */
  markets: PerpsMarketData[];
  /**
   * Callback when a market is pressed
   */
  onMarketPress: (market: PerpsMarketData) => void;
  /**
   * Message to display when list is empty
   * @default 'perps.home.no_markets'
   */
  emptyMessage?: string;
  /**
   * Optional header component to render above the list
   */
  ListHeaderComponent?:
    | React.ComponentType<unknown>
    | React.ReactElement
    | null;
  /**
   * Optional row rendered as the first list item and pinned with FlashList
   * `stickyHeaderIndices`. Use this for chrome that should sit below
   * {@link ListHeaderComponent} at rest (e.g. recently viewed) and stay
   * stuck under the category pills after that header scrolls away.
   */
  stickyHeader?: React.ReactElement | null;
  /**
   * On filter change, scroll to just below {@link ListHeaderComponent} (only if
   * scrolled past it) instead of offset 0. Requires `stickyHeader`.
   * @default false
   */
  keepHeaderHiddenOnReset?: boolean;
  /**
   * Replaces the default "no markets" message when `markets` is empty (e.g. the
   * watchlist block with suggestions).
   */
  emptyComponent?: React.ReactElement;
  /**
   * Optional icon size for market row items
   * @default HOME_SCREEN_CONFIG.DefaultIconSize
   */
  iconSize?: number;
  /**
   * Current sort field to determine what metric to display in rows
   * @default 'volume'
   */
  sortBy?: SortField;
  /**
   * Whether to show market type badges (STOCK, COMMODITY, FOREX) on row items
   * @default true
   */
  showBadge?: boolean;
  /**
   * Venue mark shown on every row. Set it only when a single provider is
   * selected; leave it undefined when all providers are shown.
   */
  venueBadgeProviderId?: PerpsProviderType;
  /**
   * Subscribe each visible row to its display symbol's live price.
   * @default true
   */
  enableLivePrices?: boolean;
  /**
   * Optional style for the FlashList content container
   */
  contentContainerStyle?: StyleProp<ViewStyle>;
  /**
   * Optional filter identifier forwarded to FlashList as `extraData` so rows
   * re-render when the active filter changes WITHOUT remounting the list (which
   * would tear down and recreate every row's live-price subscription).
   */
  filterKey?: string;
  /**
   * Optional token that, when it changes, resets the scroll position back to
   * the top (revealing the list header). Use it to key on more than the
   * category — e.g. toggling search on/off — so the header scrolls back into
   * view. Falls back to {@link filterKey} when omitted.
   */
  scrollResetKey?: string;
  /**
   * Optional pull-to-refresh control passed through to FlashList.
   */
  refreshControl?: React.ReactElement<RefreshControlProps>;
  /**
   * Optional scroll props from `PullToRefresh` passed through to FlashList.
   */
  scrollProps?: PullToRefreshScrollProps;
  /**
   * Optional `renderScrollComponent` from `PullToRefresh` passed through to FlashList.
   */
  renderScrollComponent?: PullToRefreshRenderProps['renderScrollComponent'];
  /**
   * Optional scroll handler forwarded to FlashList (e.g. to report the scroll
   * offset for scroll-driven chrome).
   */
  onScroll?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  /**
   * How often `onScroll` fires while scrolling, in ms.
   */
  scrollEventThrottle?: number;
  /**
   * Test ID for E2E testing
   */
  testID?: string;
}
