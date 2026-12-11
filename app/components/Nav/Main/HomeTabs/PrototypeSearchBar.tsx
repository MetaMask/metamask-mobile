import React, { useCallback } from 'react';
import { Pressable, View } from 'react-native';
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

const TAB_BAR_GAP = 10;

/** Height of the bar plus its gap above the tab bar. */
export const PROTOTYPE_SEARCH_BAR_SPACE = 56 + TAB_BAR_GAP;

/** Distance from the screen bottom to the bar, just above the native tab bar. */
export const usePrototypeSearchBarBottom = () => {
  const insets = useSafeAreaInsets();
  return (
    getTabBarFloatingBottomPadding(insets.bottom) +
    TAB_BAR_FLOATING_HEIGHT +
    TAB_BAR_GAP
  );
};

/**
 * TMCU-1969 prototype: a search field that floats above the native tab bar,
 * like the composer in the Claude app. Tapping it opens search.
 */
// Stays mounted across tabs so the native glass is built once, at launch.
const PrototypeSearchBar = ({ isVisible }: { isVisible: boolean }) => {
  const tw = useTailwind();
  const bottom = usePrototypeSearchBarBottom();
  const navigation = useNavigation<AppNavigationProp>();

  const openSearch = useCallback(() => {
    trackExploreSearchOpened('home');
    navigation.navigate(Routes.EXPLORE_SEARCH, {
      entryPoint: 'home',
      composerAtBottom: true,
    });
  }, [navigation]);

  return (
    // Glass stops drawing under a parent with partial alpha, so the bar is
    // shown and hidden at once rather than faded.
    <View
      pointerEvents={isVisible ? 'box-none' : 'none'}
      style={[
        tw.style('absolute left-5 right-5', !isVisible && 'opacity-0'),
        { bottom },
      ]}
    >
      <CapsuleGlass className="h-14 px-4">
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
    </View>
  );
};

export default PrototypeSearchBar;
