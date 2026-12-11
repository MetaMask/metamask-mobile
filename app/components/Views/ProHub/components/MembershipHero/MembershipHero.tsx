import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  FontFamily,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  SensitiveText,
  SensitiveTextLength,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import { ProHubTestIds } from '../../ProHub.testIds';
import { hasPositiveEarnings } from '../../ProHub.utils';

interface MembershipHeroProps {
  /** Formatted membership value, such as `+$192.34`. */
  amount: string;
  /** When true, masks the amount. */
  privacyMode?: boolean;
  /** Opens the membership value screen from the "Membership value" row. */
  onPress?: () => void;
}

const styles = StyleSheet.create({
  link: { alignSelf: 'flex-start' },
});

/**
 * Title and headline value at the top of Pro Hub. The value is green when
 * above zero and alternative grey at zero, as in the Figma design.
 */
const MembershipHero = ({
  amount,
  privacyMode = false,
  onPress,
}: MembershipHeroProps) => (
  <Box testID={ProHubTestIds.HERO}>
    <Text
      variant={TextVariant.HeadingLg}
      color={TextColor.TextDefault}
      accessibilityRole="header"
      testID={ProHubTestIds.HERO_TITLE}
    >
      {strings('pro_hub.title')}
    </Text>
    <SensitiveText
      variant={TextVariant.AmountDisplayLg}
      fontFamily={FontFamily.Hero}
      color={
        hasPositiveEarnings(amount)
          ? TextColor.SuccessDefault
          : TextColor.TextAlternative
      }
      className="mt-2"
      isHidden={privacyMode}
      length={SensitiveTextLength.Medium}
      testID={ProHubTestIds.HERO_VALUE}
    >
      {amount}
    </SensitiveText>
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      hitSlop={8}
      style={styles.link}
      testID={ProHubTestIds.HERO_VALUE_LINK}
    >
      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        className="mt-1 gap-x-1"
      >
        <Text
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Medium}
          color={TextColor.TextAlternative}
          testID={ProHubTestIds.HERO_VALUE_LABEL}
        >
          {strings('pro_hub.membership_value')}
        </Text>
        <Icon
          name={IconName.ArrowRight}
          size={IconSize.Md}
          color={IconColor.IconAlternative}
        />
      </Box>
    </Pressable>
  </Box>
);

export default MembershipHero;
