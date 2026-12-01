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
import orangeBanner from '../../../../../images/orange-banner.png';
import { ProHubTestIds } from '../../ProHub.testIds';

interface UnlockMoreValueProps {
  onPress: () => void;
  /** True during a free trial, when the card is not available yet. */
  isSubscriptionTrialing?: boolean;
  /** Cashback rate shown in the copy, such as `4%`. */
  cashbackRate: string;
}

// The banner asset is 722 x 370 px. The frame sets the size from the card
// width. The image fills the frame, so it can never grow past the screen.
const BANNER_FRAME_STYLE = { width: '100%', aspectRatio: 722 / 370 } as const;
const BANNER_IMAGE_STYLE = {
  position: 'absolute',
  top: 0,
  left: 0,
  right: 0,
  bottom: 0,
  width: '100%',
  height: '100%',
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
      accessibilityRole="header"
      testID={ProHubTestIds.UNLOCK_MORE_VALUE_TITLE}
    >
      {strings('pro_hub.unlock_more_value.title')}
    </Text>

    <View style={BANNER_FRAME_STYLE}>
      <Image
        source={orangeBanner}
        style={BANNER_IMAGE_STYLE}
        resizeMode="contain"
        accessible={false}
      />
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
