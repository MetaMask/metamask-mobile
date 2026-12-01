import React from 'react';
import { StyleSheet, View } from 'react-native';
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
  testID: string;
}

// Card outline from the Figma "Vector 4096" asset. The path spans
// x 12..184 and y 10..166, which is the 172 x 156 card.
const CARD_PATH =
  'M12 111.941V22C12 15.3726 17.3726 10 24 10H142.688C146.064 10 149.283 11.4218 151.557 13.9167L180.869 46.0779C182.883 48.2881 184 51.1707 184 54.1612V154C184 160.627 178.627 166 172 166L24 166C17.3726 166 12 160.627 12 154V111.941Z';
const CARD_VIEW_BOX = '12 10 172 156';

const styles = StyleSheet.create({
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
const CardShape = ({ isFlipped }: { isFlipped: boolean }) => (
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
          <Stop offset="0" stopColor="white" stopOpacity="0.035" />
          <Stop offset="0.15" stopColor="white" stopOpacity="0" />
          <Stop offset="0.85" stopColor="white" stopOpacity="0" />
          <Stop offset="1" stopColor="white" stopOpacity="0.035" />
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
          <Stop offset="0" stopColor="white" stopOpacity="0.03" />
          <Stop offset="0.25" stopColor="white" stopOpacity="0.12" />
          <Stop offset="0.5" stopColor="white" stopOpacity="0.22" />
          <Stop offset="0.75" stopColor="white" stopOpacity="0.12" />
          <Stop offset="1" stopColor="white" stopOpacity="0.03" />
        </LinearGradient>
        {/* The design border is 2 wide and clipped to the inside of the card,
            so 1 shows. */}
        <ClipPath id="benefitCardClip">
          <Path d={CARD_PATH} />
        </ClipPath>
      </Defs>
      <Path d={CARD_PATH} fill="white" fillOpacity={0.125} />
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
  testID,
}: BenefitCardProps) => (
  <Box className="h-[156px] flex-1" testID={testID}>
    <CardShape isFlipped={isFlipped} />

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
          color={hasEarnings ? TextColor.SuccessDefault : TextColor.TextDefault}
          className="mt-1"
          testID={`${testID}-earnings`}
        >
          {earnings}
        </Text>
      )}
    </Box>
  </Box>
);

export default BenefitCard;
