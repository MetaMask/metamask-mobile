import React, { useEffect, useMemo } from 'react';
import { AccessibilityInfo, ScrollView } from 'react-native';
import {
  useIsFocused,
  useNavigation,
  useRoute,
  type RouteProp,
} from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../locales/i18n';
import HeaderStandardGlass from '../../../../component-library/components-temp/HeaderStandardGlass';
import Routes from '../../../../constants/navigation/Routes';
import type {
  AppNavigationProp,
  RootStackParamList,
} from '../../../../core/NavigationService/types';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import { getHardwareTier } from '../../../../util/deviceCapability';
import { useSocialProfileId } from '../../../../util/social/useSocialProfileId';
import SocialFeedPostShell from '../../../UI/SocialFeed/components/SocialFeedPostShell';
import SocialFeedPostSkeleton from '../../../UI/SocialFeed/components/SocialFeedPostSkeleton';
import {
  SocialEntryOptionsProvider,
  useSocialEntryModeration,
} from '../../../UI/SocialFeed/components/SocialEntryOptionsBottomSheet';
import {
  socialFeedPostAnalytics,
  socialFeedPostSubject,
} from '../../../UI/SocialFeed/utils/socialPositionAnalytics';
import { useSocialBlockLists } from '../../../UI/SocialFeed/hooks/useSocialBlockLists';
import type { SocialV1FeedPost } from '../../../UI/SocialFeed/types';
import {
  isCopyTradeable,
  toSpotCopyTradeTarget,
} from '../../../UI/SocialFeed/utils/copyTrade';
import { useCopyTradeToPerps } from '../../../UI/SocialFeed/hooks/useCopyTradeToPerps';
import { popToSocialTab } from '../Onboarding/socialLeaderboardOnboardingNavigation';
import { SocialEvent } from '../analytics/socialEvents';
import {
  useSocialFeedInteractions,
  useSocialScreenAnalytics,
  useTrackSocialActionBlocked,
} from '../analytics/useSocialV1Analytics';
import { useRequireSocialProfileOnboarding } from '../hooks/useRequireSocialProfileOnboarding';
import { useSpotCopyTradeQuickBuy } from '../hooks/useSpotCopyTradeQuickBuy';
import { navigateToSocialV1Profile } from '../navigation/navigateToSocialV1Profile';
import { useSocialTermsGate } from '../terms/useSocialTermsGate';
import { PostTradeShareOwner } from '../PostTradeShareBottomSheet/postTradeShareSession';
import { useTraderProfile } from '../TraderProfileView/hooks/useTraderProfile';
import { useSharedSocialPost } from './useSharedSocialPost';
import { SOCIAL_POST_PAGE_LOADING_PLACEHOLDER_TEST_ID } from './StandalonePostScreen.testIds';

const LoadedPost: React.FC<{
  post: SocialV1FeedPost;
  showGif: boolean;
}> = ({ post, showGif }) => {
  const tw = useTailwind();
  const navigation = useNavigation<AppNavigationProp>();
  const isFocused = useIsFocused();
  const { profileId: viewerProfileId } = useSocialProfileId();
  const { item, commentId } = post;
  const { onCopyTrade, quickBuySheet } = useSpotCopyTradeQuickBuy({
    source: 'trader_feed',
    postTradeShareOwner: PostTradeShareOwner.socialPost,
    isActive: isFocused,
  });
  const { onCopyTrade: copyPerps, geoBlockSheet } = useCopyTradeToPerps(
    item,
    commentId,
  );
  const onBlocked = useTrackSocialActionBlocked(SocialEvent.Screen.POST_VIEWED);
  const { ensureSocialTermsAccepted } = useSocialTermsGate({ onBlocked });
  const { ensureSocialProfileOnboarding } = useRequireSocialProfileOnboarding({
    onBlocked,
  });
  const { onCopyTradeInteraction } = useSocialFeedInteractions(
    SocialEvent.Screen.POST_VIEWED,
  );
  const isPerp = item.variant === 'perpsOpen';
  const canCopy =
    !!post.position &&
    !post.isPending &&
    viewerProfileId !== item.author.id &&
    isCopyTradeable(item) &&
    Boolean(isPerp ? copyPerps : toSpotCopyTradeTarget(item));

  const viewProfile = (): void =>
    navigateToSocialV1Profile(navigation, {
      traderId: item.author.id,
      traderName: item.author.username,
      traderAddress: item.author.address,
      traderAvatarUri: item.author.avatarUri ?? undefined,
      viewerProfileId,
    });

  const copyTrade = (): void => {
    const gate = {
      trigger: SocialEvent.OnboardingTrigger.COPY_TRADE,
      targetUsername: post.authorHandle,
      tradeType: isPerp ? SocialEvent.Trade.PERPS : SocialEvent.Trade.SPOT,
    };
    if (
      !ensureSocialTermsAccepted(gate, copyTrade) ||
      !ensureSocialProfileOnboarding(gate, copyTrade)
    ) {
      return;
    }
    // Same event as the feed's copy trade, once the gates have passed.
    onCopyTradeInteraction({
      ...socialFeedPostAnalytics(post),
      ...socialFeedPostSubject(post),
    });
    if (isPerp) {
      copyPerps?.();
    } else {
      onCopyTrade(item, commentId);
    }
  };

  return (
    <>
      <ScrollView style={tw.style('flex-1')}>
        <SocialFeedPostShell
          post={post}
          onAuthorPress={viewProfile}
          showCopyTrade={false}
          allowShare={false}
          gifVisible={showGif}
        />
        <Box className="flex-row items-center justify-between gap-3 border-t border-muted p-4">
          <Text
            variant={TextVariant.HeadingSm}
            accessibilityRole="header"
            className="flex-1"
            numberOfLines={1}
          >
            {strings('social_leaderboard.post_page.more_from', {
              author: item.author.username,
            })}
          </Text>
          <Button
            variant={ButtonVariant.Secondary}
            size={ButtonSize.Md}
            onPress={viewProfile}
          >
            {strings('social_leaderboard.post_page.view_profile')}
          </Button>
        </Box>
      </ScrollView>
      {canCopy && (
        <Box className="border-t border-muted px-4 pb-4 pt-3">
          <Button
            variant={ButtonVariant.Primary}
            size={ButtonSize.Lg}
            isFullWidth
            onPress={copyTrade}
          >
            {strings('social_leaderboard.post_page.copy_trade', {
              token: item.asset.symbol,
            })}
          </Button>
        </Box>
      )}
      {quickBuySheet}
      {geoBlockSheet}
    </>
  );
};

type SocialPostPageParams = RootStackParamList[typeof Routes.SOCIAL.POST_PAGE];

const SocialPostContent: React.FC<SocialPostPageParams> = ({
  commentId,
  traderId,
}) => {
  const navigation = useNavigation<AppNavigationProp>();
  const tw = useTailwind();
  const hardware = getHardwareTier();
  const network = useNetworkTier();
  const isOnline = network !== 'NONE';
  const { post, isUnavailable, isLoading, retry } = useSharedSocialPost(
    commentId,
    isOnline,
  );
  const {
    blockedProfileIds,
    blockedCommentIds,
    isLoading: isCheckingBlocks,
    hasLoadedProfileBlocks,
  } = useSocialBlockLists();
  const authorIsBlocked = blockedProfileIds.has(
    post?.item.author.id ?? traderId ?? '',
  );
  // Hidden, reported or blocked from this page's options menu: the same
  // optimistic state the feed uses, so the page reacts before the refetch.
  const { isEntryHidden } = useSocialEntryModeration();
  const locallyHidden =
    post !== undefined &&
    isEntryHidden({
      postId: post.id,
      authorId: post.item.author.id,
      authorHandle: post.authorHandle,
      commentId: post.commentId,
    });
  const unavailable =
    isUnavailable ||
    authorIsBlocked ||
    blockedCommentIds.has(commentId) ||
    locallyHidden;
  const visiblePost = unavailable || isCheckingBlocks ? undefined : post;
  // A loaded post that is hidden locally still names its author; the URL's
  // traderId is only a fallback for when no post loaded.
  const unavailableAuthorId =
    unavailable && hasLoadedProfileBlocks && !authorIsBlocked && isOnline
      ? (post?.item.author.id ?? traderId)
      : undefined;
  const { profile } = useTraderProfile(unavailableAuthorId ?? '');
  const properties = useMemo(
    () => ({
      post_id: commentId,
      has_position: Boolean(visiblePost?.position),
    }),
    [commentId, visiblePost?.position],
  );
  useSocialScreenAnalytics(SocialEvent.Screen.POST_VIEWED, {
    source: SocialEvent.Source.DEEPLINK,
    outcome: visiblePost ? SocialEvent.Outcome.CONTENT : null,
    properties,
    isActive: Boolean(visiblePost),
  });

  const showLoadError =
    !visiblePost &&
    !unavailable &&
    ((!isLoading && !isCheckingBlocks) || !isOnline);
  const loadErrorMessage = strings(
    isOnline
      ? 'social_leaderboard.post_page.load_error'
      : 'social_leaderboard.post_page.offline',
  );
  // Screen readers do not hear the error on their own; iOS ignores live regions.
  useEffect(() => {
    if (showLoadError) {
      AccessibilityInfo.announceForAccessibility(loadErrorMessage);
    }
  }, [loadErrorMessage, showLoadError]);

  const goToFeed = (): void =>
    popToSocialTab(navigation, { initialTab: 'trending' });
  const goBack = (): void => {
    if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      goToFeed();
    }
  };
  const viewUnavailableAuthor = (): void => {
    if (unavailableAuthorId) {
      navigateToSocialV1Profile(navigation, { traderId: unavailableAuthorId });
    }
  };

  return (
    <SafeAreaView
      edges={['left', 'right', 'bottom']}
      style={tw.style('flex-1 bg-default')}
    >
      <HeaderStandardGlass
        isGlass={false}
        isFloating={false}
        includesTopInset
        onBack={goBack}
      />
      {visiblePost ? (
        <LoadedPost
          post={visiblePost}
          showGif={
            isOnline && network !== 'SLOW_CELLULAR' && hardware !== 'LOW'
          }
        />
      ) : unavailable ? (
        <Box className="flex-1 justify-center gap-4 p-4">
          <Text variant={TextVariant.HeadingLg} accessibilityRole="header">
            {strings('social_leaderboard.post_page.unavailable')}
          </Text>
          {unavailableAuthorId && (
            <Button
              variant={ButtonVariant.Secondary}
              onPress={viewUnavailableAuthor}
            >
              {profile?.profile.name
                ? strings('social_leaderboard.post_page.view_author', {
                    author: profile.profile.name,
                  })
                : strings('social_leaderboard.post_page.view_profile')}
            </Button>
          )}
          <Button variant={ButtonVariant.Primary} onPress={goToFeed}>
            {strings('social_leaderboard.post_page.go_to_feed')}
          </Button>
        </Box>
      ) : (
        <Box className="gap-4 p-4">
          {hardware !== 'LOW' ? (
            <SocialFeedPostSkeleton index={0} />
          ) : (
            <Box
              className="h-40 rounded-xl bg-muted"
              testID={SOCIAL_POST_PAGE_LOADING_PLACEHOLDER_TEST_ID}
            />
          )}
          {showLoadError && (
            <>
              <Text variant={TextVariant.BodyMd} accessibilityRole="alert">
                {loadErrorMessage}
              </Text>
              <Button
                variant={ButtonVariant.Secondary}
                isDisabled={!isOnline}
                onPress={retry}
              >
                {strings('social_leaderboard.post_page.retry')}
              </Button>
            </>
          )}
        </Box>
      )}
    </SafeAreaView>
  );
};

const SocialPostPage: React.FC = () => {
  const { params } =
    useRoute<RouteProp<RootStackParamList, typeof Routes.SOCIAL.POST_PAGE>>();
  // Hosts this page's options sheet, so the post and the sheet share hidden
  // and blocked state the same way the feed does.
  return (
    <SocialEntryOptionsProvider>
      <SocialPostContent key={params.commentId} {...params} />
    </SocialEntryOptionsProvider>
  );
};

export default SocialPostPage;
