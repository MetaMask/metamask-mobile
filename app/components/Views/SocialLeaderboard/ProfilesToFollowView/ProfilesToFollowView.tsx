import {
  Box,
  BoxAlignItems,
  Button,
  ButtonVariant,
  Spinner,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  useIsFocused,
  useNavigation,
  type NavigationProp,
} from '@react-navigation/native';
import React, { useCallback, useRef } from 'react';
import { ScrollView } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { strings } from '../../../../../locales/i18n';
import type { RootStackParamList } from '../../../../core/NavigationService/types';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import { getHardwareTier } from '../../../../util/deviceCapability';
import { navigateToSocialV1Profile } from '../navigation/navigateToSocialV1Profile';
import ConnectionRow from '../FollowConnectionsView/components/ConnectionRow';
import { useFollowWithNotificationSetup } from '../hooks/useFollowWithNotificationSetup';
import { SCROLLABLE_SCREEN_SAFE_AREA_EDGES } from '../shared/scrollableScreenSafeArea';
import { formatFollowerCountLabel } from '../../../UI/SocialFeed/utils/formatters';
import { useOrderedRemovalMotion } from '../SocialV1View/feed/hooks/useOrderedRemovalMotion';
import { usePopularTraders } from '../SocialV1View/feed/hooks/usePopularTraders';
import ProfilesToFollowRemovalRow from './ProfilesToFollowRemovalRow';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import type { TopTrader } from '../../Homepage/Sections/TopTraders/types';
import { ProfilesToFollowViewSelectorsIDs } from './ProfilesToFollowView.testIds';
import { SocialEvent, useSocialScreenAnalytics } from '../analytics';
import { useSelector } from 'react-redux';
import HeaderStandardGlass from '../../../../component-library/components-temp/HeaderStandardGlass';
import { selectGlassHeadersEnabled } from '../../../../selectors/featureFlagController/glassHeaders';

const sameFollowState = (left: TopTrader, right: TopTrader): boolean =>
  left.isFollowing === right.isFollowing;

const { Interaction, Screen, Source } = SocialEvent;
/**
 * Full-screen list of the Trending Popular traders rail. A follow plays the
 * row out and the next suggestion fills the list, the same way the carousel
 * does. Following suggestions keep the frozen list instead.
 */
const ProfilesToFollowView: React.FC = () => {
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const navigation = useNavigation<NavigationProp<RootStackParamList>>();
  const isFocused = useIsFocused();
  const reducedMotion = useReducedMotion();
  const hardwareTier = getHardwareTier();
  // The replacement is already in the fetched leaderboard, so the network
  // tier does not change this list. Reading it keeps the capability matrix
  // in the component that animates.
  useNetworkTier();
  const tw = useTailwind();
  const { followWithSetup } = useFollowWithNotificationSetup({
    screenName: SocialEvent.Screen.PROFILES_TO_FOLLOW,
    requireSocialTerms: true,
    requireSocialProfile: true,
  });
  const {
    carouselTraders,
    isLoading,
    isFetching,
    hasFetched,
    error,
    refresh,
    toggleFollow,
  } = usePopularTraders();

  const snap = reducedMotion || hardwareTier === 'LOW' || !isFocused;
  const { displayed, phase, finishPhase } = useOrderedRemovalMotion(
    carouselTraders,
    snap,
    sameFollowState,
  );
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const isInFlight = isLoading || isFetching;
  const hasRows = carouselTraders.length > 0 || displayed.length > 0;
  const showLoading = isInFlight && !hasRows && !hasFetched;
  const showError = Boolean(error) && !hasRows && !isInFlight;
  const trackInteraction = useSocialScreenAnalytics(Screen.PROFILES_TO_FOLLOW, {
    source: Source.PROFILES_TO_FOLLOW,
    state: [showLoading, showError, hasRows],
  });

  const handleBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleRowPress = useCallback(
    (trader: TopTrader) => {
      trackInteraction(Interaction.TAP);
      navigateToSocialV1Profile(navigation, {
        traderId: trader.id,
        traderName: trader.username,
        traderAddress: trader.address,
        traderAvatarUri: trader.avatarUri,
        source: 'profiles_to_follow',
        traderRank: trader.rank,
      });
    },
    [navigation, trackInteraction],
  );

  const handleFollowPress = useCallback(
    async (trader: TopTrader) => {
      const leavingId =
        phaseRef.current.type === 'exit' || phaseRef.current.type === 'slide'
          ? phaseRef.current.id
          : null;
      if (trader.id === leavingId) {
        return;
      }
      await followWithSetup(
        trader.isFollowing,
        () =>
          toggleFollow(trader.id, {
            source: 'profiles_to_follow',
            traderAddress: trader.address,
            traderUsername: trader.username,
            traderRank: trader.rank,
            traderAvatarUri: trader.avatarUri,
          }),
        trader.username,
      );
    },
    [followWithSetup, toggleFollow],
  );

  const listContent = (() => {
    if (showLoading) {
      return (
        <Box
          className="flex-1"
          alignItems={BoxAlignItems.Center}
          paddingTop={12}
          testID={ProfilesToFollowViewSelectorsIDs.LOADING}
        >
          <Spinner />
        </Box>
      );
    }
    if (showError) {
      return (
        <Box
          className="flex-1"
          alignItems={BoxAlignItems.Center}
          paddingHorizontal={4}
          paddingTop={12}
          gap={4}
          testID={ProfilesToFollowViewSelectorsIDs.ERROR}
        >
          <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
            {strings('social_leaderboard.profiles_to_follow.error')}
          </Text>
          <Button
            variant={ButtonVariant.Secondary}
            onPress={() => {
              refresh().catch(() => undefined);
            }}
            testID={ProfilesToFollowViewSelectorsIDs.RETRY}
          >
            {strings('social_leaderboard.profiles_to_follow.retry')}
          </Button>
        </Box>
      );
    }
    if (!hasRows) {
      return (
        <Box
          className="flex-1"
          alignItems={BoxAlignItems.Center}
          paddingTop={12}
          paddingHorizontal={4}
          testID={ProfilesToFollowViewSelectorsIDs.EMPTY}
        >
          <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
            {strings('social_leaderboard.profiles_to_follow.empty')}
          </Text>
        </Box>
      );
    }
    return (
      <ScrollView testID={ProfilesToFollowViewSelectorsIDs.LIST}>
        {displayed.map((trader) => {
          let mode: 'steady' | 'exit' | 'slide' | 'enter' = 'steady';
          if (phase.type !== 'idle' && phase.id === trader.id) {
            mode = phase.type;
          }
          return (
            <ProfilesToFollowRemovalRow
              key={trader.id}
              mode={mode}
              onFinished={finishPhase}
            >
              <ConnectionRow
                id={trader.id}
                username={trader.username}
                subtitle={formatFollowerCountLabel(trader.followerCount)}
                address={trader.address}
                avatarUri={trader.avatarUri}
                isVerified={trader.verified}
                isFollowing={trader.isFollowing}
                followVariant={ButtonVariant.Secondary}
                onFollowPress={() => {
                  handleFollowPress(trader).catch(() => undefined);
                }}
                onRowPress={() => handleRowPress(trader)}
              />
            </ProfilesToFollowRemovalRow>
          );
        })}
      </ScrollView>
    );
  })();

  return (
    <SafeAreaView
      edges={SCROLLABLE_SCREEN_SAFE_AREA_EDGES}
      style={tw.style('flex-1 bg-default')}
      testID={ProfilesToFollowViewSelectorsIDs.CONTAINER}
    >
      <HeaderStandardGlass
        isGlass={isGlassHeader}
        isFloating={false}
        includesTopInset
        title={strings('social_leaderboard.profiles_to_follow.title')}
        onBack={handleBack}
        backButtonProps={{
          testID: ProfilesToFollowViewSelectorsIDs.BACK_BUTTON,
        }}
        testID={ProfilesToFollowViewSelectorsIDs.HEADER}
      />
      <Box className="flex-1">{listContent}</Box>
    </SafeAreaView>
  );
};

export default ProfilesToFollowView;
