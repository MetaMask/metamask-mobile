import React, { useCallback } from 'react';
import { Pressable, ScrollView } from 'react-native';
import {
  FontWeight,
  Icon,
  IconName,
  IconSize,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';

import { strings } from '../../../../../locales/i18n';
import CapsuleGlass, {
  getCapsuleGlassIconColor,
  getCapsuleGlassTextColor,
} from '../../../../component-library/components-temp/CapsuleGlass';
import {
  TAB_BAR_FLOATING_LABEL_FONT_SIZE,
  TAB_BAR_FLOATING_LABEL_LINE_HEIGHT,
} from '../../../../component-library/components/Navigation/TabBarFloating/TabBarFloating.constants';
import { usePrototypeSearchBarBottom } from './PrototypeSearchBar';

const TAB_BAR_GAP = 10;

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
}

/**
 * TMCU-1969 prototype: a horizontally scrollable row of frosted-glass pills
 * floating just above the native tab bar, switching the Trade tab's surface.
 * The selected pill uses inverted neutral frosted Liquid Glass; unselected
 * pills stay neutral regular glass.
 */
const PrototypeTradePillNav = ({
  activeTab,
  onSelectTab,
  hiddenTabs,
}: PrototypeTradePillNavProps): React.JSX.Element => {
  const tw = useTailwind();
  const bottom = usePrototypeSearchBarBottom();

  const renderPill = useCallback(
    (surface: TradeSurfaceDefinition) => {
      if (hiddenTabs?.includes(surface.key)) {
        return null;
      }
      const isSelected = surface.key === activeTab;
      return (
        <CapsuleGlass
          key={surface.key}
          isSelected={isSelected}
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
              color={getCapsuleGlassIconColor(isSelected)}
            />
            <Text
              variant={TextVariant.BodyXs}
              fontWeight={FontWeight.Medium}
              color={getCapsuleGlassTextColor(isSelected)}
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
    [activeTab, hiddenTabs, onSelectTab, tw],
  );

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={[tw.style('absolute left-0 right-0'), { bottom }]}
      contentContainerStyle={tw.style('flex-row items-center gap-2 px-5')}
      testID="prototype-trade-pill-nav"
    >
      {SURFACES.map(renderPill)}
    </ScrollView>
  );
};

export default PrototypeTradePillNav;
