import {
  Box,
  SectionDivider,
  SectionHeader,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { useNavigation } from '@react-navigation/native';
import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  FlatList,
  View,
  type ListRenderItemInfo,
  type ViewToken,
} from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { useSelector } from 'react-redux';
import { strings } from '../../../../../../locales/i18n';
import Routes from '../../../../../constants/navigation/Routes';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import { selectSocialLeaderboardEnabled } from '../../../../../selectors/featureFlagController/socialLeaderboard';
import { selectHasSocialV1Access } from '../../../../../selectors/featureFlagController/socialV1';
import ErrorState from '../../components/ErrorState';
import ViewMoreCard from '../../components/ViewMoreCard';
import useHomeViewedEvent, {
  HomeSectionNames,
} from '../../hooks/useHomeViewedEvent';
import useSectionViewportVisible from '../../hooks/useSectionViewportVisible';
import { useSectionPerformance } from '../../hooks/useSectionPerformance';
import { SectionRefreshHandle } from '../../types';
import { TopTraderCard, TopTraderCardSkeleton } from './components';
import { TopTradersSectionSelectorsIDs } from './TopTradersSection.testIds';
import { TOP_TRADER_CARD_WIDTH } from './components/TopTraderCard';
import {
  DEFAULT_LEADERBOARD_SORT,
  DEFAULT_TIMEFRAME,
  SPOT_CHAINS,
} from '../../../shared/top-traders-constants';
import { usePrefetchTraderProfiles, useTopTraders } from './hooks';
import type { TopTrader } from './types';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { useFollowWithNotificationSetup } from '../../../SocialLeaderboard/hooks/useFollowWithNotificationSetup';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { navigateToSocialLeaderboard } from '../../../SocialLeaderboard/Onboarding/socialLeaderboardOnboardingNavigation';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { navigateToSocialV1Profile } from '../../../SocialLeaderboard/navigation/navigateToSocialV1Profile';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { rankTradersByMetric } from '../../../SocialLeaderboard/TopTradersView/traderMetric';
import {
  LEADERBOARD_LANDING_FEED_AB_KEY,
  LEADERBOARD_LANDING_FEED_VARIANTS,
  // eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
} from '../../../SocialLeaderboard/SocialV0View/abTestConfig';
import { useABTest } from '../../../../../hooks/useABTest';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { WalletViewSelectorsIDs } from '../../../Wallet/WalletView.testIds';
// LOCAL-DUO
import { useHorizontalSafeAreaBleed } from '../../../../../util/prototypes/horizontalSafeArea';

const HOME_TRADER_DISPLAY_COUNT = 10;
const HOME_TRADER_FETCH_LIMIT = 50;
const SKELETON_KEYS = Array.from(
  { length: HOME_TRADER_DISPLAY_COUNT },
  (_, i) => `home-trader-skeleton-${i}`,
);

const viewabilityConfig = {
  itemVisiblePercentThreshold: 50,
};

type TopTradersCarouselItem =
  | { kind: 'trader'; trader: TopTrader }
  | { kind: 'view_more' };

interface TopTradersSectionProps {
  /** Homepage-only; omit when rendered elsewhere (e.g. Explore). */
  sectionIndex?: number;
  totalSectionsLoaded?: number;
  /** Analytics source for navigation and follow events. */
  source?: 'home_carousel' | 'explore_perps' | 'explore_crypto';
  /** Whether visible trader profiles are prefetched. Defaults to true. */
  prefetchProfiles?: boolean;
  chains?: string[];
}

interface TopTradersCarouselProps {
  showSkeletons: boolean;
  carouselData: TopTradersCarouselItem[];
  onViewMore: () => void;
  onFollowPress: (traderId: string) => Promise<void>;
  onTraderPress: (traderId: string, traderName: string) => void;
  onViewableItemsChanged: (info: {
    viewableItems: ViewToken<TopTradersCarouselItem>[];
  }) => void;
}

const TopTradersCarousel = ({
  showSkeletons,
  carouselData,
  onViewMore,
  onFollowPress,
  onTraderPress,
  onViewableItemsChanged,
}: TopTradersCarouselProps) => {
  const tw = useTailwind();
  // LOCAL-DUO: bleed to the screen edges, first/last item on the safe margin.
  const { bleedStyle, contentPadding } = useHorizontalSafeAreaBleed();

  const renderCarouselItem = useCallback(
    ({ item }: ListRenderItemInfo<TopTradersCarouselItem>) => {
      if (item.kind === 'view_more') {
        return (
          <ViewMoreCard
            onPress={onViewMore}
            twClassName={`w-[${TOP_TRADER_CARD_WIDTH}px] self-stretch`}
            testID={TopTradersSectionSelectorsIDs.VIEW_MORE_CARD}
          />
        );
      }

      return (
        <TopTraderCard
          trader={item.trader}
          onFollowPress={onFollowPress}
          onTraderPress={onTraderPress}
        />
      );
    },
    [onFollowPress, onTraderPress, onViewMore],
  );

  const keyExtractor = useCallback(
    (item: TopTradersCarouselItem) =>
      item.kind === 'view_more' ? 'view-more' : item.trader.id,
    [],
  );

  if (showSkeletons) {
    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={bleedStyle}
        contentContainerStyle={[tw.style('px-4 gap-3'), contentPadding]}
        testID={TopTradersSectionSelectorsIDs.CAROUSEL}
      >
        {SKELETON_KEYS.map((key) => (
          <TopTraderCardSkeleton key={key} />
        ))}
      </ScrollView>
    );
  }

  return (
    <FlatList
      horizontal
      data={carouselData}
      renderItem={renderCarouselItem}
      keyExtractor={keyExtractor}
      showsHorizontalScrollIndicator={false}
      style={bleedStyle}
      contentContainerStyle={[
        tw.style('px-4 gap-3 items-stretch'),
        contentPadding,
      ]}
      testID={TopTradersSectionSelectorsIDs.CAROUSEL}
      viewabilityConfig={viewabilityConfig}
      onViewableItemsChanged={onViewableItemsChanged}
    />
  );
};

/**
 * TopTradersSection -- Social leaderboard entry point on the homepage.
 *
 * Renders a section header plus a horizontally scrollable row of the
 * top 10 trader cards. Tapping the header chevron navigates to the
 * full TopTradersView.
 */
const TopTradersSection = forwardRef<
  SectionRefreshHandle,
  TopTradersSectionProps
>((props, ref) => {
  const {
    sectionIndex,
    totalSectionsLoaded,
    source = 'home_carousel',
    prefetchProfiles = true,
    chains = SPOT_CHAINS,
  } = props;
  const sectionViewRef = useRef<View>(null);
  const isSocialV1 = useSelector(selectHasSocialV1Access);
  const { followWithSetup } = useFollowWithNotificationSetup({
    requireSocialTerms: isSocialV1,
    requireSocialProfile: isSocialV1,
  });
  const navigation = useNavigation<AppNavigationProp>();
  const isEnabled = useSelector(selectSocialLeaderboardEnabled);
  const title = strings('homepage.sections.top_traders');
  const [visibleTraderIds, setVisibleTraderIds] = useState<string[]>([]);

  // Keep an idle placeholder measurable before the first request. Do not feed
  // query loading back into this hook: doing so would hide visibility as soon
  // as the visibility-gated request starts.
  const { isVisible: isSectionVisible, onLayout: sectionVisibleOnLayout } =
    useSectionViewportVisible(sectionViewRef, { isLoading: false });
  const [hasEverBeenVisible, setHasEverBeenVisible] =
    useState(isSectionVisible);

  useEffect(() => {
    if (isSectionVisible && !hasEverBeenVisible) {
      setHasEverBeenVisible(true);
    }
  }, [hasEverBeenVisible, isSectionVisible]);

  // Off the homepage there is no scroll context: skip homepage analytics and fetch right away.
  const isHomepageContext = sectionIndex !== undefined;

  // Keep the query warm after its first reveal. A continuous visibility gate
  // would re-enable this stale query and refetch whenever the user scrolls back.
  const hasRequestedTraders =
    !isHomepageContext || isSectionVisible || hasEverBeenVisible;

  const {
    traders: allTraders,
    isLoading,
    isFetching,
    hasFetched,
    cacheState,
    error,
    refresh,
    toggleFollow,
  } = useTopTraders({
    limit: HOME_TRADER_FETCH_LIMIT,
    chains,
    sort: DEFAULT_LEADERBOARD_SORT,
    timeframe: DEFAULT_TIMEFRAME,
    enabled: isEnabled && hasRequestedTraders,
  });

  // Mirrors the leaderboard's landing state (Tokens / 7D / P&L): the API only
  // ranks on its 30-day figures, so the 7-day ordering is applied here before
  // trimming the shared fetch to the display count.
  const traders = useMemo(
    () =>
      rankTradersByMetric(allTraders, DEFAULT_LEADERBOARD_SORT).slice(
        0,
        HOME_TRADER_DISPLAY_COUNT,
      ),
    [allTraders],
  );

  useImperativeHandle(
    ref,
    () => ({
      refresh,
    }),
    [refresh],
  );

  const isInFlight = isLoading || isFetching;
  const hasTraders = traders.length > 0;
  const hasError = Boolean(error);
  const showError = hasError && !isFetching && !hasTraders;
  const showSkeletons =
    !hasTraders && (!hasRequestedTraders || !hasFetched || isInFlight);
  const showViewMore = hasTraders;
  // A cached empty result must not remove the viewport target before this
  // instance has requested data; otherwise it can never become visible and
  // revalidate the stale query.
  const isEmpty =
    hasRequestedTraders &&
    hasFetched &&
    !isInFlight &&
    !hasError &&
    !hasTraders;
  // The idle skeleton is a real, measurable root. Keep it registered with
  // viewport analytics so it is not mistaken for a non-rendered empty section.
  const sectionMountsVisibleRoot = isEnabled && !isEmpty;

  const { onLayout: homeViewedOnLayout } = useHomeViewedEvent({
    sectionRef:
      isHomepageContext && sectionMountsVisibleRoot ? sectionViewRef : null,
    isLoading,
    sectionName: HomeSectionNames.TOP_TRADERS,
    sectionIndex: sectionIndex ?? 0,
    totalSectionsLoaded: totalSectionsLoaded ?? 0,
    isEmpty: traders.length === 0,
    itemCount: traders.length,
  });

  usePrefetchTraderProfiles(visibleTraderIds, {
    enabled: isEnabled && hasTraders && prefetchProfiles,
    isSectionVisible: isSectionVisible || !isHomepageContext,
  });

  const handleSectionLayout = useCallback(() => {
    if (isHomepageContext) homeViewedOnLayout();
    sectionVisibleOnLayout();
  }, [isHomepageContext, homeViewedOnLayout, sectionVisibleOnLayout]);

  useSectionPerformance({
    sectionId: HomeSectionNames.TOP_TRADERS,
    // Do not complete TTC for the idle offscreen placeholder. A settled empty
    // response or rendered trader rows is valid content for the metric, but an
    // uncached disabled query is neither content nor a completed request.
    contentReady: hasTraders || (hasFetched && !isInFlight),
    demandStarted:
      hasRequestedTraders &&
      (hasTraders || hasFetched || (isLoading && isFetching)),
    cacheState,
    contentStateForTrace: showError ? 'error' : undefined,
    // Exclude error renders from the empty bucket so Sentry doesn't conflate
    // visible error states (which render the retry UI) with truly empty
    // sections. Without this, a fetch error with no cached traders would be
    // reported as `content_state: 'empty'`.
    isEmpty: !isLoading && !hasError && !hasTraders,
    // React Query v4 reports isLoading=true for an uncached disabled query.
    // Require active fetching so offscreen dwell is not counted as fetch time.
    isLoading: isLoading && isFetching,
    enabled: isEnabled && isHomepageContext,
  });

  const carouselData = useMemo((): TopTradersCarouselItem[] => {
    const items: TopTradersCarouselItem[] = traders.map((trader) => ({
      kind: 'trader',
      trader,
    }));

    if (showViewMore) {
      items.push({ kind: 'view_more' });
    }

    return items;
  }, [traders, showViewMore]);

  // TSA-1042: where this entry point lands inside Follow Trading. Exposure is
  // emitted by the destination once it receives these params, so rendering the
  // homepage carousel does not count a user as exposed.
  const { variant: landingVariant } = useABTest(
    LEADERBOARD_LANDING_FEED_AB_KEY,
    LEADERBOARD_LANDING_FEED_VARIANTS,
    { trackExposure: false },
  );

  const handleViewAll = useCallback(() => {
    if (isSocialV1) {
      navigateToSocialLeaderboard(navigation.navigate, {
        source,
      });
      return;
    }
    navigateToSocialLeaderboard(navigation.navigate, {
      source,
      landingTab: landingVariant.landingTab,
      landingFeedAudience: landingVariant.landingFeedAudience,
    });
  }, [navigation, isSocialV1, landingVariant, source]);

  const handleTraderPress = useCallback(
    (traderId: string, traderName: string) => {
      const trader = traders.find((t) => t.id === traderId);
      if (isSocialV1) {
        navigateToSocialV1Profile(navigation, {
          traderId,
          traderName,
          traderAddress: trader?.address,
          traderAvatarUri: trader?.avatarUri,
          source,
          traderRank: trader?.rank,
        });
        return;
      }
      navigation.navigate(Routes.SOCIAL.PROFILE, {
        traderId,
        traderName,
        traderAddress: trader?.address,
        source,
        traderRank: trader?.rank,
      });
    },
    [isSocialV1, navigation, traders, source],
  );

  const handleFollowPress = useCallback(
    async (traderId: string) => {
      const trader = traders.find((t) => t.id === traderId);
      await followWithSetup(trader?.isFollowing ?? false, () =>
        toggleFollow(traderId, {
          source,
          traderAddress: trader?.address ?? '',
          traderUsername: trader?.username,
          traderRank: trader?.rank,
          traderAvatarUri: trader?.avatarUri,
        }),
      );
    },
    [traders, toggleFollow, followWithSetup, source],
  );

  const onViewableItemsChanged = useRef(
    ({
      viewableItems,
    }: {
      viewableItems: ViewToken<TopTradersCarouselItem>[];
    }) => {
      const ids = viewableItems
        .filter(
          (
            token,
          ): token is ViewToken<TopTradersCarouselItem> & {
            item: { kind: 'trader'; trader: TopTrader };
          } => token.item?.kind === 'trader',
        )
        .map((token) => token.item.trader.id);
      setVisibleTraderIds(ids);
    },
  ).current;

  if (!isEnabled || isEmpty) {
    return null;
  }

  if (showError) {
    return (
      <View
        ref={sectionViewRef}
        onLayout={handleSectionLayout}
        testID={TopTradersSectionSelectorsIDs.ROOT}
      >
        <Box paddingBottom={3}>
          {isHomepageContext && <SectionDivider />}
          <SectionHeader
            title={title}
            isInteractive
            onPress={handleViewAll}
            testID={WalletViewSelectorsIDs.HOMEPAGE_SECTION_TITLE(
              'top-traders',
            )}
          />
          <ErrorState
            title={strings('homepage.error.unable_to_load', {
              section: title.toLowerCase(),
            })}
            onRetry={refresh}
          />
        </Box>
      </View>
    );
  }

  return (
    <>
      <View
        ref={sectionViewRef}
        onLayout={handleSectionLayout}
        testID={TopTradersSectionSelectorsIDs.ROOT}
      >
        <Box paddingBottom={3}>
          {isHomepageContext && <SectionDivider />}
          <SectionHeader
            title={title}
            isInteractive
            onPress={handleViewAll}
            testID={WalletViewSelectorsIDs.HOMEPAGE_SECTION_TITLE(
              'top-traders',
            )}
          />
          <Box paddingTop={3}>
            <TopTradersCarousel
              showSkeletons={showSkeletons}
              carouselData={carouselData}
              onViewMore={handleViewAll}
              onFollowPress={handleFollowPress}
              onTraderPress={handleTraderPress}
              onViewableItemsChanged={onViewableItemsChanged}
            />
          </Box>
        </Box>
      </View>
    </>
  );
});

export default TopTradersSection;
