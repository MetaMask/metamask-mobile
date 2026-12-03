import React, {
  createContext,
  forwardRef,
  useContext,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  StyleSheet,
  TouchableOpacity,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
} from 'react-native-reanimated';
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import {
  RouteProp,
  useFocusEffect,
  useNavigation,
  useRoute,
} from '@react-navigation/native';
import { TabView } from 'react-native-tab-view';
import type { AppNavigationProp } from '../../../core/NavigationService/types';
import { useSelector } from 'react-redux';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  Box,
  Text,
  TextVariant,
  IconName,
  Icon,
  IconSize,
} from '@metamask/design-system-react-native';
import HeaderRoot from '../../../component-library/components-temp/HeaderRoot';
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
import { selectExploreBrandRefreshEnabled } from '../../../selectors/featureFlagController/exploreBrandRefresh';
import { useIsGlassSurfaceEnabled } from '../../hooks/useIsGlassSurfaceEnabled';
import BasicFunctionalityEmptyState from '../../UI/BasicFunctionality/BasicFunctionalityEmptyState/BasicFunctionalityEmptyState';
import TrendingFeedSessionManager from '../../UI/Trending/services/TrendingFeedSessionManager';
import ExploreSearchBar from './components/ExploreSearchBar/ExploreSearchBar';
import BrowserTabsButton from './components/BrowserTabsButton/BrowserTabsButton';
import { ExploreActiveTabProvider } from './ExploreActiveTabContext';
import { useExploreRefresh } from './hooks/useExploreRefresh';
import { useIsExploreHeaderRefreshEnabled } from './hooks/useIsExploreHeaderRefreshEnabled';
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
// LOCAL-DUO
import { useHorizontalSafeAreaPadding } from '../../../util/prototypes/horizontalSafeArea';
import type { NativeStackHeaderItem } from '@react-navigation/native-stack';
// eslint-disable-next-line import-x/no-extraneous-dependencies
import { HeaderHeightContext } from '@react-navigation/elements';
import {
  NATIVE_HEADER_BAR_HEIGHT,
  useNativeHeader,
} from '../../hooks/useNativeHeader';
import { HeaderGlassBackdrop } from '../../../component-library/components-temp/HeaderGlass';
import {
  DUO_HEADER_GAP_BELOW_BAR,
  DUO_HEADER_GAP_BELOW_TABS,
  DuoNativeTitle,
} from '../../../util/prototypes/duoNativeHeader';
import {
  ExploreDuoTabScrollContext,
  type ExploreDuoTabScroll,
} from './duoTabScroll';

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

/**
 * LOCAL-DUO: on the Duo the Explore tab is hosted in a one-screen native
 * stack (so it gets a UIKit bar whose items move into the rail). The tab's
 * own route and navigation are passed down here, so deeplink params sent to
 * the tab still reach the feed.
 */
export interface ExploreTabHost {
  route: RouteProp<{ params: ExploreFeedRouteParams }, 'params'>;
  setParams: (params: ExploreFeedRouteParams) => void;
}
export const ExploreTabHostContext = createContext<ExploreTabHost | null>(null);

const useExploreFeedRoute = () => {
  const host = useContext(ExploreTabHostContext);
  const ownRoute =
    useRoute<RouteProp<{ params: ExploreFeedRouteParams }, 'params'>>();
  return host?.route ?? ownRoute;
};

export interface ExploreTabsHandle {
  goToTabIndex: (tabIndex: number, source?: string) => void;
}

const useExploreTabNavigationEffect = (opts: {
  tabsListRef: React.RefObject<ExploreTabsHandle | null>;
}) => {
  const { tabsListRef } = opts;
  const route = useExploreFeedRoute();
  const host = useContext(ExploreTabHostContext);
  const { setParams: ownSetParams } = useNavigation<AppNavigationProp>();
  const setParams = host ? host.setParams : ownSetParams;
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
  /**
   * LOCAL-DUO: bottom of the native bar. Set on the Duo, where the tab
   * switcher floats under the bar and scrolls away with the active page.
   */
  duoBarBottom?: number;
}

/**
 * LOCAL-DUO: reports the top safe area of this screen's own native view,
 * which includes the status bar and the native bar.
 */
const NativeBarTopReporter = ({
  onTop,
}: {
  onTop: (top: number) => void;
}) => {
  const { top } = useSafeAreaInsets();
  useEffect(() => {
    onTop(top);
  }, [onTop, top]);
  return null;
};

const DUO_DEFAULT_TABS_HEIGHT = 48;

const ExploreTabs = forwardRef<ExploreTabsHandle, ExploreTabsProps>(
  ({ scenes, duoBarBottom }, ref) => {
    const tw = useTailwind();
    const route = useExploreFeedRoute();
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
    // LOCAL-DUO: on the Duo the tab switcher floats under the native bar and
    // slides up 1:1 with the active page's scroll, like Social's tabs.
    const isDuo = duoBarBottom !== undefined;
    const duoBarTop = duoBarBottom ?? 0;
    const [duoTabsHeight, setDuoTabsHeight] = useState(
      DUO_DEFAULT_TABS_HEIGHT,
    );
    const handleDuoTabsLayout = useCallback((event: LayoutChangeEvent) => {
      const nextHeight = event.nativeEvent.layout.height;
      setDuoTabsHeight((current) =>
        Math.abs(current - nextHeight) < 1 ? current : nextHeight,
      );
    }, []);
    const duoScrollYs = useSharedValue<Record<string, number>>({});
    const duoActiveKey = useSharedValue<string>(
      EXPLORE_TAB_DEFINITIONS[initialIndex]?.key ?? 'now',
    );
    useEffect(() => {
      duoActiveKey.value = EXPLORE_TAB_DEFINITIONS[activeIndex]?.key ?? 'now';
    }, [activeIndex, duoActiveKey]);
    const duoActiveScrollY = useDerivedValue(
      () => duoScrollYs.value[duoActiveKey.value] ?? 0,
    );
    const duoTabsStyle = useAnimatedStyle(() => {
      const maxOffset = duoBarTop + duoTabsHeight;
      const offset = Math.max(
        0,
        Math.min(duoActiveScrollY.value, maxOffset),
      );
      return { transform: [{ translateY: -offset }] };
    }, [duoBarTop, duoTabsHeight]);
    const duoScrollByKey = useMemo(() => {
      const byKey: Record<string, ExploreDuoTabScroll> = {};
      EXPLORE_TAB_DEFINITIONS.forEach(({ key }) => {
        byKey[key] = {
          topInset: duoBarTop + duoTabsHeight + DUO_HEADER_GAP_BELOW_TABS,
          onScrollY: (y: number) => {
            duoScrollYs.value = { ...duoScrollYs.value, [key]: y };
          },
        };
      });
      return byKey;
    }, [duoBarTop, duoScrollYs, duoTabsHeight]);

    const renderTabBar = useCallback(
      (props: TabViewBarProps) => {
        const tabBar = (
          <TabViewBar
            {...props}
            onTabPress={handleTabPress}
            testID="explore-tabs-bar"
            insetsContentForSafeArea
          />
        );
        if (!isDuo) {
          return tabBar;
        }
        return (
          <Animated.View
            onLayout={handleDuoTabsLayout}
            style={[
              tw.style('absolute left-0 right-0 z-10'),
              { top: duoBarTop, paddingTop: DUO_HEADER_GAP_BELOW_BAR },
              duoTabsStyle,
            ]}
          >
            {tabBar}
          </Animated.View>
        );
      },
      [duoBarTop, duoTabsStyle, handleDuoTabsLayout, handleTabPress, isDuo, tw],
    );
    const renderScene = useCallback(
      ({ route: sceneRoute }: { route: TabViewRoute }) => {
        const scene = scenes[sceneRoute.key as ExploreTabKey];
        if (!isDuo) {
          return scene;
        }
        return (
          <ExploreDuoTabScrollContext.Provider
            value={duoScrollByKey[sceneRoute.key] ?? null}
          >
            {scene}
          </ExploreDuoTabScrollContext.Provider>
        );
      },
      [duoScrollByKey, isDuo, scenes],
    );

    return (
      <ExploreActiveTabProvider activeTab={activeTab}>
        <Box twClassName="flex-1" testID="explore-tabs">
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
          {/* LOCAL-DUO: Money's fading backdrop under the transparent bar. */}
          {isDuo ? (
            <View
              pointerEvents="none"
              style={[
                StyleSheet.absoluteFill,
                tw.style('z-20'),
                { height: duoBarTop, bottom: undefined },
              ]}
            >
              <HeaderGlassBackdrop scrollDistance={duoActiveScrollY} />
            </View>
          ) : null}
        </Box>
      </ExploreActiveTabProvider>
    );
  },
);

ExploreTabs.displayName = 'ExploreTabs';

export const ExploreFeed: React.FC = () => {
  const tw = useTailwind();
  // LOCAL-DUO: header and search stop at the side safe margins; the pager
  // stays full width and each tab pads its own rows.
  const horizontalSafeAreaPadding = useHorizontalSafeAreaPadding();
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
  const isHeaderRefreshEnabled = useIsExploreHeaderRefreshEnabled();
  const isSearchGlass = useIsGlassSurfaceEnabled(
    selectExploreBrandRefreshEnabled,
  );
  const isBasicFunctionalityEnabled = useSelector(
    selectBasicFunctionalityEnabled,
  );

  const handleBrowserPress = useCallback(() => {
    if (browserTabsCount > 0) {
      navigation.navigate(Routes.BROWSER.HOME, {
        screen: Routes.BROWSER.VIEW,
        params: {
          showTabsView: true,
          timestamp: Date.now(),
          fromTrending: true,
        },
      });
    } else {
      navigation.navigate(Routes.BROWSER.HOME, {
        screen: Routes.BROWSER.VIEW,
        params: {
          newTabUrl: portfolioUrl.href,
          timestamp: Date.now(),
          fromTrending: true,
        },
      });
    }
  }, [navigation, portfolioUrl.href, browserTabsCount]);

  const handleSearchPress = useCallback(() => {
    trackExploreSearchOpened('explore');
    navigation.navigate(Routes.EXPLORE_SEARCH, { entryPoint: 'explore' });
  }, [navigation]);

  // LOCAL-DUO: on the Duo, search and browser are native bar buttons, so
  // UIKit puts them in the rail; the JS search row is hidden.
  const isDuoHosted = useContext(ExploreTabHostContext) !== null;
  const nativeRightItems = useCallback(
    (): NativeStackHeaderItem[] => [
      {
        type: 'button',
        label: '',
        icon: { type: 'sfSymbol', name: 'magnifyingglass' },
        accessibilityLabel: strings('trending.search_placeholder'),
        identifier: 'explore-header-search',
        onPress: handleSearchPress,
      },
      {
        type: 'button',
        label: '',
        icon: {
          type: 'sfSymbol',
          name: browserTabsCount > 0 ? 'square.on.square' : 'safari',
        },
        accessibilityLabel:
          browserTabsCount > 0
            ? strings('browser.opened_tabs')
            : strings('bottom_nav.browser'),
        identifier: 'explore-header-browser',
        onPress: handleBrowserPress,
      },
    ],
    [browserTabsCount, handleBrowserPress, handleSearchPress],
  );
  // LOCAL-DUO: Money-style leading title; our own backdrop under the bar.
  const nativeLeftItems = useCallback(
    (): NativeStackHeaderItem[] => [
      {
        type: 'custom',
        hidesSharedBackground: true,
        element: <DuoNativeTitle title={strings('trending.title')} />,
      },
    ],
    [],
  );
  const isDuoNativeHeader = useNativeHeader({
    leftItems: nativeLeftItems,
    rightItems: nativeRightItems,
    isEnabled: isDuoHosted,
    hidesScrollEdgeEffect: true,
  });
  // LOCAL-DUO: the in-screen safe-area provider reports 0 inside this
  // one-screen stack, so fall back to the stack's own header height.
  const [measuredBarBottom, setMeasuredBarBottom] = useState(0);
  const navHeaderHeight = useContext(HeaderHeightContext) ?? 0;
  const duoBarBottom =
    Math.max(measuredBarBottom, navHeaderHeight) || NATIVE_HEADER_BAR_HEIGHT;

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
      {isDuoNativeHeader ? (
        <SafeAreaProvider style={StyleSheet.absoluteFill} pointerEvents="none">
          <NativeBarTopReporter onTop={setMeasuredBarBottom} />
        </SafeAreaProvider>
      ) : (
        <Box style={horizontalSafeAreaPadding}>
          <HeaderRoot
            includesTopInset
            title={strings('trending.title')}
            testID={TrendingViewSelectorsIDs.EXPLORE_HEADER_ROOT}
          />
        </Box>
      )}

      <Box twClassName="gap-4 flex-1">
        {isDuoNativeHeader ? null : (
          <Box
            twClassName="mt-4 mb-2 flex-row items-center gap-2 px-4"
            style={{
              marginLeft: horizontalSafeAreaPadding.paddingLeft,
              marginRight: horizontalSafeAreaPadding.paddingRight,
            }}
          >
            <Box twClassName="flex-1">
              <ExploreSearchBar
                type="button"
                onPress={handleSearchPress}
                isGlass={isSearchGlass}
              />
            </Box>

            {isHeaderRefreshEnabled && browserTabsCount > 0 ? (
              <BrowserTabsButton
                tabCount={browserTabsCount}
                onPress={handleBrowserPress}
                testID="trending-view-browser-button"
                isGlass={isSearchGlass}
              />
            ) : (
              <TouchableOpacity
                onPress={handleBrowserPress}
                testID="trending-view-browser-button"
              >
                {browserTabsCount > 0 ? (
                  <Box twClassName="rounded-lg items-center justify-center h-8 w-8 border border-muted bg-section">
                    <Text variant={TextVariant.BodyMd}>{browserTabsCount}</Text>
                  </Box>
                ) : (
                  <Icon name={IconName.Explore} size={IconSize.Xl} />
                )}
              </TouchableOpacity>
            )}
          </Box>
        )}

        {!isBasicFunctionalityEnabled ? (
          <BasicFunctionalityEmptyState />
        ) : (
          <ExploreTabs
            ref={tabsListRef}
            scenes={scenes}
            duoBarBottom={isDuoNativeHeader ? duoBarBottom : undefined}
          />
        )}
      </Box>
    </Box>
  );
};
