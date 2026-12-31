import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { LayoutChangeEvent } from 'react-native';
import Animated, {
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { AnimationDuration } from '@metamask/design-tokens';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import type { AppNavigationProp } from '../../../core/NavigationService/types';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  Box,
  Text,
  // TextFieldSearch, // TODO(activity-redesign): restore with the unified list + filtering
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../locales/i18n';
import { useHeaderGlassInset } from '../../../component-library/components-temp/HeaderGlass';
import HeaderStandardAnimatedGlass from '../../../component-library/components-temp/HeaderStandardAnimatedGlass';
import { selectGlassHeadersEnabled } from '../../../selectors/featureFlagController/glassHeaders';
import Routes from '../../../constants/navigation/Routes';
import { ActivityScreenSelectorsIDs } from './ActivityScreen.testIds';
import {
  ACTIVITY_TYPE_FILTER_LABEL_KEY,
  createActivityTypeFilterNavDetails,
} from './components/ActivityTypeFilterSheet';
import {
  PERPS_ACTIVITY_FILTER_LABEL_KEY,
  createPerpsActivityFilterNavDetails,
} from './components/PerpsActivityFilterSheet';
import { createActivityNetworkFilterNavDetails } from './components/ActivityNetworkFilterSheet';
import AssetListControlBar from './components/AssetListControlBar';
import ActivityList, {
  // eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
  type ActivityListHandle,
  // eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
} from '../ActivityList';
import type { CaipChainId } from '@metamask/utils';
import {
  ActivityTypeFilter,
  PerpsActivityFilter,
  getPerpsSubFilterKinds,
  resolveInitialActivityTypeFilter,
  type ActivityScreenParams,
} from './types';
import { useNetworkFilterOptions } from './hooks/useNetworkFilterOptions';
import { selectPerpsEnabledFlag } from '../../UI/Perps/selectors/featureFlags';
import { selectBridgeLimitOrderFeatureFlags } from '../../../selectors/bridge/featureFlags';
import {
  navigateWithDetails,
  useParams,
} from '../../../util/navigation/navUtils';
import { useTrackFilterClicked } from '../../hooks/useTrackFilterClicked';
import {
  ALL_NETWORKS_FILTER_VALUE,
  FilterLocation,
  FilterType,
} from '../../../core/Analytics/events/filters';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import ErrorBoundary from '../ErrorBoundary';
import {
  getPerpsAggregateFillsPreference,
  setPerpsAggregateFillsPreference,
} from '../../UI/Perps/utils/perpsFillDisplayStorage';

// Far enough past any screen edge to hide a chip copy without fading it.
const HIDDEN_CHIPS_OFFSET = -10000;

const ActivityScreen = () => {
  const tw = useTailwind();
  const navigation = useNavigation<AppNavigationProp>();

  const scrollY = useSharedValue(0);
  const titleSectionHeight = useSharedValue(0);

  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const { top: topInset } = useSafeAreaInsets();
  const { inset: headerInset, onLayout: handleHeaderLayout } =
    useHeaderGlassInset(isGlassHeader, topInset);

  const handleTitleLayout = useCallback(
    (event: LayoutChangeEvent) => {
      titleSectionHeight.value = event.nativeEvent.layout.height;
    },
    [titleSectionHeight],
  );

  // TODO(activity-redesign): restore the search input with the unified list + filtering.
  // const [searchQuery, setSearchQuery] = useState('');
  // TODO: restore `ActivityTypeFilter.All` as the default once data-source
  // unification lands. See `ACTIVITY_TYPE_FILTER_ORDER` in ./types.ts.
  const params = useParams<ActivityScreenParams>();
  const {
    initialTypeFilter: initialTypeFilterParam,
    redirectToPerpsTransactions: redirectToPerpsParam,
    redirectToOrders: redirectToOrdersParam,
    initialPerpsFilter: initialPerpsFilterParam,
    entryPoint,
  } = params;
  const [selectedTypeFilter, setTypeFilter] = useState<ActivityTypeFilter>(() =>
    resolveInitialActivityTypeFilter(params),
  );
  const isPerpsEnabled = useSelector(selectPerpsEnabledFlag);
  // Redirects can still ask for Perps while its kill switch is off.
  const typeFilter =
    !isPerpsEnabled && selectedTypeFilter === ActivityTypeFilter.Perps
      ? ActivityTypeFilter.Transactions
      : selectedTypeFilter;
  const [networkFilter, setNetworkFilter] = useState<CaipChainId[] | null>(
    null,
  );
  const [perpsFilter, setPerpsFilter] = useState<PerpsActivityFilter>(
    () => initialPerpsFilterParam ?? PerpsActivityFilter.Trades,
  );

  const limitOrderChainIds = useSelector(
    selectBridgeLimitOrderFeatureFlags,
  )?.enabledChainIds;
  const networkFilterChainIds =
    typeFilter === ActivityTypeFilter.LimitOrders
      ? limitOrderChainIds
      : undefined;
  const networkOptions = useNetworkFilterOptions(networkFilterChainIds);
  const trackFilterClicked = useTrackFilterClicked();

  // TODO(activity-redesign): restore with the search input.
  // const handleClearSearch = useCallback(() => {
  //   setSearchQuery('');
  // }, []);

  const handleSelectTypeFilter = useCallback(
    (filter: ActivityTypeFilter) => {
      setTypeFilter(filter);
      if (filter !== ActivityTypeFilter.Perps) {
        setPerpsFilter(PerpsActivityFilter.Trades);
      }
      if (filter === ActivityTypeFilter.LimitOrders && limitOrderChainIds) {
        setNetworkFilter((current) =>
          current?.every((chainId) => limitOrderChainIds.includes(chainId))
            ? current
            : null,
        );
      }
    },
    [limitOrderChainIds],
  );

  useEffect(() => {
    if (
      initialTypeFilterParam === undefined &&
      !redirectToPerpsParam &&
      !redirectToOrdersParam &&
      initialPerpsFilterParam === undefined
    ) {
      return;
    }
    const resolvedTypeFilter = resolveInitialActivityTypeFilter({
      initialTypeFilter: initialTypeFilterParam,
      redirectToPerpsTransactions: redirectToPerpsParam,
      redirectToOrders: redirectToOrdersParam,
    });
    handleSelectTypeFilter(resolvedTypeFilter);
    if (resolvedTypeFilter === ActivityTypeFilter.Perps) {
      setPerpsFilter(initialPerpsFilterParam ?? PerpsActivityFilter.Trades);
    }
    navigation.setParams({
      initialTypeFilter: undefined,
      redirectToPerpsTransactions: undefined,
      redirectToOrders: undefined,
      initialPerpsFilter: undefined,
    });
  }, [
    initialTypeFilterParam,
    redirectToPerpsParam,
    redirectToOrdersParam,
    initialPerpsFilterParam,
    handleSelectTypeFilter,
    navigation,
  ]);

  const typeFilterLabel = strings(ACTIVITY_TYPE_FILTER_LABEL_KEY[typeFilter]);

  const showPerpsFilter = typeFilter === ActivityTypeFilter.Perps;
  const showNetworkFilter =
    typeFilter !== ActivityTypeFilter.Perps &&
    typeFilter !== ActivityTypeFilter.Predictions;

  const effectiveNetworkFilter = useMemo<CaipChainId[] | null>(
    () => (showNetworkFilter ? networkFilter : null),
    [showNetworkFilter, networkFilter],
  );

  const isNetworkFilterActive =
    Array.isArray(effectiveNetworkFilter) && effectiveNetworkFilter.length > 0;
  const selectedNetworkName = isNetworkFilterActive
    ? networkOptions.find((n) => n.caipChainId === effectiveNetworkFilter[0])
        ?.name
    : undefined;
  const networkFilterLabel =
    isNetworkFilterActive && selectedNetworkName
      ? selectedNetworkName
      : strings('activity_view.filter_all_networks');

  const perpsFilterLabel = strings(
    PERPS_ACTIVITY_FILTER_LABEL_KEY[perpsFilter],
  );

  const handleSelectNetwork = useCallback(
    (chainIds: CaipChainId[] | null) => {
      trackFilterClicked({
        location: FilterLocation.Activity,
        filter_type: FilterType.Network,
        from_network: networkFilter?.[0] ?? ALL_NETWORKS_FILTER_VALUE,
        to_network: chainIds?.[0] ?? ALL_NETWORKS_FILTER_VALUE,
      });

      setNetworkFilter(chainIds);
    },
    [networkFilter, trackFilterClicked],
  );

  const handleSelectPerpsFilter = useCallback((filter: PerpsActivityFilter) => {
    setPerpsFilter(filter);
  }, []);

  const handleOpenTypeSheet = useCallback(() => {
    navigateWithDetails(
      navigation,
      createActivityTypeFilterNavDetails({
        selected: typeFilter,
        onSelect: handleSelectTypeFilter,
      }),
    );
  }, [navigation, typeFilter, handleSelectTypeFilter]);

  const handleOpenNetworkSheet = useCallback(() => {
    navigateWithDetails(
      navigation,
      createActivityNetworkFilterNavDetails({
        selectedNetwork: networkFilter,
        onNetworkSelect: handleSelectNetwork,
        enabledChainIds: networkFilterChainIds,
      }),
    );
  }, [navigation, networkFilter, handleSelectNetwork, networkFilterChainIds]);

  const handleOpenPerpsSheet = useCallback(() => {
    navigateWithDetails(
      navigation,
      createPerpsActivityFilterNavDetails({
        selected: perpsFilter,
        onSelect: handleSelectPerpsFilter,
      }),
    );
  }, [navigation, perpsFilter, handleSelectPerpsFilter]);

  const typeChip = useMemo(
    () => ({
      label: typeFilterLabel,
      onPress: handleOpenTypeSheet,
      testID: ActivityScreenSelectorsIDs.TYPE_FILTER_CHIP,
    }),
    [typeFilterLabel, handleOpenTypeSheet],
  );

  const secondaryChip = useMemo(() => {
    if (showPerpsFilter) {
      return {
        label: perpsFilterLabel,
        onPress: handleOpenPerpsSheet,
        testID: ActivityScreenSelectorsIDs.PERPS_FILTER_CHIP,
      };
    }
    if (showNetworkFilter) {
      return {
        label: networkFilterLabel,
        onPress: handleOpenNetworkSheet,
        testID: ActivityScreenSelectorsIDs.NETWORK_FILTER_CHIP,
      };
    }
    return null;
  }, [
    showPerpsFilter,
    showNetworkFilter,
    perpsFilterLabel,
    networkFilterLabel,
    handleOpenPerpsSheet,
    handleOpenNetworkSheet,
  ]);

  const subFilterKinds = showPerpsFilter
    ? getPerpsSubFilterKinds(perpsFilter)
    : undefined;

  // Perps fills are the only rows that can be collapsed per order, so the control is offered
  // on the Trades sub-filter and nowhere else. The choice persists across sessions.
  const [aggregateFills, setAggregateFills] = useState(
    getPerpsAggregateFillsPreference,
  );
  const handleAggregateFillsChange = useCallback((isSelected: boolean) => {
    setAggregateFills(isSelected);
    setPerpsAggregateFillsPreference(isSelected);
  }, []);
  const aggregatedToggle = useMemo(
    () =>
      showPerpsFilter && perpsFilter === PerpsActivityFilter.Trades
        ? {
            isSelected: aggregateFills,
            onChange: handleAggregateFillsChange,
            testID: ActivityScreenSelectorsIDs.AGGREGATED_CHECKBOX,
          }
        : null,
    [showPerpsFilter, perpsFilter, aggregateFills, handleAggregateFillsChange],
  );

  const handleBackPress = useCallback(() => {
    if (navigation.canGoBack()) {
      navigation.goBack();
      return;
    }
    navigation.navigate(Routes.HOME_TABS);
  }, [navigation]);

  const activityListRef = useRef<ActivityListHandle>(null);

  const handleHeaderTitlePress = useCallback(() => {
    activityListRef.current?.scrollToTop();
  }, []);

  const [isFilterBarPinned, setIsFilterBarPinned] = useState(false);
  const isPinned = useDerivedValue(
    () =>
      titleSectionHeight.value > 0 && scrollY.value >= titleSectionHeight.value,
  );
  const pinnedFilterBarHeight = useSharedValue(0);
  const backdropExtension = useSharedValue(0);
  const handlePinnedFilterBarLayout = useCallback(
    (event: LayoutChangeEvent) => {
      pinnedFilterBarHeight.value = event.nativeEvent.layout.height;
    },
    [pinnedFilterBarHeight],
  );

  useAnimatedReaction(
    () => isPinned.value,
    (pinned, previous) => {
      if (pinned !== previous) {
        backdropExtension.value = withTiming(
          pinned ? pinnedFilterBarHeight.value : 0,
          { duration: AnimationDuration.Fast },
        );
        runOnJS(setIsFilterBarPinned)(pinned);
      }
    },
  );

  // Glass swaps the chip copies on the UI thread; off-screen, not faded, since iOS drops glass under animated opacity.
  const pinnedCopyStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: isPinned.value ? 0 : HIDDEN_CHIPS_OFFSET }],
  }));
  const inListCopyStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: isPinned.value ? HIDDEN_CHIPS_OFFSET : 0 }],
  }));
  const isInListCopyHidden = isGlassHeader && isFilterBarPinned;

  const activityListHeader = useMemo(
    () => (
      <Box>
        <Box className="px-4 pt-3" onLayout={handleTitleLayout}>
          <Box className="pb-4">
            <Text variant={TextVariant.HeadingLg}>
              {strings('activity_view.title')}
            </Text>
          </Box>

          {/* TODO(activity-redesign): restore the search input with the unified list + filtering.
          <Box className="pb-4">
            <TextFieldSearch
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder={strings('activity_view.search_placeholder')}
              onPressClearButton={handleClearSearch}
              testID={ActivityScreenSelectorsIDs.SEARCH_INPUT}
            />
          </Box>
          */}
        </Box>

        {/* On glass the pinned copy has no background, so this copy hides while pinned. */}
        <Animated.View
          style={isGlassHeader ? inListCopyStyle : undefined}
          pointerEvents={isInListCopyHidden ? 'none' : 'auto'}
          accessibilityElementsHidden={isInListCopyHidden}
          importantForAccessibility={
            isInListCopyHidden ? 'no-hide-descendants' : 'auto'
          }
        >
          <AssetListControlBar
            typeChip={typeChip}
            secondaryChip={secondaryChip}
            aggregatedToggle={aggregatedToggle}
            isGlass={isGlassHeader}
            testID={ActivityScreenSelectorsIDs.FILTER_BAR_IN_LIST}
          />
        </Animated.View>
      </Box>
    ),
    [
      handleTitleLayout,
      typeChip,
      secondaryChip,
      aggregatedToggle,
      isGlassHeader,
      isInListCopyHidden,
      inListCopyStyle,
    ],
  );

  const solidPinnedFilterBar = isFilterBarPinned ? (
    <Box className="absolute inset-x-0 top-0 bg-default">
      {/* TODO(activity-redesign): restore the search input with the unified list + filtering.
      <Box className="pb-4">
        <TextFieldSearch
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder={strings('activity_view.search_placeholder')}
          onPressClearButton={handleClearSearch}
        />
      </Box>
      */}
      <AssetListControlBar
        typeChip={typeChip}
        secondaryChip={secondaryChip}
        aggregatedToggle={aggregatedToggle}
        suppressTestIDs
      />
    </Box>
  ) : null;

  // Always mounted and a layer above the header, so it shows without a React round trip.
  const glassPinnedFilterBar = (
    <Animated.View
      style={[
        tw.style('absolute left-0 right-0 z-20'),
        { top: headerInset },
        pinnedCopyStyle,
      ]}
      onLayout={handlePinnedFilterBarLayout}
      pointerEvents={isFilterBarPinned ? 'box-none' : 'none'}
      accessibilityElementsHidden={!isFilterBarPinned}
      importantForAccessibility={
        isFilterBarPinned ? 'auto' : 'no-hide-descendants'
      }
    >
      <AssetListControlBar
        typeChip={typeChip}
        secondaryChip={secondaryChip}
        aggregatedToggle={aggregatedToggle}
        suppressTestIDs
        isGlass
        isPinned
        testID={ActivityScreenSelectorsIDs.FILTER_BAR_PINNED}
      />
    </Animated.View>
  );

  return (
    <ErrorBoundary navigation={navigation} view="ActivityScreen">
      <SafeAreaView
        edges={[]}
        style={tw.style('flex-1 bg-default')}
        testID={ActivityScreenSelectorsIDs.SAFE_AREA_VIEW}
      >
        <Box className="flex-1 bg-default">
          <HeaderStandardAnimatedGlass
            isGlass={isGlassHeader}
            onLayout={handleHeaderLayout}
            backdropExtension={backdropExtension}
            testID={ActivityScreenSelectorsIDs.HEADER}
            includesTopInset
            title={strings('activity_view.title')}
            titleProps={{
              onPress: handleHeaderTitlePress,
              suppressHighlighting: true,
              accessibilityRole: 'button',
            }}
            scrollY={scrollY}
            titleSectionHeight={titleSectionHeight}
            onBack={handleBackPress}
            backButtonProps={{ testID: ActivityScreenSelectorsIDs.BACK_BUTTON }}
          />

          <Box className="flex-1">
            <ActivityList
              ref={activityListRef}
              header={activityListHeader}
              scrollY={scrollY}
              contentTopInset={headerInset}
              typeFilter={typeFilter}
              networkFilter={effectiveNetworkFilter}
              subFilterKinds={subFilterKinds}
              aggregateFills={aggregateFills}
              trackScreenViewed
              entryPoint={entryPoint}
            />

            {isGlassHeader ? null : solidPinnedFilterBar}
          </Box>

          {isGlassHeader ? glassPinnedFilterBar : null}
        </Box>
      </SafeAreaView>
    </ErrorBoundary>
  );
};

export default ActivityScreen;
