import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '../../../../util/theme';
import ArrowsDownUpIcon from './ArrowsDownUpIcon';
import {
  BadgeStatus,
  BadgeStatusStatus,
  BadgeWrapper,
  BadgeWrapperPosition,
  BadgeWrapperPositionAnchorShape,
  ButtonAnimated,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';

import {
  TAB_BAR_FLOATING_ACTIVE_BORDER_OPACITY,
  TAB_BAR_FLOATING_ACTIVE_FILL_OPACITY_DARK,
  TAB_BAR_FLOATING_ACTIVE_FILL_OPACITY_LIGHT,
  TAB_BAR_FLOATING_ICON_SIZE,
  TAB_BAR_FLOATING_LABEL_FONT_SIZE,
  TAB_BAR_FLOATING_LABEL_LINE_HEIGHT,
} from './TabBarFloating.constants';

export interface TabBarFloatingItemProps {
  iconName: IconName;
  /** TMCU-1969 prototype: draw the Phosphor arrows-down-up glyph instead. */
  usesArrowsDownUpIcon?: boolean;
  label: string;
  isActive: boolean;
  onPress: () => void;
  testID?: string;
  showNewBadge?: boolean;
  newBadgeTestID?: string;
}

const TabBarFloatingItem = ({
  iconName,
  usesArrowsDownUpIcon = false,
  label,
  isActive,
  onPress,
  testID,
  showNewBadge = false,
  newBadgeTestID,
}: TabBarFloatingItemProps) => {
  const tw = useTailwind();
  const { colors, themeAppearance } = useTheme();

  // Glass, not a solid fill: the bar's chrome material should read through the
  // active tab, so the pill is a low-alpha tint of the scheme's foreground
  // colour (light over dark glass, dark over light glass) ringed by a hairline.
  // The same token drives the icon, so the fill always harmonises with the
  // glyphs it sits behind.
  const isDark = themeAppearance === 'dark';
  const activeFillOpacity = isDark
    ? TAB_BAR_FLOATING_ACTIVE_FILL_OPACITY_DARK
    : TAB_BAR_FLOATING_ACTIVE_FILL_OPACITY_LIGHT;

  return (
    <ButtonAnimated
      onPress={onPress}
      style={tw.style(
        'flex-1 items-center justify-center self-stretch overflow-hidden rounded-full py-1',
        !isActive && 'bg-transparent',
      )}
      testID={testID}
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ selected: isActive }}
      accessible
    >
      {isActive && (
        <>
          {/* Translucent tint: the foreground token at low alpha lets the
              bar's blur show through, so the pill reads as etched glass. */}
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              {
                backgroundColor: colors.icon.default,
                opacity: activeFillOpacity,
              },
            ]}
          />
          {/* A faint hairline of the same token catches the capsule's edge. */}
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              tw.style('rounded-full border'),
              {
                borderColor: colors.icon.default,
                opacity: TAB_BAR_FLOATING_ACTIVE_BORDER_OPACITY,
              },
            ]}
          />
        </>
      )}
      <BadgeWrapper
        className="self-center"
        position={BadgeWrapperPosition.TopRight}
        positionAnchorShape={BadgeWrapperPositionAnchorShape.Circular}
        badge={
          showNewBadge ? (
            <BadgeStatus
              status={BadgeStatusStatus.Active}
              className="translate-x-1"
              testID={newBadgeTestID}
            />
          ) : null
        }
      >
        {usesArrowsDownUpIcon ? (
          <ArrowsDownUpIcon
            size={24}
            color={isActive ? colors.icon.default : colors.icon.alternative}
          />
        ) : (
          <Icon
            name={iconName}
            size={TAB_BAR_FLOATING_ICON_SIZE}
            color={isActive ? IconColor.IconDefault : IconColor.IconAlternative}
          />
        )}
      </BadgeWrapper>
      <Text
        variant={TextVariant.BodyXs}
        fontWeight={isActive ? FontWeight.Medium : FontWeight.Regular}
        color={isActive ? TextColor.TextDefault : TextColor.TextAlternative}
        numberOfLines={1}
        className="mt-0.5 text-center"
        // The variant's own 12/20 ramp is too tall for the bar; only the size
        // is overridden so weight and colour still come from the design system.
        style={{
          fontSize: TAB_BAR_FLOATING_LABEL_FONT_SIZE,
          lineHeight: TAB_BAR_FLOATING_LABEL_LINE_HEIGHT,
        }}
        maxFontSizeMultiplier={1}
      >
        {label}
      </Text>
    </ButtonAnimated>
  );
};

export default TabBarFloatingItem;
