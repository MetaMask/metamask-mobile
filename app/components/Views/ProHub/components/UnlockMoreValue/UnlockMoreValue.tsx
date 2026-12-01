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

// The banner asset is 722 x 370 px, drawn at 361 x 185 pt.
const BANNER_STYLE = { width: '100%', aspectRatio: 722 / 370 } as const;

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
      testID={ProHubTestIds.UNLOCK_MORE_VALUE_TITLE}
    >
      {strings('pro_hub.unlock_more_value.title')}
    </Text>

    <Image
      source={orangeBanner}
      style={BANNER_STYLE}
      resizeMode="contain"
      accessible={false}
    />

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
