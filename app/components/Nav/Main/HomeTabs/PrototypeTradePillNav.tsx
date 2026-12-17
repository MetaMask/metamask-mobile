import React, { useCallback } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import Animated, { type SharedValue } from 'react-native-reanimated';
import {
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { GlassContainer } from 'expo-glass-effect';

import { strings } from '../../../../../locales/i18n';
import CapsuleGlass from '../../../../component-library/components-temp/CapsuleGlass';
import { useLiquidGlass } from '../../../../component-library/hooks/useLiquidGlass';
import { colorWithOpacity } from '../../../../util/colors/colorWithOpacity';
import { useTheme } from '../../../../util/theme';
import { AppThemeKey } from '../../../../util/theme/models';
import {
  TAB_BAR_FLOATING_LABEL_FONT_SIZE,
  TAB_BAR_FLOATING_LABEL_LINE_HEIGHT,
} from '../../../../component-library/components/Navigation/TabBarFloating/TabBarFloating.constants';
import { useFloatingActionsScrollHide } from '../../../hooks/useFloatingActionsScrollHide';
import { useTabBarTop } from './PrototypeSearchBar';

const TAB_BAR_GAP = 10;
const PILL_GLASS_SPACING = 8;
/** Vertical breathing room so CapsuleGlass's `shadows.size.md` isn't clipped by the ScrollView. */
const SHADOW_BLEED = 12;
/** Extra headroom inside the clip container so the capsule's top shadow isn't clipped. */
const SHADOW_HEADROOM = 24;
const ACTIVE_GLASS_TINT_OPACITY_DARK = 0.55;
const ACTIVE_GLASS_TINT_OPACITY_LIGHT = 0.1;

/** Height of the floating pill nav. */
export const PROTOTYPE_TRADE_PILL_NAV_HEIGHT = 40;

/** Height of the pill nav plus its gap above the tab bar. */
export const PROTOTYPE_TRADE_PILL_NAV_SPACE =
  PROTOTYPE_TRADE_PILL_NAV_HEIGHT + TAB_BAR_GAP;

/** The Trade tab's surfaces. `crypto` is the Swaps view and the default. */
export type TradeSurfaceKey =
  | 'crypto'
  | 'perps'
  | 'predictions'
  | 'collectibles';

interface TradeSurfaceDefinition {
  key: TradeSurfaceKey;
  icon: IconName;
  label: string;
  testID: string;
}

const SURFACES: TradeSurfaceDefinition[] = [
  {
    key: 'crypto',
    icon: IconName.SwapVertical,
    label: strings('asset_overview.swap'),
    testID: 'prototype-trade-pill-crypto',
  },
  {
    key: 'perps',
    icon: IconName.Infinity,
    label: strings('asset_overview.perps_button'),
    testID: 'prototype-trade-pill-perps',
  },
  {
    key: 'predictions',
    icon: IconName.Predictions,
    label: strings('asset_overview.predict_button'),
    testID: 'prototype-trade-pill-predictions',
  },
  {
    key: 'collectibles',
    icon: IconName.Image,
    label: strings('asset_overview.collectibles_button'),
    testID: 'prototype-trade-pill-collectibles',
  },
];

export interface PrototypeTradePillNavProps {
  activeTab: TradeSurfaceKey;
  onSelectTab: (key: TradeSurfaceKey) => void;
  /** Surface keys to hide (feature-flagged off). */
  hiddenTabs?: TradeSurfaceKey[];
  /** Trade tab scroll offset. Omitted off Trade, so the pills stay shown. */
  scrollY?: SharedValue<number>;
}

/**
 * TMCU-1969 prototype: a horizontally scrollable row of frosted-glass pills
 * floating just above the native tab bar, switching the Trade tab's surface.
 * The selected pill uses a subtle translucent neutral Liquid Glass tint (or an
 * opaque neutral surface fill on non-glass fallbacks); unselected pills stay
 * neutral regular glass.
 */
const PrototypeTradePillNav = ({
  activeTab,
  onSelectTab,
  hiddenTabs,
  scrollY,
}: PrototypeTradePillNavProps): React.JSX.Element => {
  const tw = useTailwind();
  const { colors, themeAppearance } = useTheme();
  const { isGlassEnabled } = useLiquidGlass();
  const tabBarTop = useTabBarTop();

  // Slides down just past the clip edge at the top of the tab bar (54px) while
  // fading out, and mirrors the exact transition back up on scroll up.
  const { slideStyle, fadeStyle, isHidden } = useFloatingActionsScrollHide({
    scrollY,
    travel: PROTOTYPE_TRADE_PILL_NAV_SPACE,
  });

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

  const renderPill = useCallback(
    (surface: TradeSurfaceDefinition) => {
      if (hiddenTabs?.includes(surface.key)) {
        return null;
      }
      const isSelected = surface.key === activeTab;
      return (
        <CapsuleGlass
          key={surface.key}
          tintColor={isSelected ? activeTintColor : undefined}
          className="h-10 px-0"
        >
          <Pressable
            onPress={() => onSelectTab(surface.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: isSelected }}
            accessibilityLabel={surface.label}
            testID={surface.testID}
            style={tw.style(
              'h-10 flex-row items-center gap-2 self-stretch overflow-hidden rounded-full px-4',
            )}
          >
            <Icon
              name={surface.icon}
              size={IconSize.Sm}
              color={
                isSelected ? IconColor.IconDefault : IconColor.IconAlternative
              }
            />
            <Text
              variant={TextVariant.BodyXs}
              fontWeight={isSelected ? FontWeight.Medium : FontWeight.Regular}
              color={
                isSelected ? TextColor.TextDefault : TextColor.TextAlternative
              }
              style={{
                fontSize: TAB_BAR_FLOATING_LABEL_FONT_SIZE,
                lineHeight: TAB_BAR_FLOATING_LABEL_LINE_HEIGHT,
              }}
              maxFontSizeMultiplier={1}
            >
              {surface.label}
            </Text>
          </Pressable>
        </CapsuleGlass>
      );
    },
    [activeTab, activeTintColor, hiddenTabs, onSelectTab, tw],
  );

  const pills = SURFACES.map(renderPill);

  return (
    // Clipped at the top edge of the tab bar so the pills tuck cleanly behind
    // the tab bar on scroll and can never paint on top of or ghost through
    // the glass tab bar.
    <View
      pointerEvents="box-none"
      style={[
        tw.style('absolute left-0 right-0 overflow-hidden'),
        {
          bottom: tabBarTop,
          height: PROTOTYPE_TRADE_PILL_NAV_SPACE + SHADOW_HEADROOM,
        },
      ]}
    >
      <Animated.View
        pointerEvents={isHidden ? 'none' : 'box-none'}
        style={[
          tw.style('absolute left-0 right-0'),
          { bottom: TAB_BAR_GAP - SHADOW_BLEED },
          slideStyle,
          fadeStyle,
        ]}
      >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={tw.style('overflow-visible')}
          contentContainerStyle={[
            tw.style('flex-row items-center gap-2 px-5'),
            { paddingVertical: SHADOW_BLEED },
          ]}
          testID="prototype-trade-pill-nav"
        >
          {isGlassEnabled ? (
            <GlassContainer
              spacing={PILL_GLASS_SPACING}
              style={tw.style('flex-row items-center gap-2')}
            >
              {pills}
            </GlassContainer>
          ) : (
            pills
          )}
        </ScrollView>
      </Animated.View>
    </View>
  );
};

export default PrototypeTradePillNav;
