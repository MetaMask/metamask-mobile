import React from 'react';
import { Image, Pressable } from 'react-native';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  Button,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';

// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import ProfileAvatar from '../../../components/Views/SocialLeaderboard/MyProfileView/components/ProfileAvatar';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { useMyProfile } from '../../../components/Views/SocialLeaderboard/MyProfileView/hooks/useMyProfile';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { MOCK_PROFILE } from '../../../../hooks/prototypeProfileState';
import fox from '../../../images/fox.png';

export interface AccountSelectorProfileSectionProps {
  /** Prototype toggle: no-profile vs with-profile. */
  hasProfile: boolean;
  /** Flips the shared prototype toggle to `true`. */
  onCreateProfile: () => void;
  /** Navigates to the social profile. */
  onPressProfile: () => void;
}

/**
 * TMCU-1969 prototype: the identity block shown above the account list in the
 * account selector sheet. With a profile, the whole block is a single tappable
 * entry point to the full profile screen; secondary actions (share) live there
 * and in context menus rather than as always-on buttons here.
 *
 * Left-aligned to match the identity block in the accounts menu.
 */
const AccountSelectorProfileSection = ({
  hasProfile,
  onCreateProfile,
  onPressProfile,
}: AccountSelectorProfileSectionProps) => {
  const tw = useTailwind();
  const { profile: socialProfile } = useMyProfile({ enabled: hasProfile });

  return (
    <Box
      flexDirection={BoxFlexDirection.Column}
      alignItems={BoxAlignItems.Start}
      style={tw.style('items-start px-4 pt-2 pb-5')}
    >
      {hasProfile ? (
        <Pressable
          onPress={onPressProfile}
          accessibilityRole="button"
          accessibilityLabel="View profile"
          style={({ pressed }) => [
            tw.style('w-full items-start'),
            pressed && tw.style('opacity-70'),
          ]}
        >
          <ProfileAvatar
            imageUrl={socialProfile?.imageUrl}
            avatarPresetId={socialProfile?.avatarPresetId}
            avatarBackgroundId={socialProfile?.avatarBackgroundId}
            diameter={56}
          />
          <Box
            flexDirection={BoxFlexDirection.Column}
            alignItems={BoxAlignItems.Start}
            style={tw.style('mt-4 items-start gap-1')}
          >
            <Text
              variant={TextVariant.HeadingMd}
              fontWeight={FontWeight.Medium}
              color={TextColor.TextDefault}
            >
              {socialProfile?.displayName ?? MOCK_PROFILE.name}
            </Text>
            <Box
              flexDirection={BoxFlexDirection.Row}
              alignItems={BoxAlignItems.Center}
              style={tw.style('flex-row items-center gap-1')}
            >
              <Text
                variant={TextVariant.BodyMd}
                color={TextColor.TextAlternative}
              >
                {socialProfile?.handle
                  ? `@${socialProfile.handle}`
                  : MOCK_PROFILE.handle}
              </Text>
              <Icon
                name={IconName.ArrowRight}
                size={IconSize.Sm}
                color={IconColor.IconAlternative}
              />
            </Box>
          </Box>
        </Pressable>
      ) : (
        <>
          <Box
            alignItems={BoxAlignItems.Center}
            justifyContent={BoxJustifyContent.Center}
            style={tw.style(
              'size-14 items-center justify-center rounded-full overflow-hidden bg-section',
            )}
          >
            <Image
              source={fox}
              style={tw.style('size-10')}
              resizeMode="contain"
            />
          </Box>
          <Box
            flexDirection={BoxFlexDirection.Column}
            alignItems={BoxAlignItems.Start}
            style={tw.style('mt-4 items-start gap-1')}
          >
            <Text
              variant={TextVariant.HeadingMd}
              fontWeight={FontWeight.Medium}
              color={TextColor.TextDefault}
            >
              Create your profile
            </Text>
            <Text
              variant={TextVariant.BodyMd}
              color={TextColor.TextAlternative}
            >
              Social trading is here
            </Text>
          </Box>
          <Box style={tw.style('mt-4')}>
            <Button
              variant={ButtonVariant.Secondary}
              size={ButtonSize.Md}
              onPress={onCreateProfile}
            >
              Create profile
            </Button>
          </Box>
        </>
      )}
    </Box>
  );
};

export default React.memo(AccountSelectorProfileSection);
