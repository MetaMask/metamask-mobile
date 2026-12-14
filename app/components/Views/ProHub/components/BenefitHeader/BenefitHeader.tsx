import React from 'react';
import { Pressable } from 'react-native';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';

export interface BenefitHeaderProps {
  title: string;
  /** Label at the right of the title, such as `7% APY`. It is green. */
  headerLabel?: string;
  /** Opens the detail screen. The title and arrow become a button. */
  onPress?: () => void;
  /** Prefix of the test IDs. They end in `-title` and `-header-label`. */
  testID: string;
  /** Test ID of the title and arrow button. */
  linkTestID?: string;
}

/**
 * Header line of a benefit row or card. The title has an arrow icon after it.
 * The green label sits at the right.
 */
const BenefitHeader = ({
  title,
  headerLabel,
  onPress,
  testID,
  linkTestID,
}: BenefitHeaderProps) => (
  <Box
    flexDirection={BoxFlexDirection.Row}
    alignItems={BoxAlignItems.Center}
    justifyContent={BoxJustifyContent.Between}
  >
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      testID={linkTestID}
    >
      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        className="gap-x-1"
      >
        <Text
          variant={TextVariant.HeadingMd}
          color={TextColor.TextDefault}
          testID={`${testID}-title`}
        >
          {title}
        </Text>
        <Icon
          name={IconName.ArrowRight}
          size={IconSize.Lg}
          color={IconColor.IconDefault}
        />
      </Box>
    </Pressable>
    {headerLabel ? (
      <Text
        variant={TextVariant.BodyMd}
        color={TextColor.SuccessDefault}
        testID={`${testID}-header-label`}
      >
        {headerLabel}
      </Text>
    ) : null}
  </Box>
);

export default BenefitHeader;
