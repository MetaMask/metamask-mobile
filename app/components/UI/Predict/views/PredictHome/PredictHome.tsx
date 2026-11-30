import React, { useCallback, useRef } from 'react';
import { LayoutChangeEvent } from 'react-native';
import Animated from 'react-native-reanimated';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { useSelector } from 'react-redux';
import {
  useNavigation,
  useRoute,
  RouteProp,
  useFocusEffect,
} from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  Box,
  Text,
  TextVariant,
  SectionDivider,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import Routes from '../../../../../constants/navigation/Routes';
import Engine from '../../../../../core/Engine';
import { useTheme } from '../../../../../util/theme';
import { PredictEventValues } from '../../constants/eventNames';
import { usePredictSearch } from '../../hooks/usePredictSearch';
import { usePredictSectionImpressions } from '../../hooks/usePredictSectionImpressions';
import { usePredictStackedHeader } from '../../hooks/usePredictStackedHeader';
import { PredictNavigationParamList } from '../../types/navigation';
import PredictHeaderStacked from '../../components/PredictHeaderStacked';
import PredictSearchOverlay from '../../components/PredictSearchOverlay';
import PredictWithdrawUnavailableSheet, {
  type PredictWithdrawUnavailableSheetRef,
} from '../../components/PredictWithdrawUnavailableSheet';
import { PredictPortfolioModule } from './components/PredictPortfolio';
import PredictLiveNowSection from './components/PredictLiveNowSection';
import PredictCategoriesSection from './components/PredictCategoriesSection';
import PredictPopularTodaySection from './components/PredictPopularTodaySection';
import PredictTrendingSection from './components/PredictTrendingSection';
import { PredictHomeSelectorsIDs } from '../../Predict.testIds';
import PredictFeedBanner from '../../components/PredictFeedBanner';
import { PredictFeedBannerPosition } from '../../constants/feedBanner';
import PredictOffline from '../../components/PredictOffline';
import { usePredictTrendingSection } from './components/PredictTrendingSection/usePredictTrendingSection';
import { usePredictLiveNowSection } from './components/PredictLiveNowSection/usePredictLiveNowSection';
import { POPULAR_TODAY_FILTER_PARAMS } from './components/PredictPopularTodaySection/PredictPopularTodaySection';
import { usePredictFilterOptions } from '../../hooks/usePredictFilterOptions';
import { useHeaderGlassInset } from '../../../../../component-library/components-temp/HeaderGlass';
import { useIsGlassSurfaceEnabled } from '../../../../hooks/useIsGlassSurfaceEnabled';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';
import { selectPredictBrandRefreshEnabled } from '../../../../../selectors/featureFlagController/predictBrandRefresh';

/**
 * Redesigned Predict homepage shell (PRED-834).
 *
 * A single vertical scroll page with a stacked/collapsing header: a large
 * "Predictions" title sits at the top of the scroll content and collapses into
 * the nav bar's compact title as the user scrolls (Figma HeaderStackedStandard).
 * The body composes section-specific components in Figma order — placeholders
 * for now, swapped for real sections in later tickets.
 *
 * Mounted at the existing Predict MARKET_LIST route only when
 * `predictHomeRedesign.enabled` is true; otherwise `PredictFeed` renders.
 */
const PredictHome: React.FC = () => {
  const tw = useTailwind();
  const { colors } = useTheme();
  const navigation = useNavigation<AppNavigationProp>();
  const route =
    useRoute<RouteProp<PredictNavigationParamList, 'PredictMarketList'>>();
  const transactionActiveAbTests = route.params?.transactionActiveAbTests;
  // Use the entry point the navigator passed; do NOT default. Falling back to a
  // concrete value (e.g. `predict_feed`) would attribute home search engagement
  // to the wrong surface. When unknown, the analytics mapper omits `entry_point`
  // rather than bucketing it incorrectly.
  const entryPoint = route.params?.entryPoint;

  const { scrollY, titleSectionHeight, onScroll, setTitleSectionHeight } =
    usePredictStackedHeader();
  const isBrandRefresh = useSelector(selectPredictBrandRefreshEnabled) === true;
  const isGlass = useIsGlassSurfaceEnabled(selectPredictBrandRefreshEnabled);
  // Offline is local-only UI on every hardware tier, so the header drops its
  // glass; LOW hardware already gets an opaque capsule from the glass
  // material. An unknown network keeps the glass.
  const isOffline = useNetworkTier() === 'NONE';
  const isGlassHeader = isBrandRefresh && !isOffline;
  const safeAreaInsets = useSafeAreaInsets();
  const { inset: floatingHeaderInset, onLayout: handleFloatingHeaderLayout } =
    useHeaderGlassInset(isGlassHeader, safeAreaInsets.top);

  const handleSectionViewed = useCallback(
    (sectionId: string) => {
      Engine.context.PredictController.trackHomeSectionInteraction({
        sectionId,
        actionType: PredictEventValues.ACTION_TYPE.VIEWED,
        entryPoint,
      });
    },
    [entryPoint],
  );

  const {
    registerSection,
    setViewportHeight,
    reset: resetImpressions,
  } = usePredictSectionImpressions({
    scrollY,
    onSectionViewed: handleSectionViewed,
  });

  // Fire "home viewed" once per focus, and reset section impressions so a
  // return visit can re-fire section-viewed events.
  useFocusEffect(
    useCallback(() => {
      Engine.context.PredictController.trackHomeViewed({ entryPoint });
      resetImpressions();

      return () => {
        if (entryPoint) {
          navigation.setParams({ entryPoint: undefined });
        }
      };
    }, [entryPoint, navigation, resetImpressions]),
  );

  const {
    isSearchVisible,
    searchQuery,
    setSearchQuery,
    showSearch,
    clearSearchAndClose,
  } = usePredictSearch();

  const handleShowSearch = useCallback(() => {
    Engine.context.PredictController.trackSearchInteracted({
      interactionType: PredictEventValues.SEARCH_INTERACTION.OPENED,
      entryPoint,
    });
    showSearch();
  }, [entryPoint, showSearch]);

  const handleBackPress = useCallback(() => {
    if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      navigation.navigate(Routes.WALLET.HOME, {
        screen: Routes.WALLET_VIEW,
      });
    }
  }, [navigation]);

  const handleTitleLayout = useCallback(
    (event: LayoutChangeEvent) => {
      setTitleSectionHeight(event.nativeEvent.layout.height);
    },
    [setTitleSectionHeight],
  );

  const withdrawUnavailableSheetRef =
    useRef<PredictWithdrawUnavailableSheetRef>(null);
  const {
    error: homeError,
    markets: homeMarkets,
    refetch: retryHome,
  } = usePredictTrendingSection();
  const showHomeError = Boolean(homeError) && homeMarkets.length === 0;

  // Visibility signals for sections that can hide themselves (return null).
  // Hoisting these lets us gate the surrounding dividers/padding/impression
  // wrappers so hidden sections don't leave stray lines, empty gaps, or
  // register phantom in-view impressions. Both sections call the same hooks
  // internally and hit the same React Query cache keys, so there is exactly
  // one underlying fetch shared between PredictHome and the section.
  const { isEmpty: isLiveNowEmpty } = usePredictLiveNowSection();
  const {
    filterOptions: popularTodayFilterOptions,
    isLoading: isPopularTodayLoading,
  } = usePredictFilterOptions(POPULAR_TODAY_FILTER_PARAMS);
  const isPopularTodayEmpty =
    !isPopularTodayLoading && popularTodayFilterOptions.length === 0;
  const handleDepositWalletWithdrawPress = useCallback(() => {
    withdrawUnavailableSheetRef.current?.onOpenBottomSheet();
  }, []);

  return (
    <SafeAreaView
      edges={{ bottom: 'off' }}
      style={tw.style('flex-1 bg-default')}
    >
      <Box
        testID={PredictHomeSelectorsIDs.CONTAINER}
        twClassName="flex-1"
        style={{ backgroundColor: colors.background.default }}
      >
        {/* Mounted before the content so assistive tech reads the header first. */}
        <PredictHeaderStacked
          scrollY={scrollY}
          titleSectionHeight={titleSectionHeight}
          onBack={handleBackPress}
          onSearchPress={handleShowSearch}
          isGlass={isGlassHeader}
          onLayout={isGlassHeader ? handleFloatingHeaderLayout : undefined}
        />

        {showHomeError ? (
          <Box twClassName="flex-1" style={{ paddingTop: floatingHeaderInset }}>
            <PredictOffline onRetry={retryHome} />
          </Box>
        ) : (
          <Animated.ScrollView
            testID={PredictHomeSelectorsIDs.SCROLL_VIEW}
            onScroll={onScroll}
            onLayout={setViewportHeight}
            scrollEventThrottle={16}
            showsVerticalScrollIndicator={false}
            style={tw.style('flex-1')}
            contentContainerStyle={[
              tw.style('px-4 pb-8'),
              { paddingTop: floatingHeaderInset },
            ]}
          >
            <Box
              testID={PredictHomeSelectorsIDs.TITLE_SECTION}
              onLayout={handleTitleLayout}
              twClassName="pt-5 pb-1"
            >
              <Text
                testID={PredictHomeSelectorsIDs.TITLE}
                variant={TextVariant.HeadingMd}
              >
                {strings('wallet.predict')}
              </Text>
            </Box>

            <Box>
              <PredictFeedBanner
                position={PredictFeedBannerPosition.BeforePortfolio}
              />
              <Box twClassName="pb-3">
                <PredictPortfolioModule
                  isGlass={isGlass}
                  onDepositWalletWithdrawPress={
                    handleDepositWalletWithdrawPress
                  }
                />
              </Box>
              <PredictFeedBanner
                position={PredictFeedBannerPosition.AfterPortfolio}
              />
              <Box twClassName="-mx-4">
                <SectionDivider />
              </Box>
              {!isLiveNowEmpty && (
                <Box
                  testID={PredictHomeSelectorsIDs.LIVE_NOW_IMPRESSION}
                  onLayout={registerSection(
                    PredictEventValues.SECTION_ID.LIVE_NOW,
                  )}
                  twClassName="pt-3 pb-3"
                >
                  <PredictLiveNowSection />
                </Box>
              )}
              <PredictFeedBanner
                position={PredictFeedBannerPosition.AfterLiveNow}
              />
              <Box twClassName="-mx-4">
                <SectionDivider />
              </Box>
              <Box
                testID={PredictHomeSelectorsIDs.CATEGORIES_IMPRESSION}
                onLayout={registerSection(
                  PredictEventValues.SECTION_ID.CATEGORIES,
                )}
                twClassName="pt-3 pb-3"
              >
                <PredictCategoriesSection />
              </Box>
              <PredictFeedBanner
                position={PredictFeedBannerPosition.AfterCategories}
              />
              <Box twClassName="-mx-4">
                <SectionDivider />
              </Box>
              {!isPopularTodayEmpty && (
                <Box
                  testID={PredictHomeSelectorsIDs.POPULAR_TODAY_IMPRESSION}
                  onLayout={registerSection(
                    PredictEventValues.SECTION_ID.POPULAR_TODAY,
                  )}
                  twClassName="pt-3 pb-3"
                >
                  <PredictPopularTodaySection />
                </Box>
              )}
              <PredictFeedBanner
                position={PredictFeedBannerPosition.AfterPopularToday}
              />
              <Box twClassName="-mx-4">
                <SectionDivider />
              </Box>
              <Box
                testID={PredictHomeSelectorsIDs.TRENDING_IMPRESSION}
                onLayout={registerSection(
                  PredictEventValues.SECTION_ID.TRENDING,
                )}
                twClassName="pt-3"
              >
                <PredictTrendingSection />
              </Box>
              <PredictFeedBanner
                position={PredictFeedBannerPosition.AfterTrending}
              />
            </Box>
          </Animated.ScrollView>
        )}

        <PredictSearchOverlay
          isVisible={isSearchVisible}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onClose={clearSearchAndClose}
          transactionActiveAbTests={transactionActiveAbTests}
          entryPoint={entryPoint}
        />
      </Box>
      <Box pointerEvents="box-none" twClassName="absolute inset-0 z-50">
        <PredictWithdrawUnavailableSheet ref={withdrawUnavailableSheetRef} />
      </Box>
    </SafeAreaView>
  );
};

export default PredictHome;
