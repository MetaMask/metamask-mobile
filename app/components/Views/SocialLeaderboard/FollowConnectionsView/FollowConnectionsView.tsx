import {
  Box,
  BoxAlignItems,
  Button,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  Spinner,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  useNavigation,
  useRoute,
  type RouteProp,
} from '@react-navigation/native';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSelector } from 'react-redux';
import { useNetworkTier } from '#app/hooks/useNetworkTier';
import { useNetworkLatency } from '#app/hooks/useNetworkLatency';
import { getHardwareTier } from '#app/util/deviceCapability';
import { strings } from '../../../../../locales/i18n';
import {
  TabsBar,
  type TabItem,
} from '../../../../component-library/components-temp/Tabs';
import Routes from '../../../../constants/navigation/Routes';
import type {
  AppStackNavigationProp,
  RootStackParamList,
} from '../../../../core/NavigationService/types';
import { selectSelectedInternalAccountAddress } from '../../../../selectors/accountsController';
import { useSocialProfileId } from '#app/components/UI/SocialLeaderboard/hooks/useSocialProfileId';
import { navigateToSocialV1Profile } from '../navigation/navigateToSocialV1Profile';
import { useFollowToggleMany } from '../../../hooks/useFollowToggle';
import {
  useFollowedTraders,
  type FollowedTrader,
} from '../NotificationPreferences/hooks';
import { SCROLLABLE_SCREEN_SAFE_AREA_EDGES } from '../shared/scrollableScreenSafeArea';
import ConnectionRow from './components/ConnectionRow';
import { FollowConnectionsViewSelectorsIDs } from './FollowConnectionsView.testIds';
import {
  useFollowers,
  useTraderFollowing,
  type FollowerConnection,
} from './hooks';
import { SocialEvent, useSocialScreenAnalytics } from '../analytics';
import HeaderStandardGlass from '../../../../component-library/components-temp/HeaderStandardGlass';
import { selectGlassHeadersEnabled } from '../../../../selectors/featureFlagController/glassHeaders';

const { Interaction, Screen } = SocialEvent;
const addressesMatch = (
  left: string | undefined,
  right: string | undefined,
): boolean =>
  Boolean(left && right && left.toLowerCase() === right.toLowerCase());

const isViewerConnection = (
  connection: { id: string; address: string },
  viewerProfileId: string | undefined,
  viewerAddress: string | undefined,
): boolean =>
  Boolean(
    (viewerProfileId && connection.id === viewerProfileId) ||
      addressesMatch(connection.address, viewerAddress),
  );

const tabIndexFor = (
  initialTab: 'followers' | 'following' | 'mutuals' | undefined,
  isTraderList: boolean,
): number => {
  if (initialTab === 'following') {
    return 1;
  }
  if (isTraderList && initialTab === 'mutuals') {
    return 2;
  }
  return 0;
};

const FollowConnectionsView: React.FC = () => {
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const navigation = useNavigation<AppStackNavigationProp>();
  const route =
    useRoute<RouteProp<RootStackParamList, 'FollowConnectionsView'>>();
  const tw = useTailwind();
  const addressOrId = route.params?.addressOrId;
  const isTraderList = Boolean(addressOrId);
  const initialTab = route.params?.initialTab ?? 'followers';
  const [hardware] = useState(() => getHardwareTier());
  const network = useNetworkTier();
  const latency = useNetworkLatency();
  const listWindow = hardware === 'LOW' ? 5 : undefined;
  const [activeIndex, setActiveIndex] = useState(
    tabIndexFor(initialTab, isTraderList),
  );

  // `navigate` can reuse this screen; keep the tab in sync with route params.
  useEffect(() => {
    setActiveIndex(tabIndexFor(initialTab, isTraderList));
  }, [addressOrId, initialTab, isTraderList]);
  const preloadTabs =
    hardware !== 'LOW' && network !== 'SLOW_CELLULAR' && latency !== 'SLOW';
  const myFollowers = useFollowers({
    enabled: !isTraderList && (preloadTabs || activeIndex === 0),
  });
  const traderFollowers = useFollowers({
    addressOrId,
    enabled: isTraderList && (preloadTabs || activeIndex === 0),
  });
  const mutualFollowers = useFollowers({
    addressOrId,
    mutuals: true,
    enabled: isTraderList && (preloadTabs || activeIndex === 2),
  });
  const myFollowing = useFollowedTraders({ enabled: !isTraderList });
  const traderFollowing = useTraderFollowing({
    addressOrId: addressOrId ?? '',
    enabled: isTraderList && (preloadTabs || activeIndex === 1),
  });
  const followers = isTraderList
    ? traderFollowers.followers
    : myFollowers.followers;
  const followerCount = isTraderList
    ? traderFollowers.count
    : myFollowers.count;
  const isFollowersLoading = isTraderList
    ? traderFollowers.isLoading
    : myFollowers.isLoading;
  const followersError = isTraderList
    ? traderFollowers.error
    : myFollowers.error;
  const refreshFollowers = isTraderList
    ? traderFollowers.refresh
    : myFollowers.refresh;
  const following = isTraderList
    ? traderFollowing.traders
    : myFollowing.traders;
  const followingCount = isTraderList
    ? traderFollowing.count
    : myFollowing.count;
  const isFollowingLoading = isTraderList
    ? traderFollowing.isLoading
    : myFollowing.isLoading;
  const followingError = isTraderList
    ? traderFollowing.error
    : myFollowing.error;
  const refreshFollowing = isTraderList
    ? traderFollowing.refresh
    : myFollowing.refresh;
  const { isFollowing, isFollowReady, toggleFollow } = useFollowToggleMany();
  const { profileId: viewerProfileId } = useSocialProfileId();
  const viewerAddress = useSelector(selectSelectedInternalAccountAddress);
  const [activeLoading, activeError, activeCount] =
    activeIndex === 1
      ? [isFollowingLoading, followingError, following.length]
      : activeIndex === 2
        ? [
            mutualFollowers.isLoading,
            mutualFollowers.error,
            mutualFollowers.followers.length,
          ]
        : [isFollowersLoading, followersError, followers.length];
  const trackInteraction = useSocialScreenAnalytics(Screen.FOLLOW_CONNECTIONS, {
    state: [activeLoading, Boolean(activeError), activeCount > 0],
  });

  const handleBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const connectionTabs: TabItem[] = useMemo(() => {
    const tabs: TabItem[] = [
      {
        key: 'followers',
        label: strings('social_leaderboard.my_profile.followers_tab', {
          count: followerCount ?? '—',
        }),
        content: null,
        testID: FollowConnectionsViewSelectorsIDs.FOLLOWERS_TAB,
      },
      {
        key: 'following',
        label: strings('social_leaderboard.my_profile.following_tab', {
          count: followingCount ?? '—',
        }),
        content: null,
        testID: FollowConnectionsViewSelectorsIDs.FOLLOWING_TAB,
      },
    ];
    if (isTraderList) {
      tabs.push({
        key: 'mutuals',
        label: strings('social_leaderboard.my_profile.mutuals_tab', {
          count: mutualFollowers.count ?? '—',
        }),
        content: null,
        testID: FollowConnectionsViewSelectorsIDs.MUTUALS_TAB,
      });
    }
    return tabs;
  }, [followerCount, followingCount, isTraderList, mutualFollowers.count]);

  const handleTabPress = useCallback((index: number) => {
    setActiveIndex(index);
  }, []);

  const handleConnectionRowPress = useCallback(
    (connection: {
      id: string;
      username: string;
      address: string;
      avatarUri?: string;
    }) => {
      trackInteraction(Interaction.TAP);
      const isSelf = isViewerConnection(
        connection,
        viewerProfileId,
        viewerAddress,
      );

      if (isSelf) {
        navigateToSocialV1Profile(navigation, {
          traderId: connection.id,
          traderName: connection.username,
          traderAddress: connection.address,
          traderAvatarUri: connection.avatarUri,
          viewerProfileId,
          viewerAddress,
        });
        return;
      }

      navigation.push(Routes.SOCIAL.V1_PROFILE, {
        traderId: connection.id,
        traderName: connection.username,
        traderAddress: connection.address,
        traderAvatarUri: connection.avatarUri,
      });
    },
    [navigation, trackInteraction, viewerAddress, viewerProfileId],
  );

  const handleFollowingRowPress = useCallback(
    (trader: FollowedTrader) => {
      handleConnectionRowPress(trader);
    },
    [handleConnectionRowPress],
  );

  const handleFollowerRowPress = useCallback(
    (follower: FollowerConnection) => {
      handleConnectionRowPress(follower);
    },
    [handleConnectionRowPress],
  );

  const handleFollowerFollowPress = useCallback(
    (follower: FollowerConnection) => {
      if (isViewerConnection(follower, viewerProfileId, viewerAddress)) {
        return;
      }
      toggleFollow(follower.id, {
        source: 'trader_profile',
        traderAddress: follower.address,
        traderUsername: follower.username,
        traderAvatarUri: follower.avatarUri,
      }).catch(() => undefined);
    },
    [toggleFollow, viewerAddress, viewerProfileId],
  );

  const handleFollowingFollowPress = useCallback(
    (trader: FollowedTrader) => {
      if (isViewerConnection(trader, viewerProfileId, viewerAddress)) {
        return;
      }
      toggleFollow(
        trader.id,
        {
          source: 'trader_profile',
          traderAddress: trader.address,
          traderUsername: trader.username,
          traderAvatarUri: trader.avatarUri,
        },
        !isTraderList,
      ).catch(() => undefined);
    },
    [isTraderList, toggleFollow, viewerAddress, viewerProfileId],
  );

  const renderFollowingItem = useCallback(
    ({ item }: { item: FollowedTrader }) => {
      const isSelf = isViewerConnection(item, viewerProfileId, viewerAddress);
      return (
        <ConnectionRow
          id={item.id}
          username={item.username}
          address={item.address}
          avatarUri={item.avatarUri}
          isVerified={item.verified}
          isFollowing={isFollowing(item.id, !isTraderList)}
          onFollowPress={
            isSelf || !isFollowReady(item.id, !isTraderList)
              ? undefined
              : () => handleFollowingFollowPress(item)
          }
          onRowPress={() => handleFollowingRowPress(item)}
        />
      );
    },
    [
      handleFollowingFollowPress,
      handleFollowingRowPress,
      isFollowReady,
      isFollowing,
      isTraderList,
      viewerAddress,
      viewerProfileId,
    ],
  );

  const renderFollowerItem = useCallback(
    ({ item }: { item: FollowerConnection }) => {
      const isSelf = isViewerConnection(item, viewerProfileId, viewerAddress);
      return (
        <ConnectionRow
          id={item.id}
          username={item.username}
          address={item.address}
          avatarUri={item.avatarUri}
          isVerified={item.verified}
          isFollowing={isFollowing(item.id)}
          onFollowPress={
            isSelf || !isFollowReady(item.id)
              ? undefined
              : () => handleFollowerFollowPress(item)
          }
          onRowPress={() => handleFollowerRowPress(item)}
        />
      );
    },
    [
      handleFollowerFollowPress,
      handleFollowerRowPress,
      isFollowReady,
      isFollowing,
      viewerAddress,
      viewerProfileId,
    ],
  );

  const unknownConnections =
    network === 'NONE' ? (
      <Box alignItems={BoxAlignItems.Center} paddingTop={12}>
        <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
          {strings('offline_mode.title')}
        </Text>
      </Box>
    ) : null;

  const followingContent = (() => {
    if (isFollowingLoading && following.length === 0) {
      return (
        <Box
          className="flex-1"
          alignItems={BoxAlignItems.Center}
          paddingTop={12}
          testID={FollowConnectionsViewSelectorsIDs.FOLLOWING_LOADING}
        >
          <Spinner />
        </Box>
      );
    }
    if (followingError && following.length === 0) {
      return (
        <Box
          className="flex-1"
          alignItems={BoxAlignItems.Center}
          paddingHorizontal={4}
          paddingTop={12}
          gap={4}
          testID={FollowConnectionsViewSelectorsIDs.FOLLOWING_ERROR}
        >
          <Text
            variant={TextVariant.BodyMd}
            fontWeight={FontWeight.Medium}
            color={TextColor.TextDefault}
            className="text-center"
          >
            {strings('social_leaderboard.my_profile.load_error')}
          </Text>
          <Button
            variant={ButtonVariant.Secondary}
            size={ButtonSize.Sm}
            onPress={refreshFollowing}
            className="self-center"
            testID={FollowConnectionsViewSelectorsIDs.FOLLOWING_RETRY}
          >
            {strings('social_leaderboard.my_profile.retry')}
          </Button>
        </Box>
      );
    }
    if (following.length === 0) {
      if (followingCount !== 0) return unknownConnections;
      return (
        <Box
          className="flex-1"
          alignItems={BoxAlignItems.Center}
          paddingTop={12}
          paddingHorizontal={4}
          testID={FollowConnectionsViewSelectorsIDs.FOLLOWING_EMPTY}
        >
          <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
            {strings(
              isTraderList
                ? 'social_leaderboard.my_profile.empty_trader_following'
                : 'social_leaderboard.my_profile.empty_following',
            )}
          </Text>
        </Box>
      );
    }
    return (
      <FlatList
        windowSize={listWindow}
        data={following}
        keyExtractor={(item) => item.id}
        renderItem={renderFollowingItem}
        testID={FollowConnectionsViewSelectorsIDs.FOLLOWING_LIST}
      />
    );
  })();

  const followersContent = (() => {
    if (isFollowersLoading && followers.length === 0) {
      return (
        <Box
          className="flex-1"
          alignItems={BoxAlignItems.Center}
          paddingTop={12}
          testID={FollowConnectionsViewSelectorsIDs.FOLLOWERS_LOADING}
        >
          <Spinner />
        </Box>
      );
    }
    if (followersError && followers.length === 0) {
      return (
        <Box
          className="flex-1"
          alignItems={BoxAlignItems.Center}
          paddingHorizontal={4}
          paddingTop={12}
          gap={4}
          testID={FollowConnectionsViewSelectorsIDs.FOLLOWERS_ERROR}
        >
          <Text
            variant={TextVariant.BodyMd}
            fontWeight={FontWeight.Medium}
            color={TextColor.TextDefault}
            className="text-center"
          >
            {strings('social_leaderboard.my_profile.load_error')}
          </Text>
          <Button
            variant={ButtonVariant.Secondary}
            size={ButtonSize.Sm}
            onPress={refreshFollowers}
            className="self-center"
            testID={FollowConnectionsViewSelectorsIDs.FOLLOWERS_RETRY}
          >
            {strings('social_leaderboard.my_profile.retry')}
          </Button>
        </Box>
      );
    }
    if (followers.length === 0) {
      if (followerCount !== 0) return unknownConnections;
      return (
        <Box
          className="flex-1"
          alignItems={BoxAlignItems.Center}
          paddingTop={12}
          paddingHorizontal={4}
          testID={FollowConnectionsViewSelectorsIDs.FOLLOWERS_EMPTY}
        >
          <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
            {strings('social_leaderboard.my_profile.empty_followers')}
          </Text>
        </Box>
      );
    }
    return (
      <FlatList
        windowSize={listWindow}
        data={followers}
        keyExtractor={(item) => item.id}
        renderItem={renderFollowerItem}
        testID={FollowConnectionsViewSelectorsIDs.FOLLOWERS_LIST}
      />
    );
  })();

  const mutualsContent = (() => {
    if (mutualFollowers.isLoading && mutualFollowers.followers.length === 0) {
      return (
        <Box
          className="flex-1"
          alignItems={BoxAlignItems.Center}
          paddingTop={12}
          testID={FollowConnectionsViewSelectorsIDs.MUTUALS_LOADING}
        >
          <Spinner />
        </Box>
      );
    }
    if (mutualFollowers.error && mutualFollowers.followers.length === 0) {
      return (
        <Box
          className="flex-1"
          alignItems={BoxAlignItems.Center}
          paddingHorizontal={4}
          paddingTop={12}
          gap={4}
          testID={FollowConnectionsViewSelectorsIDs.MUTUALS_ERROR}
        >
          <Text
            variant={TextVariant.BodyMd}
            fontWeight={FontWeight.Medium}
            color={TextColor.TextDefault}
            className="text-center"
          >
            {strings('social_leaderboard.my_profile.load_error')}
          </Text>
          <Button
            variant={ButtonVariant.Secondary}
            size={ButtonSize.Sm}
            onPress={mutualFollowers.refresh}
            className="self-center"
            testID={FollowConnectionsViewSelectorsIDs.MUTUALS_RETRY}
          >
            {strings('social_leaderboard.my_profile.retry')}
          </Button>
        </Box>
      );
    }
    if (mutualFollowers.followers.length === 0) {
      if (mutualFollowers.count !== 0) return unknownConnections;
      return (
        <Box
          className="flex-1"
          alignItems={BoxAlignItems.Center}
          paddingTop={12}
          paddingHorizontal={4}
          testID={FollowConnectionsViewSelectorsIDs.MUTUALS_EMPTY}
        >
          <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
            {strings('social_leaderboard.my_profile.empty_mutuals')}
          </Text>
        </Box>
      );
    }
    return (
      <FlatList
        windowSize={listWindow}
        data={mutualFollowers.followers}
        keyExtractor={(item) => item.id}
        renderItem={renderFollowerItem}
        testID={FollowConnectionsViewSelectorsIDs.MUTUALS_LIST}
      />
    );
  })();

  const activeContent =
    activeIndex === 1
      ? followingContent
      : activeIndex === 2
        ? mutualsContent
        : followersContent;
  return (
    <SafeAreaView
      edges={SCROLLABLE_SCREEN_SAFE_AREA_EDGES}
      style={tw.style('flex-1 bg-default')}
      testID={FollowConnectionsViewSelectorsIDs.CONTAINER}
    >
      <HeaderStandardGlass
        isGlass={isGlassHeader}
        isFloating={false}
        includesTopInset
        title=""
        onBack={handleBack}
        backButtonProps={{
          testID: FollowConnectionsViewSelectorsIDs.BACK_BUTTON,
        }}
        testID={FollowConnectionsViewSelectorsIDs.HEADER}
      />
      <Box className="border-b border-muted">
        <TabsBar
          tabs={connectionTabs}
          activeIndex={activeIndex}
          onTabPress={handleTabPress}
          testID={FollowConnectionsViewSelectorsIDs.TABS}
        />
      </Box>
      <Box className="flex-1">{activeContent}</Box>
    </SafeAreaView>
  );
};

export default FollowConnectionsView;
