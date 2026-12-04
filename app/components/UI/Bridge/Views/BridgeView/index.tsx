import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from 'react';
import { View } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import {
  type RouteProp,
  useNavigation,
  useRoute,
} from '@react-navigation/native';
import PagerView from 'react-native-pager-view';
import { GestureDetector } from 'react-native-gesture-handler';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  BadgeStatus,
  BadgeStatusStatus,
  Box,
  IconName,
} from '@metamask/design-system-react-native';
import {
  TabsBar,
  type TabItem,
} from '../../../../../component-library/components-temp/Tabs';
import { strings } from '../../../../../../locales/i18n';
import Routes from '../../../../../constants/navigation/Routes';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import Engine from '../../../../../core/Engine';
import {
  resetBridgeState,
  selectBridgeViewMode,
  selectDestAddress,
  selectDestToken,
  selectSlippage,
  selectSourceAmount,
  selectSourceToken,
  setDestAmount,
  setSelectedQuoteRequestId,
  setBridgeViewMode,
  setLimitOrderCostTolerance,
  setLimitOrderExpirationMinutes,
  setRecurringEveryUnit,
  setRecurringEveryValue,
  setRecurringRepeatCount,
} from '../../../../../core/redux/slices/bridge';
import { BridgeViewMode } from '../../types';
import { useBridgeSession } from '../../hooks/useBridgeSession';
import { useEnsureDestTokenSecurityData } from '../../hooks/useEnsureDestTokenSecurityData';
import {
  selectBridgeLimitOrderTabEnabledFlag,
  selectBridgeRecurringBuyTabEnabledFlag,
} from '../../../../../selectors/bridge/featureFlags';
import { BridgeTabKey } from './BridgeView.constants';
import { BridgeViewSelectorsIDs } from './BridgeView.testIds';
import BridgeTabPage from './BridgeTabPage';
import type { QuoteParams } from '../../providers/SwapQuotesProvider/utils';
import { selectSourceWalletAddress } from '../../../../../selectors/bridge';
import type { BridgeRouteParams } from '../../hooks/useSwapBridgeNavigation';
import { useInitialSourceToken } from '../../hooks/useInitialSourceToken';
import { useInitialDestToken } from '../../hooks/useInitialDestToken';
import { useReconcileInputsForNonMarketSwapTab } from '../../hooks/useReconcileInputsForNonMarketSwapTab';
import { OrdersTabKey } from '../../components/OrdersTabs';
import { useTrackSwapPageViewed } from '../../hooks/useTrackSwapPageViewed';
import { useTabPager } from '../../hooks/useTabPager';
import { useFirstPageSwipeGesture } from '../../hooks/useFirstPageSwipeGesture';
import { MetaMetricsSwapsEventSource } from '@metamask/bridge-controller';
import HeaderStandardGlass from '../../../../../component-library/components-temp/HeaderStandardGlass';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';
import { getHardwareTier } from '../../../../../util/deviceCapability';
import {
  selectBridgeLimitTabSeen,
  selectBridgeRecurringTabSeen,
} from '../../../../../reducers/user/selectors';
import {
  setBridgeLimitTabSeen,
  setBridgeRecurringTabSeen,
} from '../../../../../actions/user';
import type { RootState } from '../../../../../reducers';
import {
  CONNECTION_WARMUP_AB_KEY,
  FirstQuoteAbTestVariant,
  selectFirstQuoteAbTestVariant,
} from '../../utils/firstQuoteFlushAbTestConfig';
import { swapQuoteFetchTrace } from '../../utils/swapQuoteFetchTrace';
import { warmUpBridgeConnection } from '../../../../../core/Engine/controllers/bridge-controller/bridge-controller-init';

const BridgeView = () => {
  const tw = useTailwind();
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  // Low-RAM devices only ever mount the rendered tab, so the incoming page
  // fills in once the pager settles instead of while it slides.
  const [isLowHardware] = useState(() => getHardwareTier() === 'LOW');
  const {
    selectedTab,
    renderedTab,
    setSelectedTab,
    setRenderedTab,
    setLimitOrdersTab,
    setRecurringOrdersTab,
    setQuoteParams,
  } = useBridgeSession();
  const navigation = useNavigation<AppNavigationProp>();
  const route = useRoute<RouteProp<{ params: BridgeRouteParams }, 'params'>>();
  const dispatch = useDispatch();
  const bridgeViewMode = useSelector(selectBridgeViewMode);
  const sourceToken = useSelector(selectSourceToken);
  const destToken = useSelector(selectDestToken);
  const sourceAmount = useSelector(selectSourceAmount);
  const slippage = useSelector(selectSlippage);
  const walletAddress = useSelector(selectSourceWalletAddress);
  const destAddress = useSelector(selectDestAddress);
  useEnsureDestTokenSecurityData();

  const isConnectionWarmupEnabled = useSelector(
    (state: RootState) =>
      selectFirstQuoteAbTestVariant(state, CONNECTION_WARMUP_AB_KEY) ===
      FirstQuoteAbTestVariant.Treatment,
  );
  useEffect(() => {
    if (isConnectionWarmupEnabled) {
      warmUpBridgeConnection();
    }
  }, [isConnectionWarmupEnabled]);

  const isLimitOrderTabEnabled = useSelector(
    selectBridgeLimitOrderTabEnabledFlag,
  );
  const hasSeenLimitTab = useSelector(selectBridgeLimitTabSeen);
  const showLimitTabNewDot = isLimitOrderTabEnabled && !hasSeenLimitTab;
  const isRecurringBuyTabEnabled = useSelector(
    selectBridgeRecurringBuyTabEnabledFlag,
  );
  const hasSeenRecurringTab = useSelector(selectBridgeRecurringTabSeen);
  const showRecurringTabNewDot =
    isRecurringBuyTabEnabled && !hasSeenRecurringTab;
  const initialTab = route.params?.initialTab;
  const initialSourceToken = route.params?.sourceToken;
  const initialSourceAmount = route.params?.sourceAmount;
  const initialDestToken = route.params?.destToken;
  const tokenInitializationKey =
    route.params?.sourcePage === 'deeplink'
      ? route.params.swapViewTraceId
      : undefined;
  const initialLimitOrderExpirationMinutes =
    route.params?.initialLimitOrderExpirationMinutes;
  const initialLimitOrderPriceTolerance =
    route.params?.initialLimitOrderPriceTolerance;
  const initialRecurringSchedule = route.params?.initialRecurringSchedule;

  /** The entry point location for analytics (e.g. Main View, Token View, Trending Explore) */
  const location =
    route.params?.location ?? MetaMetricsSwapsEventSource.MainView;

  useInitialSourceToken(
    initialSourceToken,
    initialSourceAmount,
    tokenInitializationKey,
  );
  useInitialDestToken(
    initialSourceToken,
    initialDestToken,
    tokenInitializationKey,
  );
  useReconcileInputsForNonMarketSwapTab({
    renderedTab,
    sourceToken,
    destToken,
  });

  useEffect(() => {
    if (route.params?.bridgeViewMode && bridgeViewMode === undefined) {
      dispatch(setBridgeViewMode(route.params.bridgeViewMode));
    }
  }, [bridgeViewMode, dispatch, route.params?.bridgeViewMode]);

  useLayoutEffect(() => {
    if (!initialTab) {
      return;
    }

    setSelectedTab(initialTab);
    setRenderedTab(initialTab);
    if (initialTab === BridgeTabKey.Limit) {
      setLimitOrdersTab?.(OrdersTabKey.OpenOrders);
    }
    if (initialTab === BridgeTabKey.Recurring) {
      setRecurringOrdersTab?.(OrdersTabKey.OpenOrders);
    }
    navigation.setParams({ initialTab: undefined });
  }, [
    initialTab,
    navigation,
    setLimitOrdersTab,
    setRecurringOrdersTab,
    setRenderedTab,
    setSelectedTab,
  ]);

  // Deep-link presets for the Limit tab override the session values exactly
  // once per deep link. Presets the deep link omits keep whatever the user
  // already picked this app session. Clearing the route params afterwards
  // stops a later re-mount (e.g. tab switch) from re-applying the presets.
  useLayoutEffect(() => {
    if (
      initialLimitOrderExpirationMinutes === undefined &&
      initialLimitOrderPriceTolerance === undefined
    ) {
      return;
    }

    if (initialLimitOrderExpirationMinutes !== undefined) {
      dispatch(
        setLimitOrderExpirationMinutes(initialLimitOrderExpirationMinutes),
      );
    }
    if (initialLimitOrderPriceTolerance !== undefined) {
      dispatch(setLimitOrderCostTolerance(initialLimitOrderPriceTolerance));
    }
    navigation.setParams({
      initialLimitOrderExpirationMinutes: undefined,
      initialLimitOrderPriceTolerance: undefined,
    });
  }, [
    initialLimitOrderExpirationMinutes,
    initialLimitOrderPriceTolerance,
    dispatch,
    navigation,
  ]);

  useLayoutEffect(() => {
    if (!initialRecurringSchedule) {
      return;
    }

    dispatch(setRecurringEveryUnit(initialRecurringSchedule.everyUnit));
    dispatch(setRecurringEveryValue(initialRecurringSchedule.everyValue));
    dispatch(setRecurringRepeatCount(initialRecurringSchedule.repeatCount));
    navigation.setParams({ initialRecurringSchedule: undefined });
  }, [dispatch, initialRecurringSchedule, navigation]);

  const quoteParams = useMemo(
    (): QuoteParams => ({
      srcToken: sourceToken,
      destToken,
      srcAmount: sourceAmount,
      slippage,
      walletAddress,
      destWalletAddress: destAddress,
    }),
    [
      sourceToken,
      destToken,
      sourceAmount,
      slippage,
      walletAddress,
      destAddress,
    ],
  );

  // Update BridgeSessionProvider's quote params
  useEffect(() => {
    setQuoteParams(quoteParams);
  }, [quoteParams, setQuoteParams]);

  useTrackSwapPageViewed(location);

  let headerTitle: string;
  if (bridgeViewMode === BridgeViewMode.Bridge) {
    headerTitle = strings('bridge.title');
  } else {
    headerTitle = strings('swaps.title');
  }

  const handleBack = useCallback(() => navigation.goBack(), [navigation]);

  const handleSlippageSettingsPress = useCallback(() => {
    navigation.navigate(Routes.BRIDGE.MODALS.ROOT, {
      screen: Routes.BRIDGE.MODALS.SWAP_DEFAULT_SLIPPAGE_MODAL,
      params: {
        sourceChainId: sourceToken?.chainId,
        destChainId: destToken?.chainId,
      },
    });
  }, [destToken?.chainId, navigation, sourceToken?.chainId]);

  // Slippage only applies to market orders. This follows the rendered tab so
  // the header and the content below it always describe the same tab.
  const endButtonIconProps = useMemo(
    () =>
      renderedTab === BridgeTabKey.Market
        ? [
            {
              iconName: IconName.Setting,
              onPress: handleSlippageSettingsPress,
              testID: BridgeViewSelectorsIDs.SLIPPAGE_SETTINGS_BUTTON,
              accessibilityLabel: strings('bridge.slippage'),
            },
          ]
        : undefined,
    [renderedTab, handleSlippageSettingsPress],
  );

  useEffect(() => {
    if (
      isLimitOrderTabEnabled &&
      renderedTab === BridgeTabKey.Limit &&
      !hasSeenLimitTab
    ) {
      dispatch(setBridgeLimitTabSeen());
    }
  }, [dispatch, hasSeenLimitTab, isLimitOrderTabEnabled, renderedTab]);

  useEffect(() => {
    if (
      isRecurringBuyTabEnabled &&
      renderedTab === BridgeTabKey.Recurring &&
      !hasSeenRecurringTab
    ) {
      dispatch(setBridgeRecurringTabSeen());
    }
  }, [dispatch, hasSeenRecurringTab, isRecurringBuyTabEnabled, renderedTab]);

  // Limit and Recurring are still work-in-progress, so each is only added to
  // the tab list once its own feature flag is enabled. When both are
  // disabled, only Market remains and the tabs bar is hidden entirely below.
  const tabs = useMemo<TabItem[]>(() => {
    const visibleTabs: TabItem[] = [
      {
        key: BridgeTabKey.Market,
        label: strings('bridge.tabs.market'),
        content: null,
        testID: BridgeViewSelectorsIDs.MARKET_TAB,
      },
    ];

    if (isLimitOrderTabEnabled) {
      visibleTabs.push({
        key: BridgeTabKey.Limit,
        label: strings('bridge.tabs.limit'),
        content: null,
        testID: BridgeViewSelectorsIDs.LIMIT_TAB,
        // Same discovery dot as the Social nav item. Absolute so it sits just
        // past the label's top-right corner and does not widen the underline.
        endAccessory: showLimitTabNewDot ? (
          <BadgeStatus
            status={BadgeStatusStatus.Active}
            className="absolute -right-3 top-0.5"
            testID={BridgeViewSelectorsIDs.LIMIT_TAB_NEW_DOT}
            accessibilityLabel={strings('bridge.tabs.new_badge')}
          />
        ) : undefined,
      });
    }

    if (isRecurringBuyTabEnabled) {
      visibleTabs.push({
        key: BridgeTabKey.Recurring,
        label: strings('bridge.tabs.recurring'),
        content: null,
        testID: BridgeViewSelectorsIDs.RECURRING_TAB,
        endAccessory: showRecurringTabNewDot ? (
          <BadgeStatus
            status={BadgeStatusStatus.Active}
            className="absolute -right-3 top-0.5"
            testID={BridgeViewSelectorsIDs.RECURRING_TAB_NEW_DOT}
            accessibilityLabel={strings('bridge.tabs.new_badge')}
          />
        ) : undefined,
      });
    }

    return visibleTabs;
  }, [
    isLimitOrderTabEnabled,
    isRecurringBuyTabEnabled,
    showLimitTabNewDot,
    showRecurringTabNewDot,
  ]);

  const showTabsBar = tabs.length > 1;

  const tabKeys = useMemo(
    () => tabs.map((tab) => tab.key as BridgeTabKey),
    [tabs],
  );

  const {
    pagerRef,
    pagerKey,
    activeIndex,
    renderedIndex,
    mountedTabs,
    handleTabPress,
    handlePageSelected,
    handlePageScrollStateChanged,
  } = useTabPager({
    tabKeys,
    selectedTab,
    renderedTab,
    setSelectedTab,
    setRenderedTab,
    pendingTab: initialTab,
    mountTransitionPages: !isLowHardware,
  });

  const {
    gesture: firstPageSwipeGesture,
    isPagerScrollEnabled,
    isBackGestureEdgeVisible,
  } = useFirstPageSwipeGesture({
    isOnFirstPage: renderedIndex === 0,
    hasMultiplePages: showTabsBar,
    onSwipeBack: handleBack,
    testID: BridgeViewSelectorsIDs.FIRST_PAGE_SWIPE_GESTURE,
  });

  // A tab can disappear if its feature flag flips off while it's active
  // (e.g. remote flag update). Fall back to Market rather than rendering
  // nothing.
  useEffect(() => {
    if (!tabs.some((tab) => tab.key === renderedTab)) {
      setSelectedTab(BridgeTabKey.Market);
      setRenderedTab(BridgeTabKey.Market);
    }
  }, [tabs, renderedTab, setRenderedTab, setSelectedTab]);

  // Stop in-flight quote polling and discard quote-only local state on tab
  // changes without clearing the shared token pair or source amount.
  useEffect(
    () => () => {
      if (Engine.context.BridgeController?.resetState) {
        Engine.context.BridgeController.resetState();
      }
      dispatch(setDestAmount(undefined));
      dispatch(setSelectedQuoteRequestId(undefined));
    },
    [renderedTab, dispatch],
  );

  // Reset the full bridge state (selected tokens, amounts, and controller
  // quote state) when the whole Bridge screen unmounts, i.e. the user
  // leaves Bridge entirely, not just switching tabs within it. This lives
  // here rather than in an individual tab's view so it fires exactly once
  // regardless of which tab is active when the user navigates away.
  useEffect(
    () => () => {
      dispatch(resetBridgeState());
      if (Engine.context.BridgeController?.resetState) {
        Engine.context.BridgeController.resetState();
      }
      swapQuoteFetchTrace.resetFirstFetch();
    },
    [dispatch],
  );

  return (
    <Box className="flex-1 bg-default">
      <HeaderStandardGlass
        isGlass={isGlassHeader}
        isFloating={false}
        title={headerTitle}
        onBack={handleBack}
        backButtonProps={{
          testID: BridgeViewSelectorsIDs.BACK_BUTTON,
          accessibilityLabel: strings('navigation.back'),
        }}
        endButtonIconProps={endButtonIconProps}
        includesTopInset
      />
      {showTabsBar ? (
        <TabsBar
          tabs={tabs}
          activeIndex={activeIndex}
          onTabPress={handleTabPress}
          testID={BridgeViewSelectorsIDs.TABS_BAR}
        />
      ) : null}
      <GestureDetector gesture={firstPageSwipeGesture}>
        <View style={tw.style('flex-1')} collapsable={false}>
          <PagerView
            key={pagerKey}
            ref={pagerRef}
            style={tw.style('flex-1 bg-default')}
            initialPage={activeIndex}
            scrollEnabled={isPagerScrollEnabled}
            onPageSelected={handlePageSelected}
            onPageScrollStateChanged={handlePageScrollStateChanged}
            testID={BridgeViewSelectorsIDs.TABS_CONTENT}
          >
            {tabKeys.map((tabKey) => (
              <BridgeTabPage
                key={tabKey}
                tab={tabKey}
                isMounted={mountedTabs.has(tabKey)}
                location={location}
              />
            ))}
          </PagerView>
          {isBackGestureEdgeVisible ? (
            <View
              style={tw.style('absolute left-0 top-0 bottom-0 w-6')}
              testID={BridgeViewSelectorsIDs.BACK_GESTURE_EDGE}
            />
          ) : null}
        </View>
      </GestureDetector>
    </Box>
  );
};

export default BridgeView;
