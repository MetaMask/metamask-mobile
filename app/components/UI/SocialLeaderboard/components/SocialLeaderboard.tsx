import { Box, Text, TextVariant } from '@metamask/design-system-react-native';
import { useNavigation } from '@react-navigation/native';
import {
  FlashList,
  type FlashListProps,
  type FlashListRef,
  type ListRenderItemInfo,
} from '@shopify/flash-list';
import React, {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
} from 'react';
import { useWindowDimensions } from 'react-native';
import Animated, { Easing, LinearTransition } from 'react-native-reanimated';
import { useSelector } from 'react-redux';
import { strings } from '../../../../../locales/i18n';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import { selectSocialLeaderboardEnabled } from '../../../../selectors/featureFlagController/socialLeaderboard';
import { selectHasSocialV1Access } from '../../../../selectors/featureFlagController/socialV1';
import { getHardwareTier } from '../../../../util/deviceCapability';
import type { TopTrader } from '../../../Views/Homepage/Sections/TopTraders/types';
import {
  SocialEvent,
  SocialLeaderboardEventProperties,
  useSocialLeaderboardAnalytics,
} from '../../../Views/SocialLeaderboard/analytics';
import { useFollowWithNotificationSetup } from '../../../Views/SocialLeaderboard/hooks/useFollowWithNotificationSetup';
import { navigateToSocialV1Profile } from '../../../Views/SocialLeaderboard/navigation/navigateToSocialV1Profile';
import SocialEmptyState from '../../../Views/SocialLeaderboard/shared/SocialEmptyState';
import SocialFilterEmptyState from '../../../Views/SocialLeaderboard/shared/SocialFilterEmptyState';
import { matchesShellTraderCohort } from '../../../Views/SocialLeaderboard/shell/filters/matchShellFilters';
import {
  SOCIAL_V1_TRADER_ROW_DETAIL_HEIGHT,
  SocialV1TraderRow,
  SocialV1TraderRowSkeleton,
} from '../../../Views/SocialLeaderboard/TopTradersView/components';
import { useLeaderboardReveal } from '../../../Views/SocialLeaderboard/TopTradersView/components/useLeaderboardReveal';
import { RANK_CHANGE_DURATION } from '../../../Views/SocialLeaderboard/TopTradersView/components/useRankChangeAnimation';
import { getTraderMetricDisplay } from '../../../Views/SocialLeaderboard/TopTradersView/traderMetric';
import {
  SocialFeedSurfaceProvider,
  type SocialSurfaceLocation,
} from '../../SocialFeed/SocialFeedSurface';
import {
  LEADERBOARD_FETCH_LIMIT,
  useSocialLeaderboard,
} from '../data/useSocialLeaderboard';
import {
  getLeaderboardAssetClass,
  type SocialLeaderboardSource,
} from '../data/socialLeaderboardSource';
import { useLeaderboardViewerRow } from '../hooks/useLeaderboardViewerRow';
import {
  DEFAULT_SOCIAL_LEADERBOARD_FILTERS,
  toLeaderboardSort,
  type RankedTrader,
  type SocialLeaderboardFilters,
} from '../types';
import SocialLeaderboardMessage from './SocialLeaderboardMessage';
import { SocialLeaderboardSelectorsIDs } from './SocialLeaderboard.testIds';
import {
  SOCIAL_TRACE_TABS,
  type SocialPerformanceContext,
} from '../../../../util/social/socialPerformance';
import { useSocialTabFirstContentTrace } from '../../../Views/SocialLeaderboard/SocialV1View/performance/useSocialTabFirstContentTrace';

/**
 * Slide a row runs when the ranking reshuffles, matched to the row's own
 * rank-change pulse so both resolve together.
 */
const rowLayoutTransition = LinearTransition.duration(
  RANK_CHANGE_DURATION,
).easing(Easing.out(Easing.ease));

/** Extra placeholders past the fold so the shimmer continues while scrolling. */
const SKELETON_OVERSCAN = 2;

/** FlashList overscan is smaller on low-memory devices. */
const LIST_DRAW_DISTANCE = {
  default: 400,
  low: 200,
} as const;

/** Match the previous ScrollView behavior when live ranking updates reorder rows. */
const MAINTAIN_VISIBLE_CONTENT_POSITION = { disabled: true } as const;

/** Stable empty chain list so an unready source does not change the hook deps. */
const NO_LEADERBOARD_CHAINS: readonly string[] = [];

/** Lets a host that owns the scroll view drive pull-to-refresh. */
export interface SocialLeaderboardHandle {
  refresh: () => Promise<void>;
  scrollToOffset: (offset: number, animated?: boolean) => void;
}

export type SocialLeaderboardVirtualizedListProps = Pick<
  FlashListProps<RankedTrader>,
  | 'accessibilityActions'
  | 'accessibilityState'
  | 'bounces'
  | 'contentContainerStyle'
  | 'onAccessibilityAction'
  | 'onScroll'
  | 'overScrollMode'
  | 'refreshControl'
  | 'renderScrollComponent'
  | 'scrollEventThrottle'
  | 'showsVerticalScrollIndicator'
  | 'style'
  | 'testID'
> & {
  /** Header content rendered above the pinned viewer row. */
  listHeaderComponent?: React.ReactElement | null;
};

type SocialLeaderboardFlashListProps = FlashListProps<RankedTrader> & {
  ref?: React.Ref<FlashListRef<RankedTrader>>;
};

const AnimatedFlashList = Animated.createAnimatedComponent(
  FlashList as unknown as React.ComponentType<SocialLeaderboardFlashListProps>,
) as unknown as React.ComponentType<SocialLeaderboardFlashListProps>;

const getTraderKey = (trader: RankedTrader): string => trader.id;

export interface SocialLeaderboardProps {
  /** Which ranking to load. The component fetches it; the host does not. */
  source: SocialLeaderboardSource;
  /** Where this leaderboard is shown. */
  location: SocialSurfaceLocation;
  /** Optional heading above the rows. */
  title?: string;
  /** Rows to show. Defaults to the full fetched page. */
  limit?: number;
  /** Ranking options. The host renders any filter UI. */
  filters?: SocialLeaderboardFilters;
  /** The host's filter sheet is applied and matched nothing. */
  filteredEmpty?: boolean;
  /** Clears the host's applied filters. */
  onClearFilters?: () => void;
  /** Pulls an empty result up to cancel the host filter bar's bottom padding. */
  emptyClassName?: string;
  /** Pins the signed-in viewer's card above the rows. */
  showViewerRow?: boolean;
  /** Shows each row's position, with medals for the top three. */
  showRank?: boolean;
  onOutcomeChange?: (outcome: 'content' | 'empty' | 'error' | null) => void;
  /** Enables treatment-only Social V1 fetch and first-content tracing. */
  performance?: SocialPerformanceContext;
  /**
   * Gates Follow behind a linked social wallet. Defaults to Social V1 access,
   * so embeds outside the Social tab (such as Perps) are gated too.
   */
  requireSocialProfile?: boolean;
  /**
   * Makes the leaderboard own the vertical scroll with FlashList. Omit when
   * embedding this content in another scroll host.
   */
  virtualizedListProps?: SocialLeaderboardVirtualizedListProps;
  ref?: React.Ref<SocialLeaderboardHandle>;
}

/**
 * Ranked trader list for one source. Renders inside the host's scroll:
 * skeleton, rows, or an empty, unavailable or error message. Rows slide to
 * their new position when the ranking changes, and the first paint replays
 * the order the user last saw.
 */
const SocialLeaderboard: React.FC<SocialLeaderboardProps> = ({
  source,
  location,
  title,
  limit = LEADERBOARD_FETCH_LIMIT,
  filters = DEFAULT_SOCIAL_LEADERBOARD_FILTERS,
  filteredEmpty = false,
  onClearFilters,
  emptyClassName,
  showViewerRow = false,
  showRank = true,
  onOutcomeChange,
  performance,
  requireSocialProfile,
  virtualizedListProps,
  ref,
}) => {
  const navigation = useNavigation<AppNavigationProp>();
  const { height: windowHeight } = useWindowDimensions();
  const isEnabled = useSelector(selectSocialLeaderboardEnabled);
  const hasSocialV1Access = useSelector(selectHasSocialV1Access);
  const { track } = useSocialLeaderboardAnalytics();
  const { followWithSetup } = useFollowWithNotificationSetup({
    screenName: SocialEvent.Screen.LEADERBOARD,
    requireSocialTerms: true,
    requireSocialProfile: requireSocialProfile ?? hasSocialV1Access,
  });
  const networkTier = useNetworkTier();
  // Low-RAM devices skip the reveal and the reorder slide.
  const canAnimate = getHardwareTier() !== 'LOW';
  const isOffline = networkTier === 'NONE';
  const listRef = useRef<FlashListRef<RankedTrader>>(null);

  const { timeframe, ranking, cohort } = filters;
  const sort = toLeaderboardSort(ranking);
  const assetClass = getLeaderboardAssetClass(source);

  const {
    traders: freshTraders,
    isLoading,
    hasFetched,
    error,
    refresh,
    toggleFollow,
    resolution,
  } = useSocialLeaderboard(source, {
    timeframe,
    sort,
    enabled: !isOffline,
    performance: performance?.enabled
      ? { tab: SOCIAL_TRACE_TABS.Leaderboard }
      : undefined,
  });

  const hydrateSnapshotRow = useCallback(
    (trader: TopTrader): RankedTrader => ({
      ...trader,
      displayMetric: getTraderMetricDisplay(trader, sort),
    }),
    [sort],
  );
  const snapshotKeyParts = useMemo(
    () => ({ type: assetClass, sort, timeframe }),
    [assetClass, sort, timeframe],
  );
  const { rows: traders, isShowingSnapshot } = useLeaderboardReveal({
    freshTraders,
    hasFetched,
    keyParts: snapshotKeyParts,
    enabled: canAnimate && resolution.status === 'ready',
    hydrateRow: hydrateSnapshotRow,
  });

  const {
    viewerRow,
    rowsWithoutViewer,
    viewerProfileId,
    viewerAddress,
    refreshViewerProfile,
  } = useLeaderboardViewerRow(
    traders,
    sort,
    showViewerRow && resolution.status === 'ready' && hasFetched,
    {
      timeframe,
      chains:
        resolution.status === 'ready'
          ? resolution.chains
          : NO_LEADERBOARD_CHAINS,
    },
  );

  const refreshAll = useCallback(async () => {
    await Promise.all([refresh(), refreshViewerProfile()]);
  }, [refresh, refreshViewerProfile]);

  useImperativeHandle(
    ref,
    () => ({
      refresh: refreshAll,
      scrollToOffset: (offset: number, animated = false): void => {
        listRef.current?.scrollToOffset({ offset, animated });
      },
    }),
    [refreshAll],
  );

  const rows = useMemo(
    () =>
      rowsWithoutViewer
        .filter((trader) =>
          matchesShellTraderCohort({
            traderCohort: cohort,
            pnl30d: trader.pnl30d,
            isFollowing: trader.isFollowing,
          }),
        )
        .slice(0, limit),
    [cohort, limit, rowsWithoutViewer],
  );

  const skeletonKeys = useMemo(() => {
    const visible = Math.ceil(
      windowHeight / SOCIAL_V1_TRADER_ROW_DETAIL_HEIGHT,
    );
    const count = Math.min(limit, visible + SKELETON_OVERSCAN);
    return Array.from({ length: count }, (_, i) => `leaderboard-skeleton-${i}`);
  }, [limit, windowHeight]);

  const handleFollowPress = useCallback(
    async (traderId: string) => {
      const trader = traders.find((t) => t.id === traderId);
      await followWithSetup(
        trader?.isFollowing ?? false,
        () =>
          toggleFollow(traderId, {
            source: 'leaderboard',
            traderAddress: trader?.address ?? '',
            traderUsername: trader?.username,
            traderRank: trader?.rank,
            traderAvatarUri: trader?.avatarUri,
          }),
        trader?.username,
      );
    },
    [followWithSetup, toggleFollow, traders],
  );

  const handleTraderPress = useCallback(
    (traderId: string, traderName: string) => {
      const trader = traders.find((t) => t.id === traderId);
      if (trader) {
        track(MetaMetricsEvents.SOCIAL_TRADER_LEADERBOARD_TRADER_CLICKED, {
          [SocialLeaderboardEventProperties.TRADER_ADDRESS]: trader.address,
          [SocialLeaderboardEventProperties.TRADER_USERNAME]: trader.username,
          [SocialLeaderboardEventProperties.TRADER_RANK]: trader.rank,
          [SocialLeaderboardEventProperties.CHAIN_FILTER]: assetClass,
        });
      }
      navigateToSocialV1Profile(navigation, {
        traderId,
        traderName,
        traderAddress: trader?.address,
        traderAvatarUri: trader?.avatarUri,
        source: 'leaderboard',
        traderRank: trader?.rank,
        viewerProfileId,
        viewerAddress,
      });
    },
    [assetClass, navigation, track, traders, viewerAddress, viewerProfileId],
  );

  const handleViewerPress = useCallback(() => {
    navigateToSocialV1Profile(navigation, { viewerProfileId, viewerAddress });
  }, [navigation, viewerAddress, viewerProfileId]);

  const handleRetry = useCallback(() => {
    refreshAll().catch(() => undefined);
  }, [refreshAll]);

  const renderTraderRow = useCallback(
    (trader: RankedTrader, key?: string) => (
      <Animated.View
        key={key}
        layout={canAnimate ? rowLayoutTransition : undefined}
      >
        <SocialV1TraderRow
          trader={trader}
          metric={trader.displayMetric}
          secondaryMetric={trader.secondaryMetric}
          nameTag={trader.nameTag}
          onFollowPress={handleFollowPress}
          onTraderPress={handleTraderPress}
          showLeaderboardDetails
          showRankColumn={showRank}
        />
      </Animated.View>
    ),
    [canAnimate, handleFollowPress, handleTraderPress, showRank],
  );

  const renderListItem = useCallback(
    ({ item }: ListRenderItemInfo<RankedTrader>) =>
      renderTraderRow(item, item.id),
    [renderTraderRow],
  );

  const renderViewerRow = (): React.ReactElement | null =>
    viewerRow ? (
      <SocialV1TraderRow
        trader={viewerRow.trader}
        metric={viewerRow.trader.displayMetric}
        onFollowPress={handleFollowPress}
        onTraderPress={handleViewerPress}
        highlighted
        hideRank={viewerRow.hideRank}
        showRankColumn={showRank}
        showLeaderboardDetails
        omitPercentage={viewerRow.omitPercentage}
        testID={SocialLeaderboardSelectorsIDs.VIEWER_CARD}
      />
    ) : null;

  const firstContentState =
    !isEnabled || resolution.status === 'hidden'
      ? null
      : resolution.status === 'unavailable'
        ? 'empty'
        : rows.length > 0 || viewerRow
          ? 'content'
          : error || (isOffline && !hasFetched)
            ? 'error'
            : hasFetched
              ? 'empty'
              : null;
  const outcome =
    resolution.status === 'unavailable'
      ? 'empty'
      : isLoading && traders.length === 0 && !isShowingSnapshot
        ? null
        : firstContentState;

  useEffect(() => {
    onOutcomeChange?.(outcome);
  }, [onOutcomeChange, outcome]);

  useSocialTabFirstContentTrace({
    tab: SOCIAL_TRACE_TABS.Leaderboard,
    contentState: firstContentState,
    hasUsableData: hasFetched || isShowingSnapshot || freshTraders.length > 0,
    performance,
  });

  if (!isEnabled || resolution.status === 'hidden') {
    return null;
  }

  const renderEmptyBody = (): React.ReactElement | null => {
    if (resolution.status === 'unavailable') {
      return (
        <SocialLeaderboardMessage
          message={strings('social_leaderboard.feed.no_data')}
          testID={SocialLeaderboardSelectorsIDs.UNAVAILABLE}
        />
      );
    }
    if (isLoading && traders.length === 0 && !isShowingSnapshot) {
      return (
        <Box testID={SocialLeaderboardSelectorsIDs.SKELETON}>
          {skeletonKeys.map((key) => (
            <SocialV1TraderRowSkeleton
              key={key}
              showLeaderboardDetails
              showRankColumn={showRank}
            />
          ))}
        </Box>
      );
    }
    if (rows.length > 0) return null;
    if (error || (isOffline && !hasFetched)) {
      return (
        <SocialLeaderboardMessage
          message={strings('perps.errors.unknown.title')}
          testID={SocialLeaderboardSelectorsIDs.ERROR}
          onRetry={isOffline ? undefined : handleRetry}
        />
      );
    }
    if (hasFetched) {
      const empty =
        filteredEmpty && onClearFilters ? (
          <SocialFilterEmptyState onClear={onClearFilters} />
        ) : (
          <SocialEmptyState
            description={strings(
              resolution.status === 'holders'
                ? 'token_details_v1.holders_tab.empty'
                : 'social_leaderboard.profiles_to_follow.empty',
            )}
            testID={SocialLeaderboardSelectorsIDs.EMPTY}
          />
        );
      return emptyClassName ? (
        <Box className={emptyClassName}>{empty}</Box>
      ) : (
        empty
      );
    }
    return null;
  };

  const titleNode = title ? (
    <Text variant={TextVariant.HeadingSm} className="px-4">
      {title}
    </Text>
  ) : null;

  if (virtualizedListProps) {
    const { listHeaderComponent, ...listProps } = virtualizedListProps;
    const drawDistance = canAnimate
      ? LIST_DRAW_DISTANCE.default
      : LIST_DRAW_DISTANCE.low;

    return (
      <SocialFeedSurfaceProvider location={location}>
        <Box
          className="flex-1"
          testID={SocialLeaderboardSelectorsIDs.CONTAINER}
        >
          <Box
            className="flex-1"
            testID={
              rows.length > 0 ? SocialLeaderboardSelectorsIDs.ROWS : undefined
            }
          >
            <AnimatedFlashList
              {...listProps}
              ref={listRef}
              data={rows}
              renderItem={renderListItem}
              keyExtractor={getTraderKey}
              drawDistance={drawDistance}
              maintainVisibleContentPosition={MAINTAIN_VISIBLE_CONTENT_POSITION}
              ListHeaderComponent={
                <>
                  {listHeaderComponent}
                  {titleNode}
                  {renderViewerRow()}
                </>
              }
              ListEmptyComponent={renderEmptyBody()}
            />
          </Box>
        </Box>
      </SocialFeedSurfaceProvider>
    );
  }

  return (
    <SocialFeedSurfaceProvider location={location}>
      <Box className="gap-2" testID={SocialLeaderboardSelectorsIDs.CONTAINER}>
        {titleNode}
        <Box>
          {renderViewerRow()}
          {rows.length > 0 ? (
            <Box testID={SocialLeaderboardSelectorsIDs.ROWS}>
              {rows.map((trader) => renderTraderRow(trader, trader.id))}
            </Box>
          ) : (
            renderEmptyBody()
          )}
        </Box>
      </Box>
    </SocialFeedSurfaceProvider>
  );
};

export default SocialLeaderboard;
