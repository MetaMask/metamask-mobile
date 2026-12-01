import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, {
  ClipPath,
  Defs,
  LinearGradient,
  Path,
  Stop,
} from 'react-native-svg';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import { useTheme } from '../../../../../util/theme';
import { AppThemeKey } from '../../../../../util/theme/models';

interface BenefitCardProps {
  title: string;
  /** Rate line under the title, such as `7% APY`. */
  rate: string;
  /** Formatted earnings. Ignored while `isLocked` is true. */
  earnings: string;
  /** Green earnings when above zero. White earnings when zero. */
  hasEarnings?: boolean;
  /** Shows a lock instead of the earnings, as during a free trial. */
  isLocked?: boolean;
  /** Mirrors the card shape top to bottom, so the cut corner swaps sides. */
  isFlipped?: boolean;
  /** Accessibility label for the lock icon. */
  lockLabel?: string;
  /** Opens the earnings screen for this benefit. */
  onPress?: () => void;
  testID: string;
}

// Card outline from the Figma "Vector 4096" asset. The path spans
// x 12..184 and y 10..166, which is the 172 x 156 card.
const CARD_PATH =
  'M12 111.941V22C12 15.3726 17.3726 10 24 10H142.688C146.064 10 149.283 11.4218 151.557 13.9167L180.869 46.0779C182.883 48.2881 184 51.1707 184 54.1612V154C184 160.627 178.627 166 172 166L24 166C17.3726 166 12 160.627 12 154V111.941Z';
const CARD_VIEW_BOX = '12 10 172 156';

/**
 * Card colors per app theme. The dark values come from the Figma design. The
 * light values are our own choice, because the design has no light frame. The
 * light card uses a faint dark tint, since white on a white screen is invisible.
 */
const SHAPE_COLORS = {
  [AppThemeKey.dark]: {
    fill: 'white',
    fillOpacity: 0.125,
    sheen: 'white',
    sheenEdgeOpacity: 0.035,
    border: 'white',
    borderEdgeOpacity: 0.03,
    borderCenterOpacity: 0.22,
  },
  [AppThemeKey.light]: {
    fill: 'black',
    fillOpacity: 0.04,
    sheen: 'black',
    sheenEdgeOpacity: 0.02,
    border: 'black',
    borderEdgeOpacity: 0.03,
    borderCenterOpacity: 0.14,
  },
} as const;

const styles = StyleSheet.create({
  card: {
    height: 156,
    flex: 1,
  },
  shape: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  flipped: {
    transform: [{ scaleY: -1 }],
  },
});

/**
 * Glass card with one cut corner. The shape is drawn with the path from the
 * design, and it stretches to the width of the card.
 */
const CardShape = ({
  isFlipped,
  isDark,
}: {
  isFlipped: boolean;
  isDark: boolean;
}) => {
  const colors = SHAPE_COLORS[isDark ? AppThemeKey.dark : AppThemeKey.light];

  return (
    <View
      style={[styles.shape, isFlipped && styles.flipped]}
      pointerEvents="none"
    >
      <Svg
        width="100%"
        height="100%"
        viewBox={CARD_VIEW_BOX}
        preserveAspectRatio="none"
      >
        <Defs>
          <LinearGradient
            id="benefitCardSheen"
            x1="98"
            y1="10"
            x2="98"
            y2="166"
            gradientUnits="userSpaceOnUse"
          >
            <Stop
              offset="0"
              stopColor={colors.sheen}
              stopOpacity={colors.sheenEdgeOpacity}
            />
            <Stop offset="0.15" stopColor={colors.sheen} stopOpacity={0} />
            <Stop offset="0.85" stopColor={colors.sheen} stopOpacity={0} />
            <Stop
              offset="1"
              stopColor={colors.sheen}
              stopOpacity={colors.sheenEdgeOpacity}
            />
          </LinearGradient>
          {/* The design border is an angular gradient: bright at the top and
            bottom, faint at the sides. A horizontal gradient on the border
            gives the same look, because React Native SVG has no angular
            gradient. */}
          <LinearGradient
            id="benefitCardBorder"
            x1="12"
            y1="0"
            x2="184"
            y2="0"
            gradientUnits="userSpaceOnUse"
          >
            <Stop
              offset="0"
              stopColor={colors.border}
              stopOpacity={colors.borderEdgeOpacity}
            />
            <Stop
              offset="0.25"
              stopColor={colors.border}
              stopOpacity={colors.borderCenterOpacity * 0.55}
            />
            <Stop
              offset="0.5"
              stopColor={colors.border}
              stopOpacity={colors.borderCenterOpacity}
            />
            <Stop
              offset="0.75"
              stopColor={colors.border}
              stopOpacity={colors.borderCenterOpacity * 0.55}
            />
            <Stop
              offset="1"
              stopColor={colors.border}
              stopOpacity={colors.borderEdgeOpacity}
            />
          </LinearGradient>
          {/* The design border is 2 wide and clipped to the inside of the card,
            so 1 shows. */}
          <ClipPath id="benefitCardClip">
            <Path d={CARD_PATH} />
          </ClipPath>
        </Defs>
        <Path
          d={CARD_PATH}
          fill={colors.fill}
          fillOpacity={colors.fillOpacity}
        />
        <Path d={CARD_PATH} fill="url(#benefitCardSheen)" />
        <Path
          d={CARD_PATH}
          fill="none"
          stroke="url(#benefitCardBorder)"
          strokeWidth={2}
          clipPath="url(#benefitCardClip)"
        />
      </Svg>
    </View>
  );
};

/**
 * One benefit of the membership: its name, its rate, and what it earned.
 */
const BenefitCard = ({
  title,
  rate,
  earnings,
  hasEarnings = true,
  isLocked = false,
  isFlipped = false,
  lockLabel,
  onPress,
  testID,
}: BenefitCardProps) => {
  const { themeAppearance } = useTheme();
  const isDark = themeAppearance === AppThemeKey.dark;
  // One screen reader stop for the whole card, such as
  // "Money, 7% APY, Earnings +$4.20". A locked card reads its lock label.
  const accessibilityLabel = [
    title,
    rate,
    isLocked
      ? lockLabel
      : `${strings('pro_hub.your_benefits.earnings')} ${earnings}`,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <Pressable
      style={styles.card}
      onPress={onPress}
      disabled={!onPress}
      testID={testID}
      accessible
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={accessibilityLabel}
    >
      <CardShape isFlipped={isFlipped} isDark={isDark} />

      <Box className="p-4">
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
            color={IconColor.IconAlternative}
          />
        </Box>

        <Text
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Medium}
          color={TextColor.SuccessDefault}
          className="mt-2"
          testID={`${testID}-rate`}
        >
          {rate}
        </Text>

        <Text
          variant={TextVariant.BodyMd}
          color={TextColor.TextAlternative}
          className="mt-4"
        >
          {strings('pro_hub.your_benefits.earnings')}
        </Text>

        {isLocked ? (
          <Box className="mt-1 h-6 justify-center">
            <Icon
              name={IconName.Lock}
              size={IconSize.Md}
              color={IconColor.IconDefault}
              accessibilityLabel={lockLabel}
              testID={`${testID}-lock`}
            />
          </Box>
        ) : (
          <Text
            variant={TextVariant.HeadingSm}
            color={
              hasEarnings ? TextColor.SuccessDefault : TextColor.TextDefault
            }
            className="mt-1"
            testID={`${testID}-earnings`}
          >
            {earnings}
          </Text>
        )}
      </Box>
    </Pressable>
  );
};

export default BenefitCard;
