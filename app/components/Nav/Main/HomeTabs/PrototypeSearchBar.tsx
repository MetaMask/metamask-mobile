import React, { useCallback } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { type SharedValue } from 'react-native-reanimated';
import { useNavigation } from '@react-navigation/native';
import {
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { strings } from '../../../../../locales/i18n';
import CapsuleGlass from '../../../../component-library/components-temp/CapsuleGlass';
import { TAB_BAR_FLOATING_HEIGHT } from '../../../../component-library/components/Navigation/TabBarFloating/TabBarFloating.constants';
import { getTabBarFloatingBottomPadding } from '../../../../component-library/components/Navigation/TabBarFloating/TabBarFloating.utils';
import Routes from '../../../../constants/navigation/Routes';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { trackExploreSearchOpened } from '../../../Views/TrendingView/search/analytics';
import { useFloatingActionsScrollHide } from '../../../hooks/useFloatingActionsScrollHide';

const TAB_BAR_GAP = 10;
/** Extra headroom inside the clip container so the capsule's top shadow isn't clipped. */
const SHADOW_HEADROOM = 24;

/** Height of the floating search bar. */
export const PROTOTYPE_SEARCH_BAR_HEIGHT = 44;

/** Height of the bar plus its gap above the tab bar. */
export const PROTOTYPE_SEARCH_BAR_SPACE =
  PROTOTYPE_SEARCH_BAR_HEIGHT + TAB_BAR_GAP;

/** Distance from the screen bottom to the top edge of the native tab bar. */
export const useTabBarTop = (): number => {
  const insets = useSafeAreaInsets();
  return (
    getTabBarFloatingBottomPadding(insets.bottom) + TAB_BAR_FLOATING_HEIGHT
  );
};

/** Distance from the screen bottom to the bar, just above the native tab bar. */
export const usePrototypeSearchBarBottom = (): number =>
  useTabBarTop() + TAB_BAR_GAP;

/**
 * TMCU-1969 prototype: a search field that floats above the native tab bar,
 * like the composer in the Claude app. Tapping it opens search.
 */
// Stays mounted across tabs so the native glass is built once, at launch.
const PrototypeSearchBar = ({
  isVisible,
  scrollY,
}: {
  isVisible: boolean;
  /** Home tab scroll offset. Omitted off Home, so the bar stays shown. */
  scrollY?: SharedValue<number>;
}): React.JSX.Element => {
  const tw = useTailwind();
  const tabBarTop = useTabBarTop();
  const navigation = useNavigation<AppNavigationProp>();

  // Slides down just past the clip edge at the top of the tab bar (54px) while
  // fading out, and mirrors the exact transition back up on scroll up.
  const { slideStyle, fadeStyle, isHidden } = useFloatingActionsScrollHide({
    scrollY,
    travel: PROTOTYPE_SEARCH_BAR_SPACE,
  });

  const openSearch = useCallback(() => {
    trackExploreSearchOpened('home');
    navigation.navigate(Routes.EXPLORE_SEARCH, {
      entryPoint: 'home',
      composerAtBottom: true,
    });
  }, [navigation]);

  return (
    // Clipped at the top edge of the tab bar so the search bar tucks cleanly
    // behind the tab bar on scroll and can never paint on top of or ghost
    // through the glass tab bar.
    <View
      pointerEvents="box-none"
      style={[
        tw.style(
          'absolute left-0 right-0 overflow-hidden',
          !isVisible && 'opacity-0',
        ),
        {
          bottom: tabBarTop,
          height: PROTOTYPE_SEARCH_BAR_SPACE + SHADOW_HEADROOM,
        },
      ]}
    >
      <Animated.View
        pointerEvents={isVisible && !isHidden ? 'box-none' : 'none'}
        style={[
          tw.style('absolute left-5 right-5'),
          { bottom: TAB_BAR_GAP },
          slideStyle,
          fadeStyle,
        ]}
      >
        <CapsuleGlass className="h-11 px-4">
          <Pressable
            onPress={openSearch}
            accessibilityRole="search"
            accessibilityLabel={strings('wallet.homepage_search_placeholder')}
            style={tw.style('flex-1 flex-row items-center gap-3 self-stretch')}
            testID="prototype-search-bar"
          >
            <Icon
              name={IconName.Search}
              size={IconSize.Md}
              color={IconColor.IconDefault}
            />
            <Text
              variant={TextVariant.BodyMd}
              color={TextColor.TextAlternative}
              style={tw.style('flex-1')}
            >
              {strings('wallet.homepage_search_placeholder')}
            </Text>
          </Pressable>
        </CapsuleGlass>
      </Animated.View>
    </View>
  );
};

export default PrototypeSearchBar;
