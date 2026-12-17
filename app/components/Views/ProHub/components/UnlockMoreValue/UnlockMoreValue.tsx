/* eslint-disable @metamask/design-tokens/spacing-grid -- The banner offsets are optical. Each one is a share of the Figma group width, so the art scales with the card. */
import React from 'react';
import { Image } from 'react-native';
import {
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../../locales/i18n';
import orangeCardBackground from '../../../../../images/orange-card-background.png';
import orangeCard from '../../../../../images/orange-card.png';
import { ProHubTestIds } from '../../ProHub.testIds';

interface UnlockMoreValueProps {
  onPress: () => void;
  /** True during a free trial, when the card is not available yet. */
  isSubscriptionTrialing?: boolean;
  /** Cashback rate shown in the copy, such as `4%`. */
  cashbackRate: string;
  /** False on a low-end device. The card art then shows without the gradient. */
  showBannerBackground?: boolean;
}

// The banner is a 361 x 288 Figma group: a gradient shape (361 x 161, 53
// below the group top, exported unflipped as a PNG) with the card (288 x 288)
// on top. Every offset is a share of the group width, so the art scales with
// the card width. Margin percentages resolve against the parent width, also
// for the vertical offsets. The card offset of -12 matches the render of the
// Figma frame, where the card art sits above its node box.
//
// Figma lays the section out at fixed offsets in a 361 wide frame: the title
// ends at 32, the copy starts at 261, and the group starts at 11. With a 16
// gap on each side of the banner slot, the slot spans 48 to 245 (197 tall).
// The slot is 7 taller, which puts the copy 20 below the card, as in Figma.
// The group is taller than the slot, so it starts 40 above it and overlaps the
// transparent area around the title and the copy, as in the design.
//
// Tailwind has no aspect ratio from a fraction, so the ratios are style props.
const BANNER_SLOT_ASPECT = { aspectRatio: 361 / 204 } as const;
const BANNER_GROUP_ASPECT = { aspectRatio: 361 / 288 } as const;
const BANNER_BACKGROUND_ASPECT = { aspectRatio: 361 / 161 } as const;
const BANNER_CARD_ASPECT = { aspectRatio: 1 } as const;

/**
 * Card upsell for annual members: banner art, a line of copy, and one action.
 * During a free trial the copy explains the unlock and the action is disabled.
 */
const UnlockMoreValue = ({
  onPress,
  isSubscriptionTrialing = false,
  cashbackRate,
  showBannerBackground = true,
}: UnlockMoreValueProps) => {
  const tw = useTailwind();

  return (
    <Box className="gap-y-4" testID={ProHubTestIds.UNLOCK_MORE_VALUE}>
      <Text
        variant={TextVariant.HeadingLg}
        color={TextColor.TextDefault}
        accessibilityRole="header"
        testID={ProHubTestIds.UNLOCK_MORE_VALUE_TITLE}
      >
        {strings('pro_hub.unlock_more_value.title')}
      </Text>

      <Box
        className="w-full"
        style={BANNER_SLOT_ASPECT}
        accessible={false}
        importantForAccessibility="no-hide-descendants"
      >
        <Box
          className="absolute left-0 top-0 mt-[-11.08%] w-full"
          style={BANNER_GROUP_ASPECT}
        >
          {showBannerBackground && (
            <Box
              className="absolute left-0 top-0 mt-[14.68%] w-full"
              style={BANNER_BACKGROUND_ASPECT}
            >
              <Image
                source={orangeCardBackground}
                style={tw.style('h-full w-full')}
                resizeMode="stretch"
                accessible={false}
                testID={ProHubTestIds.UNLOCK_MORE_VALUE_BACKGROUND}
              />
            </Box>
          )}
          <Box
            className="absolute left-0 top-0 ml-[8.31%] mt-[-3.32%] w-[79.78%]"
            style={BANNER_CARD_ASPECT}
          >
            <Image
              source={orangeCard}
              style={tw.style('h-full w-full')}
              resizeMode="contain"
              accessible={false}
            />
          </Box>
        </Box>
      </Box>

      <Text
        variant={TextVariant.BodyMd}
        fontWeight={FontWeight.Medium}
        color={TextColor.TextAlternative}
        testID={ProHubTestIds.UNLOCK_MORE_VALUE_DESCRIPTION}
      >
        {isSubscriptionTrialing
          ? strings('pro_hub.unlock_more_value.trial_description')
          : strings('pro_hub.unlock_more_value.description', {
              rate: cashbackRate,
            })}
      </Text>

      <Button
        variant={ButtonVariant.Primary}
        size={ButtonSize.Lg}
        isFullWidth
        isDisabled={isSubscriptionTrialing}
        onPress={onPress}
        testID={ProHubTestIds.GET_CARD_BUTTON}
      >
        {strings('pro_hub.unlock_more_value.cta', { rate: cashbackRate })}
      </Button>
    </Box>
  );
};

export default UnlockMoreValue;
