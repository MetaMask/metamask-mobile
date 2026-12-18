import React from 'react';
import LinearGradient from 'react-native-linear-gradient';
import { Box } from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import TabsBar from '../../../../../../component-library/components-temp/Tabs/TabsBar';
import type { TabsBarProps } from '../../../../../../component-library/components-temp/Tabs/TabsBar/TabsBar.types';
import { useTheme } from '../../../../../../util/theme';
import { EventMarketListTestIds } from './EventMarketList.testIds';

/** `#rrggbb` → `#rrggbb00`, so the fade blends into the background colour. */
const transparent = (hexColor: string) =>
  /^#[0-9a-f]{6}$/iu.test(hexColor) ? `${hexColor}00` : 'transparent';

/**
 * The Event's tab bar, edge to edge. It scrolls when its tabs overflow, and
 * each edge fades the tabs scrolled under it. The fades cover only the bar's
 * own 16px gutters, so they show nothing while every tab fits.
 */
export const EventMarketTabsBar = ({
  tabs,
  activeIndex,
  onTabPress,
}: Pick<TabsBarProps, 'tabs' | 'activeIndex' | 'onTabPress'>) => {
  const tw = useTailwind();
  const { colors } = useTheme();
  const background = colors.background.default;

  return (
    <Box className="-mx-4 mb-4">
      <TabsBar
        testID={EventMarketListTestIds.TABS}
        tabs={tabs}
        activeIndex={activeIndex}
        onTabPress={onTabPress}
      />
      <LinearGradient
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        colors={[background, transparent(background)]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={tw.style('absolute left-0 top-0 bottom-0 w-4')}
        testID={EventMarketListTestIds.tabsFade('start')}
      />
      <LinearGradient
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        colors={[transparent(background), background]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={tw.style('absolute right-0 top-0 bottom-0 w-4')}
        testID={EventMarketListTestIds.tabsFade('end')}
      />
    </Box>
  );
};
