import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { TouchableOpacity } from 'react-native';
import {
  RouteProp,
  useFocusEffect,
  useNavigation,
  useRoute,
} from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TabView } from 'react-native-tab-view';
import type { AppNavigationProp } from '../../../core/NavigationService/types';
import { useSelector } from 'react-redux';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  ButtonIcon,
  ButtonIconSize,
  Text,
  TextVariant,
  IconColor,
  IconName,
  Icon,
  IconSize,
} from '@metamask/design-system-react-native';
import HeaderHubGlass from '../../../component-library/components-temp/HeaderHubGlass';
import CapsuleGlass, {
  CAPSULE_ITEM_HIT_SLOP,
} from '../../../component-library/components-temp/CapsuleGlass';
import { useHeaderGlassInset } from '../../../component-library/components-temp/HeaderGlass';
import { useAccountsMenuAttention } from '../../hooks/useAccountsMenuAttention';
import {
  TabViewBar,
  TAB_VIEW_INITIAL_LAYOUT,
  usePageActivation,
  type TabViewBarProps,
  type TabViewRoute,
} from '../../../component-library/components-temp/Tabs';
import { strings } from '../../../../locales/i18n';
import AppConstants from '../../../core/AppConstants';
import { useBuildPortfolioUrl } from '../../hooks/useBuildPortfolioUrl';
import Routes from '../../../constants/navigation/Routes';
import { selectBasicFunctionalityEnabled } from '../../../selectors/settings';
import BasicFunctionalityEmptyState from '../../UI/BasicFunctionality/BasicFunctionalityEmptyState/BasicFunctionalityEmptyState';
import TrendingFeedSessionManager from '../../UI/Trending/services/TrendingFeedSessionManager';
import { ExploreActiveTabProvider } from './ExploreActiveTabContext';
import { useExploreRefresh } from './hooks/useExploreRefresh';
import NowTab from './tabs/NowTab';
import PerpsTab from './tabs/PerpsTab';
import RwasTab from './tabs/RwasTab';
import CryptoTab from './tabs/CryptoTab';
import SportsTab from './tabs/SportsTab';
import DappsTab from './tabs/DappsTab';
import { TrendingViewSelectorsIDs } from './TrendingView.testIds';
import {
  trackExploreInteracted,
  trackExploreSearchOpened,
  type ExploreTabName,
} from './search/analytics';
import { EXPLORE_TAB_INDEX } from '../../../constants/navigation/exploreTabIndices';

export const EXPLORE_TAB_DEFINITIONS = [
  { key: 'now', name: 'Now', titleKey: 'trending.tabs.now' },
  { key: 'crypto', name: 'Crypto', titleKey: 'trending.tabs.crypto' },
  { key: 'perps', name: 'Perps', titleKey: 'trending.tabs.perps' },
  { key: 'rwas', name: 'RWAs', titleKey: 'trending.tabs.rwas' },
  { key: 'sports', name: 'Sports', titleKey: 'trending.tabs.sports' },
  { key: 'dapps', name: 'Sites', titleKey: 'trending.tabs.dapps' },
] as const;

type ExploreTabKey = (typeof EXPLORE_TAB_DEFINITIONS)[number]['key'];

const TAB_NAMES: ExploreTabName[] = EXPLORE_TAB_DEFINITIONS.map(
  ({ name }) => name,
);

export { EXPLORE_TAB_INDEX } from '../../../constants/navigation/exploreTabIndices';

export interface ExploreFeedRouteParams {
  initialTab?: number | null;
  /** Entry surface for `tab_switched` analytics (e.g. `deeplink`). */
  source?: string;
}

export interface ExploreTabsHandle {
  goToTabIndex: (tabIndex: number, source?: string) => void;
}

const useExploreTabNavigationEffect = (opts: {
  tabsListRef: React.RefObject<ExploreTabsHandle | null>;
}) => {
  const { tabsListRef } = opts;
  const route =
    useRoute<RouteProp<{ params: ExploreFeedRouteParams }, 'params'>>();
  const { setParams } = useNavigation<AppNavigationProp>();
  const initialTabIndex = Object.values(EXPLORE_TAB_INDEX).find(
    (tab) => tab === route.params?.initialTab,
  );
  const entrySource = route.params?.source;

  useFocusEffect(
    useCallback(() => {
      if (initialTabIndex === undefined) {
        return;
      }

      tabsListRef.current?.goToTabIndex(initialTabIndex, entrySource);

      setParams?.({ initialTab: null, source: undefined });
    }, [entrySource, initialTabIndex, setParams, tabsListRef]),
  );
};

const useExploreTabs = (
  ref: React.ForwardedRef<ExploreTabsHandle>,
  initialIndex: number,
) => {
  const [activeIndex, setActiveIndex] = useState<number>(initialIndex);
  const [reportedIndex, setReportedIndex] = useState<number>(
    EXPLORE_TAB_INDEX.NOW,
  );
  const { pageActiveIndex, activate, onPagerRest } =
    usePageActivation(initialIndex);
  const tabBarPressRef = useRef(false);

  const handleTabPress = useCallback(
    (index: number) => {
      tabBarPressRef.current = index !== activeIndex;
    },
    [activeIndex],
  );

  const goToTabIndex = useCallback(
    (index: number, source?: string) => {
      const destinationTab = TAB_NAMES[index];
      if (!destinationTab || (index === reportedIndex && !source)) return;
      trackExploreInteracted({
        interaction_type: 'tab_switched',
        tab_name: destinationTab,
        previous_tab: TAB_NAMES[reportedIndex],
        ...(source ? { source } : {}),
      });
      setReportedIndex(index);
      if (index === activeIndex) return;
      const isTap = tabBarPressRef.current;
      tabBarPressRef.current = false;
      setActiveIndex(index);
      activate(index, isTap);
    },
    [activeIndex, activate, reportedIndex],
  );

  useImperativeHandle(ref, () => ({ goToTabIndex }), [goToTabIndex]);

  return {
    activeIndex,
    activeTab: TAB_NAMES[pageActiveIndex],
    goToTabIndex,
    handleTabPress,
    onPagerRest,
  };
};

interface ExploreTabsProps {
  scenes: Record<ExploreTabKey, React.ReactElement>;
}

const ExploreTabs = forwardRef<ExploreTabsHandle, ExploreTabsProps>(
  ({ scenes }, ref) => {
    const tw = useTailwind();
    const route =
      useRoute<RouteProp<{ params: ExploreFeedRouteParams }, 'params'>>();
    const [initialIndex] = useState(
      () =>
        Object.values(EXPLORE_TAB_INDEX).find(
          (tab) => tab === route.params?.initialTab,
        ) ?? EXPLORE_TAB_INDEX.NOW,
    );
    const {
      activeIndex,
      activeTab,
      goToTabIndex,
      handleTabPress,
      onPagerRest,
    } = useExploreTabs(ref, initialIndex);

    const routes = useMemo<TabViewRoute[]>(
      () =>
        EXPLORE_TAB_DEFINITIONS.map(({ key, titleKey }) => ({
          key,
          title: strings(titleKey),
        })),
      [],
    );
    const navigationState = useMemo(
      () => ({ index: activeIndex, routes }),
      [activeIndex, routes],
    );
    const handleIndexChange = useCallback(
      (index: number) => goToTabIndex(index),
      [goToTabIndex],
    );
    const renderTabBar = useCallback(
      (props: TabViewBarProps) => (
        <TabViewBar
          {...props}
          onTabPress={handleTabPress}
          testID="explore-tabs-bar"
        />
      ),
      [handleTabPress],
    );
    const renderScene = useCallback(
      ({ route: sceneRoute }: { route: TabViewRoute }) =>
        scenes[sceneRoute.key as ExploreTabKey],
      [scenes],
    );

    return (
      <ExploreActiveTabProvider activeTab={activeTab}>
        <Box className="flex-1" testID="explore-tabs">
          <TabView
            navigationState={navigationState}
            renderScene={renderScene}
            renderTabBar={renderTabBar}
            onIndexChange={handleIndexChange}
            onSwipeEnd={onPagerRest}
            initialLayout={TAB_VIEW_INITIAL_LAYOUT}
            lazy
            style={tw.style('flex-1')}
          />
        </Box>
      </ExploreActiveTabProvider>
    );
  },
);

ExploreTabs.displayName = 'ExploreTabs';

export const ExploreFeed: React.FC = () => {
  const tw = useTailwind();
  const navigation = useNavigation<AppNavigationProp>();
  const buildPortfolioUrlWithMetrics = useBuildPortfolioUrl();
  const tabProps = useExploreRefresh();
  const tabsListRef = useRef<ExploreTabsHandle>(null);
  const sessionManager = TrendingFeedSessionManager.getInstance();

  // Handle tab navigation from route params
  useExploreTabNavigationEffect({ tabsListRef });

  // Initialize session and enable AppState listener on mount
  useEffect(() => {
    sessionManager.enableAppStateListener();
    sessionManager.startSession('trending_feed');

    return () => {
      sessionManager.endSession();
      sessionManager.disableAppStateListener();
    };
  }, [sessionManager]);

  const portfolioUrl = buildPortfolioUrlWithMetrics(AppConstants.PORTFOLIO.URL);

  const browserTabsCount = useSelector(
    (state: { browser: { tabs: unknown[] } }) => state.browser.tabs.length,
  );
  const isBasicFunctionalityEnabled = useSelector(
    selectBasicFunctionalityEnabled,
  );

  // TMCU-1969 prototype: floating HeaderHubGlass wiring for the Explore tab.
  const insets = useSafeAreaInsets();
  const hasAccountsMenuAttention = useAccountsMenuAttention();
  const { inset: floatingHeaderInset, onLayout: handleFloatingHeaderLayout } =
    useHeaderGlassInset(true, insets.top);

  const handleHamburgerPress = useCallback(() => {
    navigation.navigate(Routes.SETTINGS_VIEW);
  }, [navigation]);

  const handleBrowserPress = useCallback(() => {
    if (browserTabsCount > 0) {
      navigation.navigate(Routes.BROWSER.HOME, {
        showTabsView: true,
        timestamp: Date.now(),
        fromTrending: true,
      });
    } else {
      navigation.navigate(Routes.BROWSER.HOME, {
        newTabUrl: portfolioUrl.href,
        timestamp: Date.now(),
        fromTrending: true,
      });
    }
  }, [navigation, portfolioUrl.href, browserTabsCount]);

  const handleSearchPress = useCallback(() => {
    trackExploreSearchOpened('explore');
    navigation.navigate(Routes.EXPLORE_SEARCH, { entryPoint: 'explore' });
  }, [navigation]);

  const scenes = useMemo<Record<ExploreTabKey, React.ReactElement>>(
    () => ({
      now: <NowTab {...tabProps} />,
      crypto: <CryptoTab {...tabProps} />,
      perps: <PerpsTab {...tabProps} />,
      rwas: <RwasTab {...tabProps} />,
      sports: <SportsTab {...tabProps} />,
      dapps: <DappsTab {...tabProps} />,
    }),
    [tabProps],
  );

  return (
    <Box
      style={tw.style('flex-1 bg-default')}
      testID={TrendingViewSelectorsIDs.EXPLORE_SAFE_AREA}
    >
      {/* Mounted before the content so assistive tech reads the header first. */}
      <HeaderHubGlass
        testID={TrendingViewSelectorsIDs.EXPLORE_HEADER_ROOT}
        leadingItem="avatar"
        onLeadingPress={handleHamburgerPress}
        hasUnreadDot={hasAccountsMenuAttention}
        topInset={insets.top}
        onLayout={handleFloatingHeaderLayout}
        endAccessory={
          <CapsuleGlass className="px-2">
            <Box
              flexDirection={BoxFlexDirection.Row}
              alignItems={BoxAlignItems.Center}
              gap={2}
            >
              <ButtonIcon
                iconName={IconName.Search}
                size={ButtonIconSize.Md}
                onPress={handleSearchPress}
                accessibilityLabel="Search"
                hitSlop={CAPSULE_ITEM_HIT_SLOP}
                className="bg-transparent"
                testID={TrendingViewSelectorsIDs.EXPLORE_VIEW_SEARCH_BUTTON}
              />
              <TouchableOpacity
                onPress={handleBrowserPress}
                testID="trending-view-browser-button"
                accessibilityRole="button"
                accessibilityLabel={strings('browser.opened_tabs')}
              >
                <Box
                  flexDirection={BoxFlexDirection.Row}
                  alignItems={BoxAlignItems.Center}
                  gap={1}
                >
                  <Icon
                    name={IconName.Global}
                    size={IconSize.Md}
                    color={IconColor.IconDefault}
                  />
                  <Text variant={TextVariant.BodyMd}>{browserTabsCount}</Text>
                </Box>
              </TouchableOpacity>
            </Box>
          </CapsuleGlass>
        }
      />

      <Box
        className="flex-1 gap-4"
        style={{ paddingTop: floatingHeaderInset + 8 }}
      >
        {!isBasicFunctionalityEnabled ? (
          <BasicFunctionalityEmptyState />
        ) : (
          <ExploreTabs ref={tabsListRef} scenes={scenes} />
        )}
      </Box>
    </Box>
  );
};
