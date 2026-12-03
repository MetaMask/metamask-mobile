import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Platform,
  ScrollView,
  type ViewStyle,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  Easing,
  interpolate,
  type AnimatedStyle,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useKeyboardState } from 'react-native-keyboard-controller';
import type { SearchBarCommands } from 'react-native-screens';
import { useSelector } from 'react-redux';
import type { TrendingAsset } from '@metamask/assets-controllers';
import TrendingQuickBuy from '../../../../UI/Trending/components/TrendingQuickBuy/TrendingQuickBuy';
import { useABTest } from '../../../../../hooks/useABTest';
import {
  EXPLORE_QUICK_BUY_AB_KEY,
  EXPLORE_QUICK_BUY_VARIANTS,
  EXPLORE_QUICK_BUY_EXPOSURE_METADATA,
} from '../../search/abTestConfig';
import { useQuickBuySearchKeyboard } from '../../../../UI/Trending/hooks/useQuickBuySearchKeyboard/useQuickBuySearchKeyboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
} from '@metamask/design-system-react-native';
import { FlashList, FlashListRef, ListRenderItem } from '@shopify/flash-list';
import ExploreSearchBar from '../../components/ExploreSearchBar/ExploreSearchBar';
import BrowserTabsButton from '../../components/BrowserTabsButton/BrowserTabsButton';
import PillRow, { type PillOption } from '../../components/PillRow';
import ExploreSearchResults from '../../search/ExploreSearchResults';
import SearchFeedRow, {
  SearchFeedSkeleton,
  getItemId,
} from '../../search/SearchFeedRow';
import {
  getExploreSearchResultCount,
  getExploreSearchSessionId,
  renewEndedExploreSearchSession,
  trackExploreSearchAbandoned,
  trackExploreSearchEvent,
  trackExploreSearchOpened,
  useInstrumentedSearchEffect,
  useScrollTracking,
  type SearchFeedPill,
} from '../../search/analytics';
import {
  type SearchFeedId,
  useExploreSearch,
} from '../../search/useExploreSearch';
import PerpsSectionProvider from '../../feeds/perps/PerpsSectionProvider';
import SitesSearchFooter from '../../../../UI/Sites/components/SitesSearchFooter/SitesSearchFooter';
import {
  FloatingTabBarInsetContext,
  useFloatingTabBarInset,
} from '../../../../../component-library/components/Navigation/TabBarFloating';
import { strings } from '../../../../../../locales/i18n';
import { useScreenTransitionComplete } from '../../../../hooks/useScreenTransitionComplete';
import { MAX_ITEMS_PER_SECTION } from '../../search/viewMoreLabel';
import { useExploreSearchFooterPress } from '../../search/useExploreSearchFooterPress';
import { selectBrowserTabCount } from '../../../../../reducers/browser/selectors';
import { useIsExploreHeaderRefreshEnabled } from '../../hooks/useIsExploreHeaderRefreshEnabled';
import Routes from '../../../../../constants/navigation/Routes';
import { selectBasicFunctionalityEnabled } from '../../../../../selectors/settings';
import { selectExploreBrandRefreshEnabled } from '../../../../../selectors/featureFlagController/exploreBrandRefresh';
import { useIsGlassSurfaceEnabled } from '../../../../hooks/useIsGlassSurfaceEnabled';
import BasicFunctionalityEmptyState from '../../../../UI/BasicFunctionality/BasicFunctionalityEmptyState/BasicFunctionalityEmptyState';
import { ExploreSearchScreenSelectorsIDs } from './ExploreSearchScreen.testIds';
import {
  getSearchQueryFromRouteParams,
  getTrimmedInitialQuery,
  type ExploreSearchRouteParams,
} from './ExploreSearchScreen.types';
import { useHomepageSearchPaste } from '../../search/useHomepageSearchPaste';
import type { NativeStackHeaderItem } from '@react-navigation/native-stack';
import {
  NATIVE_HEADER_BAR_HEIGHT,
  useNativeHeader,
} from '../../../../hooks/useNativeHeader';
// LOCAL-DUO
import {
  HorizontalSafeAreaPaddedProvider,
  getIsUnfoldedLayoutLatched,
  useHorizontalSafeAreaPadding,
} from '../../../../../util/prototypes/horizontalSafeArea';
import {
  HOME_SEARCH_TRANSITION_DURATION,
  scheduleHomepageSearchReturnTransition,
} from '../../../../../util/homepageSearchTransition';

const ALL_PILL_KEY = 'all' as const;
type ActivePill = typeof ALL_PILL_KEY | SearchFeedId;

const SEARCH_LOADING_FEEDS: SearchFeedId[] = [
  'tokens',
  'perps',
  'predictions',
  'sites',
];

const ExploreSearchLoadingContent = () => {
  const tw = useTailwind();

  return (
    <Box twClassName="flex-1">
      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        twClassName="gap-2 px-4 py-3"
      >
        {Array.from({ length: 5 }, (_, index) => (
          <Box key={index} twClassName="h-9 w-20 rounded-xl bg-muted" />
        ))}
      </Box>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={tw.style('px-4')}
      >
        {SEARCH_LOADING_FEEDS.map((feedId) => (
          <Box key={feedId} twClassName="mb-4">
            <Box twClassName="mb-2 h-6 w-32 rounded bg-muted" />
            {Array.from({ length: 3 }, (_, index) => (
              <SearchFeedSkeleton key={index} feedId={feedId} />
            ))}
          </Box>
        ))}
      </ScrollView>
    </Box>
  );
};

interface FullFeedListProps {
  feedId: SearchFeedId;
  searchQuery: string;
  analyticsSearchQuery: string;
  data: unknown[];
  isLoading?: boolean;
  title: string;
  tabName: SearchFeedPill;
  fetchMore?: () => void;
  isFetchingMore?: boolean;
  hasMore?: boolean;
  resultCount?: number;
}

const FullFeedList: React.FC<FullFeedListProps> = ({
  feedId,
  searchQuery,
  analyticsSearchQuery,
  data,
  isLoading,
  title,
  tabName,
  fetchMore,
  isFetchingMore,
  hasMore,
  resultCount,
}) => {
  const tw = useTailwind();
  const flashListRef = useRef<FlashListRef<unknown>>(null);
  const floatingTabBarInset = useFloatingTabBarInset();
  const [quickTradeToken, setQuickTradeToken] = useState<TrendingAsset | null>(
    null,
  );

  const { variant: quickBuyVariant } = useABTest(
    EXPLORE_QUICK_BUY_AB_KEY,
    EXPLORE_QUICK_BUY_VARIANTS,
    EXPLORE_QUICK_BUY_EXPOSURE_METADATA,
  );

  const closeQuickBuy = useCallback(() => {
    setQuickTradeToken(null);
  }, []);

  useQuickBuySearchKeyboard(quickTradeToken, closeQuickBuy);

  useEffect(() => {
    flashListRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [searchQuery]);

  const { onScrollBeginDrag, resetScrollTracking } = useScrollTracking(
    'scrolled',
    analyticsSearchQuery,
    {
      tab_name: tabName,
      result_count: resultCount,
    },
  );

  useEffect(() => {
    resetScrollTracking();
  }, [searchQuery, resetScrollTracking]);

  const handleQuickTrade =
    (feedId === 'tokens' || feedId === 'stocks') &&
    quickBuyVariant.showQuickTradeButton
      ? setQuickTradeToken
      : undefined;

  const renderItem: ListRenderItem<unknown> = useCallback(
    ({ item, index }) => (
      <SearchFeedRow
        feedId={feedId}
        item={item}
        index={index}
        searchQuery={searchQuery}
        analyticsSearchQuery={analyticsSearchQuery}
        tabName={tabName}
        resultCount={resultCount}
        onQuickTrade={handleQuickTrade}
      />
    ),
    [
      feedId,
      searchQuery,
      analyticsSearchQuery,
      tabName,
      resultCount,
      handleQuickTrade,
    ],
  );

  const keyExtractor = useCallback(
    (item: unknown, index: number) =>
      `${feedId}-${getItemId(feedId, item) || index}`,
    [feedId],
  );

  const handleEndReached = useCallback(() => {
    if (hasMore && fetchMore) {
      fetchMore();
    }
  }, [hasMore, fetchMore]);

  const handleFooterPress = useExploreSearchFooterPress({
    searchQuery,
    tabName,
    resultCount,
  });

  const footer = useMemo(
    () => (
      <>
        {isFetchingMore && (
          <ActivityIndicator
            style={tw.style('py-4')}
            accessibilityLabel="Loading more results"
          />
        )}
        {feedId === 'sites' && (
          <SitesSearchFooter
            searchQuery={searchQuery}
            onPress={handleFooterPress}
          />
        )}
      </>
    ),
    [isFetchingMore, feedId, searchQuery, handleFooterPress, tw],
  );

  if (isLoading) {
    return (
      <Box twClassName="flex-1 px-4">
        {Array.from({ length: MAX_ITEMS_PER_SECTION }, (_, i) => (
          <SearchFeedSkeleton key={i} feedId={feedId} />
        ))}
      </Box>
    );
  }

  return (
    <>
      <FlashList
        ref={flashListRef}
        data={data}
        renderItem={renderItem}
        keyExtractor={keyExtractor}
        contentContainerStyle={tw.style(`px-4 pb-[${floatingTabBarInset}px]`)}
        showsVerticalScrollIndicator={false}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        onScrollBeginDrag={onScrollBeginDrag}
        onEndReached={handleEndReached}
        onEndReachedThreshold={0.3}
        ListFooterComponent={footer}
      />
      <TrendingQuickBuy token={quickTradeToken} onClose={closeQuickBuy} />
    </>
  );
};

interface ExploreSearchContentProps {
  searchQuery: string;
  redactSearchQuery: boolean;
  entryPoint?: ExploreSearchRouteParams['entryPoint'];
}

/**
 * Renders the pill filter row and content pane for the search experience.
 * Must be a child of PerpsSectionProvider because useExploreSearch
 * internally calls usePerpsFeed, which requires PerpsStreamProvider.
 *
 * A single useExploreSearch instance is shared across the pill row and the
 * active content pane, so switching pills never triggers new API calls.
 */
const ExploreSearchContent: React.FC<ExploreSearchContentProps> = ({
  searchQuery,
  redactSearchQuery,
  entryPoint,
}) => {
  const [activePill, setActivePill] = useState<ActivePill>(ALL_PILL_KEY);
  const activePillRef = useRef(activePill);
  activePillRef.current = activePill;
  const searchQueryRef = useRef(searchQuery);
  searchQueryRef.current = searchQuery;

  const navigation = useNavigation();
  const [focusCount, setFocusCount] = useState(0);
  const isFocused = navigation.isFocused();
  const { sections, performanceLifecycle } = useExploreSearch(searchQuery, {
    exposePagination: true,
    entryPoint,
    isFocused,
    focusCount,
  });
  const sectionsRef = useRef(sections);
  sectionsRef.current = sections;

  const isLoading = sections.some((s) => s.isLoading);

  // A focus counter, not useIsFocused: frozen screens never render the blurred value.
  useEffect(() => {
    const unsubscribeFocus = navigation.addListener('focus', () => {
      setFocusCount((count) => count + 1);
      performanceLifecycle.onFocus();
    });
    const unsubscribeBlur = navigation.addListener(
      'blur',
      performanceLifecycle.onBlur,
    );

    return () => {
      unsubscribeFocus();
      unsubscribeBlur();
    };
  }, [navigation, performanceLifecycle]);

  const pills = useMemo<PillOption[]>(
    () => [
      { key: ALL_PILL_KEY, name: strings('trending.search_tabs.all') },
      ...sections.map((section) => ({
        key: section.feedId,
        name: section.title,
      })),
    ],
    [sections],
  );

  const activeSection = useMemo(
    () => sections.find((s) => s.feedId === activePill),
    [sections, activePill],
  );

  const getActivePill = useCallback(() => activePillRef.current, []);
  const getSections = useCallback(() => sectionsRef.current, []);

  useInstrumentedSearchEffect({
    searchQuery,
    redactSearchQuery,
    isLoading,
    focusCount,
    getPill: getActivePill,
    getSections,
  });

  const handlePillSelect = useCallback(
    (key: string) => {
      const targetSections = sectionsRef.current;
      const resultCount = getExploreSearchResultCount(
        key as SearchFeedPill,
        targetSections,
      );
      trackExploreSearchEvent({
        interaction_type: 'tab_switched',
        search_query: redactSearchQuery ? '' : searchQueryRef.current,
        tab_name: key as SearchFeedPill,
        previous_tab: activePillRef.current,
        result_count: resultCount,
      });
      setActivePill(key as ActivePill);
    },
    [redactSearchQuery],
  );

  // Used by ExploreSearchResults' "View all" button — the analytics event is
  // already fired inside handleViewMore there, so we only update state here.
  const handleViewMoreSelect = useCallback((key: string) => {
    setActivePill(key as ActivePill);
  }, []);

  const showFeedList =
    activePill !== ALL_PILL_KEY &&
    (activeSection?.isLoading || (activeSection?.items.length ?? 0) > 0);

  const emptyFeedTitle =
    !showFeedList && activePill !== ALL_PILL_KEY
      ? activeSection?.title
      : undefined;

  return (
    <Box twClassName="flex-1">
      <PillRow
        pills={pills}
        activeKey={activePill}
        onSelect={handlePillSelect}
        testIdPrefix="explore-search"
      />
      {showFeedList ? (
        <FullFeedList
          key={activePill}
          feedId={activePill}
          searchQuery={searchQuery}
          analyticsSearchQuery={redactSearchQuery ? '' : searchQuery}
          data={activeSection?.items ?? []}
          isLoading={activeSection?.isLoading}
          title={activeSection?.title ?? activePill}
          tabName={activePill}
          fetchMore={activeSection?.fetchMore}
          isFetchingMore={activeSection?.isFetchingMore}
          hasMore={activeSection?.hasMore}
          resultCount={activeSection?.total ?? activeSection?.items.length}
        />
      ) : (
        <ExploreSearchResults
          searchQuery={searchQuery}
          analyticsSearchQuery={redactSearchQuery ? '' : searchQuery}
          sections={sections}
          onViewMore={handleViewMoreSelect}
          emptyFeedTitle={emptyFeedTitle}
          activeTab={activePill}
        />
      )}
    </Box>
  );
};

type SearchOrigin = NonNullable<ExploreSearchRouteParams['searchOrigin']>;

interface UseHomepageSearchHandoffOptions {
  isHomepageSearch: boolean;
  screenWidth: number;
  searchOrigin?: SearchOrigin;
}

const useHomepageSearchHandoff = ({
  isHomepageSearch,
  screenWidth,
  searchOrigin,
}: UseHomepageSearchHandoffOptions) => {
  const homeSearchTransition = useSharedValue(0);
  const homeSearchTransitionStarted = useRef(false);
  const isHomeSearchHandoff = isHomepageSearch && Boolean(searchOrigin);
  const [isHomepageSearchContentReady, setIsHomepageSearchContentReady] =
    useState(!isHomepageSearch || isHomeSearchHandoff);
  const [isHomeSearchAnimationComplete, setIsHomeSearchAnimationComplete] =
    useState(!isHomeSearchHandoff);
  const homeSearchAnimatedStyle = useAnimatedStyle(() => {
    if (!searchOrigin) {
      return {};
    }

    return {
      height: searchOrigin.height,
      left: interpolate(
        homeSearchTransition.value,
        [0, 1],
        [searchOrigin.x, 16],
      ),
      position: 'absolute',
      right: interpolate(
        homeSearchTransition.value,
        [0, 1],
        [screenWidth - searchOrigin.x - searchOrigin.width, 16],
      ),
      top: searchOrigin.y,
      zIndex: 10,
    };
  }, [screenWidth, searchOrigin]);

  useEffect(() => {
    if (!isHomepageSearch || isHomeSearchHandoff) {
      return;
    }

    // Let the input and its focus reaction paint before mounting all feeds.
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const frame = requestAnimationFrame(() => {
      timeout = setTimeout(() => {
        setIsHomepageSearchContentReady(true);
      }, 0);
    });

    return () => {
      cancelAnimationFrame(frame);
      if (timeout) {
        clearTimeout(timeout);
      }
    };
  }, [isHomeSearchHandoff, isHomepageSearch]);

  useEffect(() => {
    if (
      !isHomepageSearch ||
      !searchOrigin ||
      homeSearchTransitionStarted.current
    ) {
      return;
    }

    homeSearchTransitionStarted.current = true;
    homeSearchTransition.value = withTiming(
      1,
      {
        duration: HOME_SEARCH_TRANSITION_DURATION,
        easing: Easing.out(Easing.cubic),
      },
      (finished) => {
        if (finished) {
          scheduleOnRN(setIsHomeSearchAnimationComplete, true);
        }
      },
    );
  }, [homeSearchTransition, isHomepageSearch, searchOrigin]);

  return {
    homeSearchAnimatedStyle,
    isHomeSearchAnimationComplete,
    isHomepageSearchContentReady,
    isHomeSearchHandoff,
  };
};

interface ExploreSearchHeaderProps {
  browserTabsCount: number;
  exploreSearchBar: React.ReactNode;
  homeSearchAnimatedStyle: AnimatedStyle<ViewStyle>;
  isGlass: boolean;
  isHomepageSearch: boolean;
  onBrowserTabsPress: () => void;
  searchOrigin?: SearchOrigin;
  showBrowserTabsButton: boolean;
}

const ExploreSearchHeader = ({
  browserTabsCount,
  exploreSearchBar,
  homeSearchAnimatedStyle,
  isGlass,
  isHomepageSearch,
  onBrowserTabsPress,
  searchOrigin,
  showBrowserTabsButton,
}: ExploreSearchHeaderProps) => {
  if (isHomepageSearch && searchOrigin) {
    return (
      <>
        <Animated.View style={homeSearchAnimatedStyle}>
          {exploreSearchBar}
        </Animated.View>
        <Box twClassName="h-12" />
      </>
    );
  }

  if (isHomepageSearch) {
    return (
      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        twClassName="h-12 px-4 pb-3"
      >
        <Box twClassName="flex-1">{exploreSearchBar}</Box>
      </Box>
    );
  }

  return (
    <Box
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Center}
      twClassName="gap-2 px-4 pb-3"
    >
      <Box twClassName="flex-1">{exploreSearchBar}</Box>
      {showBrowserTabsButton && (
        <BrowserTabsButton
          tabCount={browserTabsCount}
          onPress={onBrowserTabsPress}
          testID={ExploreSearchScreenSelectorsIDs.BROWSER_TABS_BUTTON}
          isGlass={isGlass}
        />
      )}
    </Box>
  );
};

const getSearchDismissVariant = (
  isHomepageSearch: boolean,
  isHeaderRefreshEnabled: boolean,
): 'back' | 'cancel' => {
  if (isHomepageSearch || isHeaderRefreshEnabled) {
    return 'back';
  }

  return 'cancel';
};

interface ShouldMountSearchContentOptions {
  isHomeSearchAnimationComplete: boolean;
  isHomepageSearch: boolean;
  isHomepageSearchContentReady: boolean;
  isHomeSearchHandoff: boolean;
  isTransitionComplete: boolean;
}

const shouldMountExploreSearchContent = ({
  isHomeSearchAnimationComplete,
  isHomepageSearch,
  isHomepageSearchContentReady,
  isHomeSearchHandoff,
  isTransitionComplete,
}: ShouldMountSearchContentOptions): boolean => {
  if (!isHomepageSearch) {
    return isTransitionComplete;
  }

  if (isHomeSearchHandoff) {
    return isHomeSearchAnimationComplete;
  }

  return isHomepageSearchContentReady;
};

/**
 * LOCAL-DUO: rough height of iOS 26's bottom search bar (field plus its
 * margins), so the last result scrolls clear of it.
 */
const DUO_NATIVE_SEARCH_BAR_INSET = 64;

const ExploreSearchScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const navigation = useNavigation<AppNavigationProp>();
  const route =
    useRoute<RouteProp<{ params: ExploreSearchRouteParams }, 'params'>>();
  const routeParams = route.params;
  const [searchQuery, setSearchQuery] = useState(() =>
    getTrimmedInitialQuery(routeParams?.initialQuery),
  );
  const [isClipboardQuery, setIsClipboardQuery] = useState(
    () => routeParams?.initialQuerySource === 'clipboard',
  );
  const isHomepageSearch = routeParams?.entryPoint === 'home';
  // LOCAL-DUO: no animated hand-off from Wallet home on any device. Home opens
  // this screen with a normal push like Explore, so the origin is ignored and
  // no return transition is scheduled.
  const searchOrigin = undefined as ExploreSearchRouteParams['searchOrigin'];
  const {
    homeSearchAnimatedStyle,
    isHomeSearchAnimationComplete,
    isHomepageSearchContentReady,
    isHomeSearchHandoff,
  } = useHomepageSearchHandoff({
    isHomepageSearch,
    screenWidth,
    searchOrigin,
  });
  const handleSearchChange = useCallback((query: string) => {
    setSearchQuery(query);
    setIsClipboardQuery(false);
  }, []);
  const handleHomepagePaste = useCallback((query: string) => {
    setSearchQuery(query);
    setIsClipboardQuery(true);
  }, []);
  const { showPastePill, handlePastePress } = useHomepageSearchPaste({
    enabled: isHomepageSearch,
    initiallyAvailable: routeParams?.pastePillVisible,
    onPaste: handleHomepagePaste,
    getSearchSessionId: getExploreSearchSessionId,
  });
  // Gates the keyboard, which iOS paints dark grey mid-push, and the results
  // subtree, whose mount blocks the JS thread while the screen slides in.
  const isTransitionComplete = useScreenTransitionComplete();
  const isHeaderRefreshEnabled = useIsExploreHeaderRefreshEnabled();
  const isSearchGlass = useIsGlassSurfaceEnabled(
    selectExploreBrandRefreshEnabled,
  );
  const browserTabsCount = useSelector(selectBrowserTabCount);
  const isBasicFunctionalityEnabled = useSelector(
    selectBasicFunctionalityEnabled,
  );
  const showBrowserTabsButton = isHeaderRefreshEnabled && browserTabsCount > 0;
  const searchQueryRef = useRef(searchQuery);
  searchQueryRef.current = searchQuery;
  const isClipboardQueryRef = useRef(isClipboardQuery);
  isClipboardQueryRef.current = isClipboardQuery;
  const isCancelPressedRef = useRef(false);

  useEffect(() => {
    // beforeRemove covers closing the screen (fires before blur); blur covers
    // leaving it mounted, e.g. switching away from the nav-bar Search tab.
    const unsubscribeFocus = navigation.addListener('focus', () => {
      isCancelPressedRef.current = false;
      renewEndedExploreSearchSession();
    });
    const unsubscribeBeforeRemove = navigation.addListener(
      'beforeRemove',
      () => {
        trackExploreSearchAbandoned(
          isCancelPressedRef.current ? 'cancel' : 'back',
          searchQueryRef.current,
          isClipboardQueryRef.current,
        );
      },
    );
    const unsubscribeBlur = navigation.addListener('blur', () => {
      trackExploreSearchAbandoned(
        isCancelPressedRef.current ? 'cancel' : 'navigate_away',
        searchQueryRef.current,
        isClipboardQueryRef.current,
      );
    });
    return () => {
      unsubscribeFocus();
      unsubscribeBeforeRemove();
      unsubscribeBlur();
    };
  }, [navigation]);

  const goBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  useEffect(() => {
    if (!routeParams?.entryPoint) {
      return;
    }

    const routeSearchQuery = getSearchQueryFromRouteParams(routeParams);
    if (routeSearchQuery !== undefined) {
      setSearchQuery(routeSearchQuery);
      setIsClipboardQuery(routeParams.initialQuerySource === 'clipboard');
    }

    // In-app tap handlers emit opened before navigation. Route params cover
    // opens without a tap handler, such as deeplinks and homepage pastes.
    if (
      routeParams.entryPoint === 'deeplink' ||
      routeParams.initialQuerySource === 'clipboard'
    ) {
      trackExploreSearchOpened(routeParams.entryPoint);
    }
  }, [routeParams]);

  const handleSearchCancel = useCallback(() => {
    isCancelPressedRef.current = true;
    setSearchQuery('');
    Keyboard.dismiss();

    if (isHomeSearchHandoff && searchOrigin) {
      scheduleHomepageSearchReturnTransition({
        origin: searchOrigin,
        showPastePill,
      });
    }

    goBack();
  }, [goBack, isHomeSearchHandoff, searchOrigin, showPastePill]);

  // LOCAL-DUO: the Duo's native search field (see headerSearchBarOptions).
  const duoSearchBarRef = useRef<SearchBarCommands>(null);
  const handleBrowserTabsPress = useCallback(() => {
    Keyboard.dismiss();
    // LOCAL-DUO: Keyboard.dismiss only blurs RN inputs, not the native field.
    duoSearchBarRef.current?.blur();
    navigation.navigate(Routes.BROWSER.HOME, {
      screen: Routes.BROWSER.VIEW,
      params: {
        showTabsView: true,
        timestamp: Date.now(),
        fromExploreSearch: true,
      },
    });
  }, [navigation]);

  const searchPlaceholder = isHomepageSearch
    ? strings('wallet.homepage_search_placeholder')
    : undefined;
  const dismissVariant = getSearchDismissVariant(
    isHomepageSearch,
    isHeaderRefreshEnabled,
  );

  // LOCAL-DUO: on the Duo, back is a native bar item (UIKit puts it in the
  // rail) and the content stops at the side safe margins, once. The animated
  // hand-off from the home search bar keeps its JS layout.
  const isDuo = getIsUnfoldedLayoutLatched();
  const horizontalSafeAreaPadding = useHorizontalSafeAreaPadding();
  const handleNativeBackPress = useCallback(() => {
    handleSearchChange('');
    handleSearchCancel();
  }, [handleSearchCancel, handleSearchChange]);
  const nativeLeftItems = useCallback(
    (): NativeStackHeaderItem[] => [
      {
        type: 'button',
        label: strings('navigation.back'),
        icon: { type: 'sfSymbol', name: 'chevron.backward' },
        onPress: handleNativeBackPress,
        sharesBackground: false,
      },
    ],
    [handleNativeBackPress],
  );
  // LOCAL-DUO: opened browser tabs as a native trailing item (rail), same
  // icon and label as the Explore tab's Duo browser item.
  const nativeRightItems = useCallback(
    (): NativeStackHeaderItem[] =>
      browserTabsCount > 0
        ? [
            {
              type: 'button',
              label: '',
              icon: { type: 'sfSymbol', name: 'square.on.square' },
              accessibilityLabel: strings('browser.opened_tabs'),
              identifier: 'explore-search-header-browser-tabs',
              onPress: handleBrowserTabsPress,
            },
          ]
        : [],
    [browserTabsCount, handleBrowserTabsPress],
  );
  const outerFloatingTabBarInset = useFloatingTabBarInset();
  const isDuoNativeHeader = useNativeHeader({
    leftItems: nativeLeftItems,
    rightItems: nativeRightItems,
    isEnabled: isDuo,
    hidesBackButton: true,
    hidesScrollEdgeEffect: true,
  });

  // LOCAL-DUO: on the Duo the field is UIKit's own search bar (iOS 26
  // integrated placement, which UIKit may put in the bottom toolbar). It
  // drives the same query state as our field, so pills, results and
  // analytics are unchanged.
  const duoKeyboardHeight = useKeyboardState((state) => state.height);
  const duoResultsBottomInset =
    Math.max(duoKeyboardHeight, insets.bottom) + DUO_NATIVE_SEARCH_BAR_INSET;
  const duoSearchPlaceholder =
    searchPlaceholder ??
    (isBasicFunctionalityEnabled
      ? strings('trending.search_placeholder')
      : strings('trending.search_sites'));
  useLayoutEffect(() => {
    if (!isDuoNativeHeader) {
      return;
    }
    navigation.setOptions({
      headerSearchBarOptions: {
        ref: duoSearchBarRef,
        placement: 'integrated',
        allowToolbarIntegration: true,
        hideWhenScrolling: false,
        hideNavigationBar: false,
        obscureBackground: false,
        autoCapitalize: 'none',
        placeholder: duoSearchPlaceholder,
        onChangeText: (event) => handleSearchChange(event.nativeEvent.text),
        onCancelButtonPress: () => handleSearchChange(''),
      },
    });
  }, [duoSearchPlaceholder, handleSearchChange, isDuoNativeHeader, navigation]);
  // Focus once the push settles (UIKit's autoFocus is Android only) and seed
  // any initial or pasted query from the route.
  const hasFocusedDuoSearchRef = useRef(false);
  useEffect(() => {
    if (
      !isDuoNativeHeader ||
      !isTransitionComplete ||
      !isBasicFunctionalityEnabled ||
      hasFocusedDuoSearchRef.current
    ) {
      return;
    }
    hasFocusedDuoSearchRef.current = true;
    if (searchQueryRef.current) {
      duoSearchBarRef.current?.setText(searchQueryRef.current);
    }
    duoSearchBarRef.current?.focus();
  }, [isBasicFunctionalityEnabled, isDuoNativeHeader, isTransitionComplete]);

  const exploreSearchBar = (
    <ExploreSearchBar
      type="interactive"
      searchQuery={searchQuery}
      onSearchChange={handleSearchChange}
      onCancel={handleSearchCancel}
      placeholder={searchPlaceholder}
      autoFocus={
        // LOCAL-DUO: focus once the push settles, as from Explore.
        isBasicFunctionalityEnabled &&
        isTransitionComplete &&
        isHomeSearchAnimationComplete
      }
      dismissVariant={dismissVariant}
      showPastePill={showPastePill}
      onPastePress={handlePastePress}
      clipboardButtonTestID={ExploreSearchScreenSelectorsIDs.CLIPBOARD_BUTTON}
      rowTwClassName={isHomepageSearch ? 'flex-1' : undefined}
      isGlass={isSearchGlass}
      hidesDismissButton={isDuoNativeHeader}
    />
  );

  // LOCAL-DUO: top on a normal iPhone; at the bottom on the Duo, where the
  // pills sit directly under the native bar.
  const searchHeader = (
    <ExploreSearchHeader
      browserTabsCount={browserTabsCount}
      exploreSearchBar={exploreSearchBar}
      homeSearchAnimatedStyle={homeSearchAnimatedStyle}
      isGlass={isSearchGlass}
      isHomepageSearch={isHomepageSearch}
      onBrowserTabsPress={handleBrowserTabsPress}
      searchOrigin={searchOrigin}
      // LOCAL-DUO: on the Duo the tabs button is in the native bar instead.
      showBrowserTabsButton={showBrowserTabsButton && !isDuoNativeHeader}
    />
  );

  const shouldMountSearchContent = shouldMountExploreSearchContent({
    isHomeSearchAnimationComplete,
    isHomepageSearch,
    isHomepageSearchContentReady,
    isHomeSearchHandoff,
    isTransitionComplete,
  });

  return (
    <Box twClassName="flex-1">
      <Box
        style={[
          {
            paddingTop:
              insets.top +
              (Platform.OS === 'android' ? 16 : 0) +
              (isDuoNativeHeader ? NATIVE_HEADER_BAR_HEIGHT : 0),
          },
          isDuo ? horizontalSafeAreaPadding : undefined,
        ]}
        twClassName="flex-1 bg-default"
      >
        <HorizontalSafeAreaPaddedProvider value={isDuo}>
          {isDuoNativeHeader ? null : searchHeader}

          <FloatingTabBarInsetContext.Provider
            value={
              isDuoNativeHeader
                ? duoResultsBottomInset
                : outerFloatingTabBarInset
            }
          >
            {isBasicFunctionalityEnabled ? (
              <PerpsSectionProvider>
                {shouldMountSearchContent ? (
                  <ExploreSearchContent
                    searchQuery={searchQuery}
                    redactSearchQuery={isClipboardQuery}
                    entryPoint={routeParams?.entryPoint}
                  />
                ) : (
                  <ExploreSearchLoadingContent />
                )}
              </PerpsSectionProvider>
            ) : (
              <BasicFunctionalityEmptyState />
            )}
          </FloatingTabBarInsetContext.Provider>
        </HorizontalSafeAreaPaddedProvider>
      </Box>
    </Box>
  );
};

export default ExploreSearchScreen;
