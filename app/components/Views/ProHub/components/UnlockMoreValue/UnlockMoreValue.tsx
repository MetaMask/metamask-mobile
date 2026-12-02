import React from 'react';
import { Image, View } from 'react-native';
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
import { strings } from '../../../../../../locales/i18n';
import OrangeCardBackground from '../../../../../images/orange-card-background.svg';
import orangeCard from '../../../../../images/orange-card.png';
import { ProHubTestIds } from '../../ProHub.testIds';

interface UnlockMoreValueProps {
  onPress: () => void;
  /** True during a free trial, when the card is not available yet. */
  isSubscriptionTrialing?: boolean;
  /** Cashback rate shown in the copy, such as `4%`. */
  cashbackRate: string;
}

// The banner is a 361 x 288 Figma group: a gradient shape (361 x 161, flipped
// across the vertical axis, 53 below the group top) with the card (288 x 288)
// on top. Every offset below is a share of the group width, so the art scales
// with the card width. Margin percentages resolve against the parent width,
// also for the vertical offsets. The card offset of -12 matches the render of
// the Figma frame, where the card art sits above its node box.
// Figma sets the title text box to 32.
const TITLE_STYLE = { lineHeight: 32 } as const;

const GROUP_WIDTH = 361;
const toPercent = (value: number): `${number}%` =>
  `${(value / GROUP_WIDTH) * 100}%`;

// Figma lays the section out at fixed offsets in a 361 wide frame: the title
// ends at 32, the copy starts at 261, and the group starts at 11. With a 16
// gap on each side of the banner slot, the slot spans 48 to 245 (197 tall).
// The slot is 7 taller, which puts the copy 20 below the card, as in Figma.
// The group is taller than the slot, so it starts 40 above it and overlaps the
// transparent area around the title and the copy, as in the design.
const BANNER_SLOT_STYLE = { width: '100%', aspectRatio: 361 / 204 } as const;
const BANNER_GROUP_STYLE = {
  position: 'absolute',
  left: 0,
  top: 0,
  marginTop: toPercent(-40),
  width: '100%',
  aspectRatio: 361 / 288,
} as const;
const BANNER_BACKGROUND_STYLE = {
  position: 'absolute',
  left: 0,
  top: 0,
  marginTop: toPercent(53),
  width: '100%',
  aspectRatio: 361 / 161,
  transform: [{ scaleX: -1 }],
} as const;
const BANNER_CARD_IMAGE_STYLE = { width: '100%', height: '100%' } as const;
const BANNER_CARD_STYLE = {
  position: 'absolute',
  left: 0,
  top: 0,
  marginLeft: toPercent(30),
  marginTop: toPercent(-12),
  width: toPercent(288),
  aspectRatio: 1,
} as const;

/**
 * Card upsell for annual members: banner art, a line of copy, and one action.
 * During a free trial the copy explains the unlock and the action is disabled.
 */
const UnlockMoreValue = ({
  onPress,
  isSubscriptionTrialing = false,
  cashbackRate,
}: UnlockMoreValueProps) => (
  <Box className="gap-y-4" testID={ProHubTestIds.UNLOCK_MORE_VALUE}>
    <Text
      variant={TextVariant.HeadingLg}
      color={TextColor.TextDefault}
      style={TITLE_STYLE}
      accessibilityRole="header"
      testID={ProHubTestIds.UNLOCK_MORE_VALUE_TITLE}
    >
      {strings('pro_hub.unlock_more_value.title')}
    </Text>

    <View
      style={BANNER_SLOT_STYLE}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    >
      <View style={BANNER_GROUP_STYLE}>
        <View style={BANNER_BACKGROUND_STYLE}>
          <OrangeCardBackground
            name="orange-card-background"
            width="100%"
            height="100%"
          />
        </View>
        <View style={BANNER_CARD_STYLE}>
          <Image
            source={orangeCard}
            style={BANNER_CARD_IMAGE_STYLE}
            resizeMode="contain"
            accessible={false}
          />
        </View>
      </View>
    </View>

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

export default UnlockMoreValue;
