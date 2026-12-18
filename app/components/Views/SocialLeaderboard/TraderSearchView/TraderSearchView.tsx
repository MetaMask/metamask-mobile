import {
  Box,
  BoxAlignItems,
  ButtonVariant,
  Spinner,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, FlatList } from 'react-native';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { useSelector } from 'react-redux';
import { strings } from '../../../../../locales/i18n';
import type { RootStackParamList } from '../../../../core/NavigationService/types';
import { selectGlassHeadersEnabled } from '../../../../selectors/featureFlagController/glassHeaders';
import { getHardwareTier } from '../../../../util/deviceCapability';
import { useSocialProfileId } from '#app/components/UI/SocialLeaderboard/hooks/useSocialProfileId';
import { useScreenTransitionComplete } from '../../../hooks/useScreenTransitionComplete';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import ExploreSearchBar from '../../TrendingView/components/ExploreSearchBar/ExploreSearchBar';
import ConnectionRow from '../FollowConnectionsView/components/ConnectionRow';
import { useFollowWithNotificationSetup } from '../hooks/useFollowWithNotificationSetup';
import { navigateToSocialV1Profile } from '../navigation/navigateToSocialV1Profile';
import { SCROLLABLE_SCREEN_SAFE_AREA_EDGES } from '../shared/scrollableScreenSafeArea';
import SocialMessageState from '../shared/SocialMessageState';
import TraderSearchRowSkeleton from './components/TraderSearchRowSkeleton';
import { TRADER_SEARCH_SKELETON_ROW_COUNT } from './constants';
import { TraderSearchViewSelectorsIDs } from './TraderSearchView.testIds';
import type { TraderSearchItem } from './types';
import { useTraderSearch } from './useTraderSearch';

const SKELETON_ROW_KEYS = Array.from(
  { length: TRADER_SEARCH_SKELETON_ROW_COUNT },
  (_, index) => `trader-search-skeleton-${index}`,
);

/** Smaller render window on low-end devices, so the list stays responsive. */
const LOW_END_LIST_PROPS = {
  initialNumToRender: 6,
  maxToRenderPerBatch: 6,
  windowSize: 5,
} as const;

const keyExtractor = (item: TraderSearchItem): string => item.profileId;

/**
 * Full-screen trader search, opened from the Social header. The keyboard opens
 * with the screen, and the results appear as the user types a handle or
 * display name.
 */
const TraderSearchView: React.FC = () => {
  const tw = useTailwind();
  const navigation = useNavigation<NavigationProp<RootStackParamList>>();
  const insets = useSafeAreaInsets();
  const isGlass = useSelector(selectGlassHeadersEnabled);
  // Holds the keyboard back until the push finishes, so iOS does not paint it
  // dark grey mid-transition. Waits for the native `transitionEnd` only: the
  // timer fallback can fire while the push is still settling, and the keyboard
  // then enters sideways.
  const isTransitionComplete = useScreenTransitionComplete({
    fallbackMs: null,
  });
  const [searchQuery, setSearchQuery] = useState('');
  const { profileId: viewerProfileId } = useSocialProfileId();

  const {
    status,
    items,
    isRefreshing,
    isFetchingNextPage,
    loadMore,
    retry,
    isOffline,
    toggleFollow,
  } = useTraderSearch(searchQuery);

  // The new query's results replace the previous ones, so start them from the
  // top instead of wherever the old list was scrolled to.
  const listRef = useRef<FlatList<TraderSearchItem>>(null);
  const wasRefreshingRef = useRef(false);
  useEffect(() => {
    if (wasRefreshingRef.current && !isRefreshing) {
      listRef.current?.scrollToOffset({ offset: 0, animated: false });
    }
    wasRefreshingRef.current = isRefreshing;
  }, [isRefreshing]);

  // Screen readers get no visual cue when a search settles, so announce the
  // outcome once per query. Loading pages of the same query are not announced.
  const announcedKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (status === 'idle' || status === 'loading' || isRefreshing) {
      return;
    }
    let key: string;
    let message: string;
    if (status === 'results') {
      key = `results:${searchQuery}`;
      message = strings(
        items.length === 1
          ? 'social_leaderboard.trader_search.results_announcement_one'
          : 'social_leaderboard.trader_search.results_announcement_other',
        { count: items.length },
      );
    } else if (status === 'empty') {
      key = `empty:${searchQuery}`;
      message = strings('social_leaderboard.trader_search.empty_title');
    } else {
      key = `error:${searchQuery}`;
      message = strings('social_leaderboard.feed.error.title');
    }
    if (announcedKeyRef.current === key) {
      return;
    }
    announcedKeyRef.current = key;
    AccessibilityInfo.announceForAccessibility(message);
  }, [status, items.length, isRefreshing, searchQuery]);
  const { followWithSetup } = useFollowWithNotificationSetup({
    requireSocialTerms: true,
    requireSocialProfile: true,
  });

  const handleBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleRowPress = useCallback(
    (item: TraderSearchItem) => {
      // Search results carry no wallet address, so the profile opens by id.
      navigateToSocialV1Profile(navigation, {
        traderId: item.profileId,
        traderName: item.username,
        traderAvatarUri: item.avatarUrl ?? undefined,
        source: 'trader_search',
        viewerProfileId,
      });
    },
    [navigation, viewerProfileId],
  );

  const handleFollowPress = useCallback(
    async (item: TraderSearchItem) => {
      await followWithSetup(
        item.isFollowing,
        async () =>
          toggleFollow(item.profileId, {
            source: 'trader_search',
            // The follow analytics context requires an address, which search
            // results do not carry.
            traderAddress: '',
            traderUsername: item.username,
            traderAvatarUri: item.avatarUrl,
          }),
        item.username,
      );
    },
    [followWithSetup, toggleFollow],
  );

  const renderItem = useCallback(
    ({ item }: { item: TraderSearchItem }) => {
      // The viewer's own row has no follow action, matching FollowConnectionsView.
      const isSelf =
        Boolean(viewerProfileId) && item.profileId === viewerProfileId;
      return (
        <ConnectionRow
          id={item.profileId}
          username={item.displayName}
          subtitle={`@${item.username}`}
          address=""
          avatarUri={item.avatarUrl ?? undefined}
          isFollowing={item.isFollowing}
          followVariant={ButtonVariant.Secondary}
          onFollowPress={
            isSelf || !item.isFollowReady
              ? undefined
              : (): void => {
                  handleFollowPress(item).catch(() => undefined);
                }
          }
          onRowPress={() => handleRowPress(item)}
        />
      );
    },
    [handleFollowPress, handleRowPress, viewerProfileId],
  );

  const renderFooter = useCallback(
    () =>
      isFetchingNextPage ? (
        <Box
          alignItems={BoxAlignItems.Center}
          className="py-4"
          testID={TraderSearchViewSelectorsIDs.LOADING_MORE}
        >
          <Spinner />
        </Box>
      ) : null,
    [isFetchingNextPage],
  );

  const content = ((): React.ReactNode => {
    switch (status) {
      case 'loading':
        return (
          <Box testID={TraderSearchViewSelectorsIDs.LOADING}>
            {SKELETON_ROW_KEYS.map((key) => (
              <TraderSearchRowSkeleton key={key} />
            ))}
          </Box>
        );
      case 'error':
        return (
          <SocialMessageState
            isAlert
            title={strings('social_leaderboard.feed.error.title')}
            description={strings('social_leaderboard.feed.error.description')}
            retryLabel={strings('social_leaderboard.feed.error.retry')}
            onRetry={isOffline ? undefined : retry}
            testID={TraderSearchViewSelectorsIDs.ERROR}
            retryTestID={TraderSearchViewSelectorsIDs.RETRY}
          />
        );
      case 'empty':
        return (
          <SocialMessageState
            title={strings('social_leaderboard.trader_search.empty_title')}
            description={strings(
              'social_leaderboard.trader_search.empty_description',
            )}
            testID={TraderSearchViewSelectorsIDs.EMPTY}
          />
        );
      case 'results':
        return (
          <FlatList
            ref={listRef}
            data={items}
            keyExtractor={keyExtractor}
            renderItem={renderItem}
            ListFooterComponent={renderFooter}
            onEndReached={isRefreshing ? undefined : loadMore}
            onEndReachedThreshold={0.5}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            testID={TraderSearchViewSelectorsIDs.LIST}
            {...(getHardwareTier() === 'LOW' ? LOW_END_LIST_PROPS : {})}
          />
        );
      default:
        return null;
    }
  })();

  return (
    <SafeAreaView
      edges={SCROLLABLE_SCREEN_SAFE_AREA_EDGES}
      style={tw.style('flex-1 bg-default')}
      testID={TraderSearchViewSelectorsIDs.CONTAINER}
    >
      <Box className="px-4 pb-2" style={{ paddingTop: insets.top + 8 }}>
        <ExploreSearchBar
          type="interactive"
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onCancel={handleBack}
          placeholder={strings('social_leaderboard.trader_search.placeholder')}
          autoFocus={isTransitionComplete}
          dismissVariant="back"
          isGlass={isGlass}
        />
      </Box>
      <Box className="flex-1">{content}</Box>
    </SafeAreaView>
  );
};

export default TraderSearchView;
