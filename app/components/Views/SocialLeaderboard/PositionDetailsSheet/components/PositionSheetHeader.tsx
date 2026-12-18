import React, { useCallback } from 'react';
import { Pressable } from 'react-native';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  Button,
  ButtonIcon,
  ButtonIconSize,
  ButtonIconVariant,
  ButtonSize,
  ButtonVariant,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../../locales/i18n';
import ProfileVerifiedBadge from '../../../../UI/SocialFeed/components/ProfileVerifiedBadge';
import TraderAvatar from '../../../../UI/SocialFeed/components/TraderAvatar';
import type { SocialV1FeedAuthor } from '../../../../UI/SocialFeed/types';
import { useFollowToggle } from '../../../../hooks/useFollowToggle';
import { SocialEvent } from '../../analytics';
import { useFollowWithNotificationSetup } from '../../hooks/useFollowWithNotificationSetup';
import ShareButtonSpinner from '../../components/ShareButtonSpinner';
import { PositionDetailsSheetSelectorsIDs } from '../PositionDetailsSheet.testIds';

const AVATAR_SIZE = 24;

export interface PositionSheetHeaderProps {
  author: SocialV1FeedAuthor;
  /** The viewer's own post: no Follow button. */
  isOwnPost: boolean;
  /** Dismisses the sheet, then opens the trader profile page. */
  onPressTrader: () => void;
  /** Shares a link to the position. No share button when absent. */
  onShare?: () => void;
  /** Shows a spinner in place of the share button while the link is made. */
  isSharing?: boolean;
  /**
   * Runs Follow's onboarding navigation, so the sheet can close first and
   * onboarding opens full screen.
   */
  runNavigation?: (navigate: () => void) => void;
  /** Shows a leading back button. No back button when absent. */
  onBack?: () => void;
}

const PositionSheetHeader = ({
  author,
  isOwnPost,
  onPressTrader,
  onShare,
  isSharing = false,
  runNavigation,
  onBack,
}: PositionSheetHeaderProps): React.JSX.Element => {
  const tw = useTailwind();
  const { isFollowing, isFollowReady, toggleFollow } = useFollowToggle(
    author.id,
  );
  const { followWithSetup } = useFollowWithNotificationSetup({
    screenName: SocialEvent.Screen.POSITION_DETAILS_SHEET,
    requireSocialTerms: true,
    requireSocialProfile: true,
    runNavigation,
  });

  const handleFollowPress = useCallback(
    () =>
      followWithSetup(
        isFollowing,
        () =>
          toggleFollow({
            source: 'trader_feed',
            traderAddress: author.address ?? '',
            traderUsername: author.username,
            traderAvatarUri: author.avatarUri,
          }),
        author.username,
      ).catch(() => undefined),
    [followWithSetup, isFollowing, toggleFollow, author],
  );

  return (
    <Box
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Center}
      className="justify-between border-b border-muted px-4 py-2"
      testID={PositionDetailsSheetSelectorsIDs.HEADER}
    >
      {onBack ? (
        <ButtonIcon
          iconName={IconName.ArrowLeft}
          size={ButtonIconSize.Md}
          iconProps={{ color: IconColor.IconDefault }}
          onPress={onBack}
          accessibilityLabel={strings('navigation.back')}
          testID={PositionDetailsSheetSelectorsIDs.BACK_BUTTON}
          className="-ml-1 mr-2"
        />
      ) : null}
      <Pressable
        onPress={onPressTrader}
        accessibilityRole="button"
        accessibilityLabel={author.username}
        testID={PositionDetailsSheetSelectorsIDs.IDENTITY}
        style={tw.style('flex-row items-center gap-2 min-w-0 flex-1 mr-2')}
      >
        <TraderAvatar
          imageUrl={author.avatarUri}
          address={author.address}
          profileId={author.id}
          size={AVATAR_SIZE}
          recyclingKey={author.id}
        />
        <Box
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Center}
          gap={1}
          className="min-w-0 shrink"
        >
          <Text
            variant={TextVariant.HeadingSm}
            numberOfLines={1}
            className="shrink"
            testID={PositionDetailsSheetSelectorsIDs.TITLE}
          >
            {author.username}
          </Text>
          {author.verified ? (
            <ProfileVerifiedBadge
              testID={PositionDetailsSheetSelectorsIDs.VERIFIED_BADGE}
            />
          ) : null}
          <Icon
            name={IconName.ArrowRight}
            size={IconSize.Sm}
            color={IconColor.IconAlternative}
          />
        </Box>
      </Pressable>

      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        gap={2}
        className="shrink-0"
      >
        {onShare && isSharing ? (
          <Box className="size-10 items-center justify-center">
            <ShareButtonSpinner
              testID={PositionDetailsSheetSelectorsIDs.SHARE_SPINNER}
            />
          </Box>
        ) : onShare ? (
          <ButtonIcon
            iconName={IconName.Share}
            variant={ButtonIconVariant.Filled}
            size={ButtonIconSize.Lg}
            iconProps={{ color: IconColor.IconDefault, size: IconSize.Md }}
            onPress={onShare}
            accessibilityLabel={strings('social.profile.share_position')}
            testID={PositionDetailsSheetSelectorsIDs.SHARE_BUTTON}
          />
        ) : null}
        {isOwnPost || !isFollowReady ? null : (
          <Button
            variant={ButtonVariant.Secondary}
            size={ButtonSize.Md}
            onPress={handleFollowPress}
            testID={PositionDetailsSheetSelectorsIDs.FOLLOW_BUTTON}
          >
            {strings(
              isFollowing
                ? 'social_leaderboard.position_sheet.following'
                : 'social_leaderboard.position_sheet.follow',
            )}
          </Button>
        )}
      </Box>
    </Box>
  );
};

export default PositionSheetHeader;
