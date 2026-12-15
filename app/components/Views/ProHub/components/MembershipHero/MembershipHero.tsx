import MaskedView from '@react-native-masked-view/masked-view';
import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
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
import { colors as commonColors } from '../../../../../styles/common';
import { ProHubTestIds } from '../../ProHub.testIds';
import {
  isActiveMembershipStatus,
  type MembershipBannerModel,
} from '../MembershipBanner/MembershipBanner.utils';

const ORANGE_HERO_GRADIENT_COLORS = [
  commonColors.orangeHubHeroLime,
  commonColors.orangeHubHeroLime,
  commonColors.orangeHubHeroPeach,
  commonColors.orangeHubHeroCoral,
  commonColors.orangeHubHeroBlush,
];
const ORANGE_HERO_GRADIENT_LOCATIONS = [0, 0.4057, 0.5189, 0.6321, 0.9434];
const ORANGE_HERO_GRADIENT_ANGLE = 83;
const ORANGE_HERO_GRADIENT_ANGLE_CENTER = { x: 0.5, y: 0.5 };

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
  hiddenText: { opacity: 0 },
  welcomeText: { fontSize: 60, lineHeight: 60 },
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
      style={styles.welcomeText}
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
      style={styles.welcomeText}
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
            <MaskedView maskElement={earningsMask}>
              <LinearGradient
                colors={ORANGE_HERO_GRADIENT_COLORS}
                locations={ORANGE_HERO_GRADIENT_LOCATIONS}
                useAngle
                angle={ORANGE_HERO_GRADIENT_ANGLE}
                angleCenter={ORANGE_HERO_GRADIENT_ANGLE_CENTER}
              >
                <SensitiveText
                  variant={TextVariant.AmountDisplayLg}
                  fontFamily={FontFamily.Hero}
                  fontWeight={FontWeight.Bold}
                  style={[styles.welcomeText, styles.hiddenText]}
                  isHidden={privacyMode}
                  length={SensitiveTextLength.Medium}
                  importantForAccessibility="no-hide-descendants"
                  accessibilityElementsHidden
                >
                  {amount}
                </SensitiveText>
              </LinearGradient>
            </MaskedView>
          </Box>
        </>
      ) : (
        <MaskedView maskElement={welcomeMask}>
          <LinearGradient
            colors={ORANGE_HERO_GRADIENT_COLORS}
            locations={ORANGE_HERO_GRADIENT_LOCATIONS}
            useAngle
            angle={ORANGE_HERO_GRADIENT_ANGLE}
            angleCenter={ORANGE_HERO_GRADIENT_ANGLE_CENTER}
          >
            <Text
              variant={TextVariant.AmountDisplayLg}
              fontFamily={FontFamily.Hero}
              fontWeight={FontWeight.Bold}
              style={[styles.welcomeText, styles.hiddenText]}
              importantForAccessibility="no-hide-descendants"
              accessibilityElementsHidden
            >
              {strings('pro_hub.welcome_title')}
            </Text>
          </LinearGradient>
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
