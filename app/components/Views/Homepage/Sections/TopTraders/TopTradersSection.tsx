import { Box, SectionHeader } from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { useNavigation } from '@react-navigation/native';
import React, { useCallback, useMemo, useRef, useState } from 'react';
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
  /** Analytics source for navigation and follow events. */
  source?: 'explore_perps' | 'explore_crypto';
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
        contentContainerStyle={tw.style('px-4 gap-3')}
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
      contentContainerStyle={tw.style('px-4 gap-3 items-stretch')}
      testID={TopTradersSectionSelectorsIDs.CAROUSEL}
      viewabilityConfig={viewabilityConfig}
      onViewableItemsChanged={onViewableItemsChanged}
    />
  );
};

/**
 * TopTradersSection -- Social leaderboard carousel entry point.
 *
 * Renders a section header plus a horizontally scrollable row of the
 * top 10 trader cards. Tapping the header chevron navigates to the
 * full TopTradersView.
 */
const TopTradersSection: React.FC<TopTradersSectionProps> = ({
  source = 'explore_crypto',
  prefetchProfiles = true,
  chains = SPOT_CHAINS,
}) => {
  const isSocialV1 = useSelector(selectHasSocialV1Access);
  const { followWithSetup } = useFollowWithNotificationSetup({
    // A literal, not `SocialEvent.Screen.HOME_TOP_TRADERS`: importing the
    // Social analytics here would add another route-isolation exception.
    screenName: 'home_top_traders',
    requireSocialTerms: isSocialV1,
    requireSocialProfile: isSocialV1,
  });
  const navigation = useNavigation<AppNavigationProp>();
  const isEnabled = useSelector(selectSocialLeaderboardEnabled);
  const title = strings('homepage.sections.top_traders');
  const [visibleTraderIds, setVisibleTraderIds] = useState<string[]>([]);

  const {
    traders: allTraders,
    isLoading,
    isFetching,
    hasFetched,
    error,
    refresh,
    toggleFollow,
  } = useTopTraders({
    limit: HOME_TRADER_FETCH_LIMIT,
    chains,
    sort: DEFAULT_LEADERBOARD_SORT,
    timeframe: DEFAULT_TIMEFRAME,
    enabled: isEnabled,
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

  const isInFlight = isLoading || isFetching;
  const hasTraders = traders.length > 0;
  const hasError = Boolean(error);
  const showError = hasError && !isFetching && !hasTraders;
  const showSkeletons = !hasTraders && (!hasFetched || isInFlight);
  const showViewMore = hasTraders;
  const isEmpty = hasFetched && !isInFlight && !hasError && !hasTraders;

  usePrefetchTraderProfiles(visibleTraderIds, {
    enabled: isEnabled && hasTraders && prefetchProfiles,
    isSectionVisible: true,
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
      <View testID={TopTradersSectionSelectorsIDs.ROOT}>
        <Box paddingBottom={3}>
          <SectionHeader
            title={title}
            isInteractive
            onPress={handleViewAll}
            testID={TopTradersSectionSelectorsIDs.HEADER}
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
    <View testID={TopTradersSectionSelectorsIDs.ROOT}>
      <Box paddingBottom={3}>
        <SectionHeader
          title={title}
          isInteractive
          onPress={handleViewAll}
          testID={TopTradersSectionSelectorsIDs.HEADER}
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
  );
};

export default TopTradersSection;
