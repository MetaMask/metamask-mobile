import MaskedView from '@react-native-masked-view/masked-view';
import React from 'react';
import { Image, Pressable, StyleSheet } from 'react-native';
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
  Tag,
  TagSeverity,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import orangeHeroTextFill from '../../../../../images/orange-hero-text-fill.png';
import { ProHubTestIds } from '../../ProHub.testIds';
import {
  isActiveMembershipStatus,
  type MembershipBannerModel,
} from '../MembershipBanner/MembershipBanner.utils';

interface MembershipHeroProps {
  /** Formatted membership value, such as `+$192.34`. */
  amount: string;
  /** Membership banner model used to show the Active / Inactive tag. */
  membershipStatusModel?: MembershipBannerModel;
  /** When true, masks the amount. */
  privacyMode?: boolean;
  /** Opens the membership value screen from the "Membership value" row. */
  onPress?: () => void;
}

const styles = StyleSheet.create({
  link: { alignSelf: 'flex-start' },
  maskedText: { alignSelf: 'flex-start' },
  fillContainer: { position: 'relative' },
  fillImage: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
  },
  hiddenText: { opacity: 0 },
  heroDisplayText: { fontSize: 60, lineHeight: 60 },
});

/** True when formatted earnings are at least $0.01 (excludes $0.00, <$0.01, and placeholders). */
const hasHeroEarnings = (formattedAmount: string): boolean =>
  /^\+?\$/.test(formattedAmount) && !/^\+?\$0\.00$/.test(formattedAmount);

/**
 * Hero at the top of Pro Hub. Shows gradient "Welcome to Orange" when there are
 * no earnings >= $0.01, or "MetaMask Orange" + status tag + gradient earnings
 * when earnings are >= $0.01.
 */
const MembershipHero = ({
  amount,
  membershipStatusModel,
  privacyMode = false,
  onPress,
}: MembershipHeroProps) => {
  const showEarnings = hasHeroEarnings(amount);
  const isActive = membershipStatusModel
    ? isActiveMembershipStatus(membershipStatusModel)
    : true;
  const statusLabelKey = isActive
    ? 'pro_hub.membership_status.active'
    : 'pro_hub.membership_status.deactivated';

  const welcomeMask = (
    <Text
      variant={TextVariant.AmountDisplayLg}
      fontFamily={FontFamily.Hero}
      fontWeight={FontWeight.Bold}
      color={TextColor.TextDefault}
      style={styles.heroDisplayText}
      accessibilityRole="header"
      testID={ProHubTestIds.HERO_TITLE}
    >
      {strings('pro_hub.welcome_title')}
    </Text>
  );

  const earningsMask = (
    <SensitiveText
      variant={TextVariant.AmountDisplayLg}
      fontFamily={FontFamily.Hero}
      fontWeight={FontWeight.Bold}
      color={TextColor.TextDefault}
      style={styles.heroDisplayText}
      isHidden={privacyMode}
      length={SensitiveTextLength.Medium}
      testID={ProHubTestIds.HERO_VALUE}
    >
      {amount}
    </SensitiveText>
  );

  return (
    <Box testID={ProHubTestIds.HERO}>
      {showEarnings ? (
        <>
          <Box
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Center}
            className="gap-x-2"
          >
            <Text
              variant={TextVariant.HeadingLg}
              color={TextColor.TextDefault}
              accessibilityRole="header"
              testID={ProHubTestIds.HERO_TITLE}
            >
              {strings('pro_hub.title')}
            </Text>
            {membershipStatusModel ? (
              <Tag
                severity={isActive ? TagSeverity.Success : TagSeverity.Neutral}
                testID={ProHubTestIds.MEMBERSHIP_STATUS_PILL}
              >
                {strings(statusLabelKey)}
              </Tag>
            ) : null}
          </Box>
          <Box className="mt-2">
            <MaskedView maskElement={earningsMask} style={styles.maskedText}>
              <Box style={styles.fillContainer}>
                <Image
                  source={orangeHeroTextFill}
                  resizeMode="cover"
                  fadeDuration={0}
                  style={styles.fillImage}
                  accessible={false}
                />
                <SensitiveText
                  variant={TextVariant.AmountDisplayLg}
                  fontFamily={FontFamily.Hero}
                  fontWeight={FontWeight.Bold}
                  style={[styles.heroDisplayText, styles.hiddenText]}
                  isHidden={privacyMode}
                  length={SensitiveTextLength.Medium}
                  importantForAccessibility="no-hide-descendants"
                  accessibilityElementsHidden
                >
                  {amount}
                </SensitiveText>
              </Box>
            </MaskedView>
          </Box>
        </>
      ) : (
        <MaskedView maskElement={welcomeMask} style={styles.maskedText}>
          <Box style={styles.fillContainer}>
            <Image
              source={orangeHeroTextFill}
              resizeMode="cover"
              fadeDuration={0}
              style={styles.fillImage}
              accessible={false}
            />
            <Text
              variant={TextVariant.AmountDisplayLg}
              fontFamily={FontFamily.Hero}
              fontWeight={FontWeight.Bold}
              style={[styles.heroDisplayText, styles.hiddenText]}
              importantForAccessibility="no-hide-descendants"
              accessibilityElementsHidden
            >
              {strings('pro_hub.welcome_title')}
            </Text>
          </Box>
        </MaskedView>
      )}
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
          className="mt-2 gap-x-1"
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
};

export default MembershipHero;
