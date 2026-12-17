import React from 'react';
import { Pressable, ScrollView } from 'react-native';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { GlassContainer } from 'expo-glass-effect';
import CapsuleGlass from '../../../../component-library/components-temp/CapsuleGlass';
import { useLiquidGlass } from '../../../../component-library/hooks/useLiquidGlass';
import { colorWithOpacity } from '../../../../util/colors/colorWithOpacity';
import { useTheme } from '../../../../util/theme';
import { AppThemeKey } from '../../../../util/theme/models';

const PILL_GLASS_SPACING = 8;
const ACTIVE_GLASS_TINT_OPACITY_DARK = 0.55;
const ACTIVE_GLASS_TINT_OPACITY_LIGHT = 0.1;

export interface PillOption {
  key: string;
  name: string;
}

interface PillRowProps {
  pills: PillOption[];
  activeKey: string;
  onSelect: (key: string) => void;
  testIdPrefix?: string;
}

const PillRow: React.FC<PillRowProps> = ({
  pills,
  activeKey,
  onSelect,
  testIdPrefix = 'pill-row',
}) => {
  const tw = useTailwind();
  const { colors, themeAppearance } = useTheme();
  const { isGlassEnabled } = useLiquidGlass();

  const glassActiveTint =
    themeAppearance === AppThemeKey.dark
      ? colorWithOpacity(
          colors.background.default,
          ACTIVE_GLASS_TINT_OPACITY_DARK,
        )
      : colorWithOpacity(colors.icon.default, ACTIVE_GLASS_TINT_OPACITY_LIGHT);
  const activeTintColor = isGlassEnabled
    ? glassActiveTint
    : colors.background.subsection;

  const pillItems = pills.map((pill) => {
    const isSelected = activeKey === pill.key;
    return (
      <CapsuleGlass
        key={pill.key}
        tintColor={isSelected ? activeTintColor : undefined}
        className="h-9 px-0"
      >
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: isSelected }}
          onPress={() => onSelect(pill.key)}
          testID={`${testIdPrefix}-pill-${pill.key}`}
          style={tw.style(
            'h-9 flex-row items-center self-stretch overflow-hidden rounded-full px-3.5',
          )}
        >
          <Text
            variant={TextVariant.BodySm}
            fontWeight={isSelected ? FontWeight.Medium : FontWeight.Regular}
            color={
              isSelected ? TextColor.TextDefault : TextColor.TextAlternative
            }
            testID={`${testIdPrefix}-pill-label-${pill.key}`}
          >
            {pill.name}
          </Text>
        </Pressable>
      </CapsuleGlass>
    );
  });

  return (
    <Box>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        testID={`${testIdPrefix}-pills`}
        style={tw.style('overflow-visible')}
        contentContainerStyle={tw.style('px-4 py-3')}
      >
        {isGlassEnabled ? (
          <GlassContainer
            spacing={PILL_GLASS_SPACING}
            style={tw.style('flex-row items-center gap-2')}
          >
            {pillItems}
          </GlassContainer>
        ) : (
          <Box
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Center}
            className="gap-2"
          >
            {pillItems}
          </Box>
        )}
      </ScrollView>
    </Box>
  );
};

export default PillRow;
