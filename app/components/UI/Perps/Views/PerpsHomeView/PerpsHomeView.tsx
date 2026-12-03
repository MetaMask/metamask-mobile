import React, {
  useCallback,
  useState,
  useRef,
  useEffect,
  useMemo,
} from 'react';
import {
  View,
  Modal,
  NativeScrollEvent,
  Pressable,
  type LayoutChangeEvent,
} from 'react-native';
import { useSelector } from 'react-redux';
import {
  useNavigation,
  useRoute,
  useFocusEffect,
  type RouteProp,
} from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';

import {
  BottomSheetRef,
  Button,
  ButtonIconSize,
  ButtonVariant,
  ButtonSize,
  TextColor,
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  FontFamily,
  Icon,
  IconColor,
  IconName,
  IconSize,
  useHeaderStandardAnimated,
  SensitiveText,
  SensitiveTextLength,
  Tag,
  TagSeverity,
  Text,
  TextVariant,
  TitleHub,
} from '@metamask/design-system-react-native';
import { useStyles } from '../../../../../component-library/hooks';
import { strings } from '../../../../../../locales/i18n';
import {
  formatPnl,
  formatPercentage,
  formatPerpsBalance,
  formatCrossMarginRatio,
} from '../../utils/formatUtils';
import Routes from '../../../../../constants/navigation/Routes';
import {
  useBottomSafeAreaInset,
  usePerpsHomeData,
  usePerpsNavigation,
  usePerpsMeasurement,
  usePerpsHomeSectionTracking,
  usePerpsMode,
} from '../../hooks';
import { usePerpsSectionNearViewport } from '../../hooks/usePerpsSectionNearViewport';
import { usePerpsHomeActions } from '../../hooks/usePerpsHomeActions';
import { usePerpsNetworkManagement } from '../../hooks/usePerpsNetworkManagement';
import PerpsBottomSheetTooltip from '../../components/PerpsBottomSheetTooltip';
import { BigNumber } from 'bignumber.js';
import { usePerpsLivePositions, usePerpsLiveAccount } from '../../hooks/stream';
import {
  HOME_SCREEN_CONFIG,
  LEARN_MORE_CONFIG,
  SUPPORT_CONFIG,
  FEEDBACK_CONFIG,
  PERPS_LIVE_TRADES_CONFIG,
} from '../../constants/perpsConfig';
import {
  selectPerpsFeedbackEnabledFlag,
  selectPerpsServiceInterruptionBannerEnabledFlag,
  selectPerpsProductsEnabledFlag,
  selectPerpsTopMoversEnabledFlag,
  selectPerpsRecentlyAddedEnabledFlag,
  selectPerpsWatchlistEnabledFlag,
  selectPerpsProModeEnabledFlag,
} from '../../selectors/featureFlags';
import {
  selectPerpsNetwork,
  selectPerpsWatchlistMarkets,
} from '../../selectors/perpsController';
import PerpsModeToggle, { PerpsMode } from '../../components/PerpsModeToggle';
import { usePerpsHeaderEntryNavigation } from '../../hooks/usePerpsHeaderEntryNavigation';
import { openPerpsModeSelectionIfNeeded } from '../../utils/openPerpsModeSelection';
import {
  resetToPerpsHomeTarget,
  withHomeDroppedFromHistory,
} from '../../utils/perpsModeSwitch';
import { usePerpsCategories } from '../../hooks/usePerpsCategories';
import { useHasNewMarkets } from '../../hooks/useHasNewMarkets';
import { selectPrivacyMode } from '../../../../../selectors/preferencesController';
import PerpsMarketBalanceActions from '../../components/PerpsMarketBalanceActions';
import PerpsBalanceBottomSheet from '../../components/PerpsBalanceBottomSheet';
import PerpsCrossMarginRatioBanner from '../../components/PerpsCrossMarginRatioBanner';
import { usePerpsCrossMarginSummary } from '../../hooks/usePerpsCrossMarginSummary';
import { getCrossMarginRatioAlert } from '../../utils/crossMarginSummary';
import PerpsCard from '../../components/PerpsCard';
import PerpsWatchlistMarkets from '../../components/PerpsWatchlistMarkets/PerpsWatchlistMarkets';
import PerpsMarketTypeSection from '../../components/PerpsMarketTypeSection';
import PerpsRecentActivityList from '../../components/PerpsRecentActivityList/PerpsRecentActivityList';
import PerpsHomeSection from '../../components/PerpsHomeSection';
import PerpsHomeSectionList from '../../components/PerpsHomeSectionList';
import PerpsRowSkeleton from '../../components/PerpsRowSkeleton';
import { usePerpsProvider } from '../../hooks/usePerpsProvider';
import { getHardwareTier } from '../../../../../util/deviceCapability';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';
import { PerpsProviderSelectorBadge } from '../../components/PerpsProviderSelector';
import PerpsAvailableBalanceLabel from '../../components/PerpsAvailableBalanceLabel';
import WhatsHappeningSection from '../../../../UI/WhatsHappening';
import { WhatsHappeningSource } from '../../../../UI/WhatsHappening/constants';
import {
  useWhatsHappening,
  isWhatsHappeningSectionVisible,
} from '../../../../UI/WhatsHappening/hooks';
import { selectWhatsHappeningEnabled } from '../../../../../selectors/featureFlagController/whatsHappening';
import type { PerpsNavigationParamList } from '../../types/navigation';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { useAnalytics } from '../../../../hooks/useAnalytics/useAnalytics';
import { useSupportConsent } from '../../../../hooks/useSupportConsent';
import Reanimated, { useAnimatedScrollHandler } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import styleSheet from './PerpsHomeView.styles';
import { TraceName } from '../../../../../util/trace';
import { buildPerpsCufStartTags } from '../../utils/perpsCufTrace';
import { PERPS_CUF_TAG, PERPS_CUF_VARIANT } from '../../constants/perpsCufTags';
import type { NavigationAnalyticsRouteParams } from '../../../../../util/analytics/navigationAnalyticsAttribution';
import {
  FIXED_BOTTOM_CONTAINER_BASE_HEIGHT,
  FIXED_BOTTOM_CONTAINER_PADDING,
} from '../../constants/perpsUIConfig';
import {
  PERPS_EVENT_PROPERTY,
  PERPS_EVENT_VALUE,
  type PerpsMarketData,
} from '@metamask/perps-controller';
import { usePerpsEventTracking } from '../../hooks/usePerpsEventTracking';
import { usePerpsOutreachCampaign } from '../../hooks/usePerpsOutreachCampaign';
import {
  PerpsHomeViewSelectorsIDs,
  PerpsMarketBalanceActionsSelectorsIDs,
} from '../../Perps.testIds';
import PerpsCloseAllPositionsView from '../PerpsCloseAllPositionsView/PerpsCloseAllPositionsView';
import PerpsCancelAllOrdersView from '../PerpsCancelAllOrdersView/PerpsCancelAllOrdersView';
import PerpsMoreSection, {
  type PerpsMoreItem,
} from '../../components/PerpsMoreSection';
import PerpsServiceInterruptionBanner from '../../components/PerpsServiceInterruptionBanner';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ButtonIconGlass from '../../../../../component-library/components-temp/ButtonIconGlass';
import { useHeaderGlassInset } from '../../../../../component-library/components-temp/HeaderGlass';
import HeaderStandardAnimatedGlass from '../../../../../component-library/components-temp/HeaderStandardAnimatedGlass';
import { useIsGlassSurfaceEnabled } from '../../../../hooks/useIsGlassSurfaceEnabled';
import { selectPerpsBrandRefreshEnabled } from '../../../../../selectors/featureFlagController/perpsBrandRefresh';
import PerpsCompetitionBanner from '../../components/PerpsCompetitionBanner';
import PerpsOutreachBanner from '../../components/PerpsOutreachBanner';
import PerpsProducts from '../../components/PerpsProducts';
import PerpsExploreSection from '../../components/PerpsExploreSection';
import { buildExploreTabs } from '../../components/PerpsExploreSection/buildExploreTabs';
import { usePerpsHomeExploreAbTest } from '../../hooks/usePerpsHomeExploreAbTest';
import { usePerpsLiveTradesAbTest } from '../../hooks/usePerpsLiveTradesAbTest';
import PerpsTopMoversSection from '../../components/PerpsTopMoversSection';
import PerpsSocialFeedSection from '../../components/PerpsSocialFeedSection';
import { usePerpsSocialEnabled } from '../../hooks/usePerpsSocialEnabled';
import PerpsRecentlyAddedSection, {
  RECENTLY_ADDED_SOURCE_SECTION,
} from '../../components/PerpsRecentlyAddedSection';
import ModalSafeAreaProvider from '../../../../../component-library/components-temp/ModalSafeAreaProvider';
import {
  isPerpsTopMoversSectionVisible,
  usePerpsTopMovers,
} from '../../hooks/usePerpsTopMovers';

const PerpsHomeView = () => {
  const { styles } = useStyles(styleSheet, {});
  const bottomSafeAreaInset = useBottomSafeAreaInset();
  const navigation = useNavigation<AppNavigationProp>();
  const route =
    useRoute<RouteProp<PerpsNavigationParamList, 'PerpsMarketListView'>>();
  const transactionActiveAbTests = route.params?.transactionActiveAbTests;
  const analyticsContext = (
    route.params as NavigationAnalyticsRouteParams | undefined
  )?.analyticsContext;
  const { trackEvent, createEventBuilder } = useAnalytics();
  const { openSupportWithConsent } = useSupportConsent();

  // Feature flags
  const isFeedbackEnabled = useSelector(selectPerpsFeedbackEnabledFlag);
  const isServiceInterruptionBannerEnabled = useSelector(
    selectPerpsServiceInterruptionBannerEnabledFlag,
  );
  const privacyMode = useSelector(selectPrivacyMode);
  const isWhatsHappeningEnabled = useSelector(selectWhatsHappeningEnabled);
  const isProductsEnabled = useSelector(selectPerpsProductsEnabledFlag);
  const isTopMoversEnabled = useSelector(selectPerpsTopMoversEnabledFlag);
  const isRecentlyAddedEnabled = useSelector(
    selectPerpsRecentlyAddedEnabledFlag,
  );
  const isWatchlistEnabled = useSelector(selectPerpsWatchlistEnabledFlag);
  const { showExploreTable } = usePerpsHomeExploreAbTest();
  const isPerpsProModeEnabled = useSelector(selectPerpsProModeEnabledFlag);
  const [trackProSwitchExposure, setTrackProSwitchExposure] = useState(false);
  const [commitProSwitch, setCommitProSwitch] = useState(false);
  const { getProSwitchTarget } = usePerpsHeaderEntryNavigation({
    // Arm exposure only after a committed switch into Pro. Viewing Lite, or
    // opening the chooser and then staying in Lite, must not enroll the user.
    trackExposure: trackProSwitchExposure,
  });
  const isBrandRefresh = useSelector(selectPerpsBrandRefreshEnabled) === true;
  const isGlass = useIsGlassSurfaceEnabled(selectPerpsBrandRefreshEnabled);
  const { mode: perpsMode, setMode: setPerpsMode } = usePerpsMode();
  const handleModeChange = useCallback(
    async (nextMode: PerpsMode): Promise<boolean> => {
      const openedChooser = await openPerpsModeSelectionIfNeeded(navigation, {
        entry: 'home',
        source: PERPS_EVENT_VALUE.SOURCE.PERPS_HOME,
      });
      if (openedChooser) {
        return false;
      }

      // Chooser already completed — flip immediately without the sheet.
      setPerpsMode(nextMode);
      // Discard Perps Home while Pro is active (TAT-3612). Navigation runs
      // in an effect so Experiment Viewed is emitted before the reset.
      if (nextMode === PerpsMode.Pro) {
        setTrackProSwitchExposure(true);
        setCommitProSwitch(true);
      }
      return true;
    },
    [navigation, setPerpsMode],
  );

  const hasCommittedProSwitchRef = useRef(false);
  useEffect(() => {
    if (!commitProSwitch || hasCommittedProSwitchRef.current) {
      return;
    }
    hasCommittedProSwitchRef.current = true;

    resetToPerpsHomeTarget(
      navigation,
      getProSwitchTarget(
        withHomeDroppedFromHistory({
          source: PERPS_EVENT_VALUE.SOURCE.PERPS_HOME,
        }),
      ),
    );
  }, [commitProSwitch, getProSwitchTarget, navigation]);
  // Mirrors PerpsProducts' own visibility check (enabled + has categories,
  // or a "New" pill on its own when there are no categories but at least
  // one recently listed market — see useHasNewMarkets).
  const productCategories = usePerpsCategories();
  const hasNewProducts = useHasNewMarkets();
  const isProductsVisible =
    isProductsEnabled && (productCategories.length > 0 || hasNewProducts);
  const exploreTabs = useMemo(
    () =>
      buildExploreTabs({
        categories: productCategories,
        isProductsEnabled,
        isWatchlistEnabled,
        hasNewMarkets: hasNewProducts,
      }),
    [hasNewProducts, isProductsEnabled, isWatchlistEnabled, productCategories],
  );
  const topMoversFeed = usePerpsTopMovers({
    direction: 'desc',
    enabled: isTopMoversEnabled,
  });
  const isTopMoversVisible =
    isTopMoversEnabled &&
    isPerpsTopMoversSectionVisible({
      isLoading: topMoversFeed.isLoading,
      data: topMoversFeed.data,
    });
  const isSocialFeedVisible = usePerpsSocialEnabled();
  const whatsHappeningFeed = useWhatsHappening({
    telemetryContext: {
      source: WhatsHappeningSource.Perps,
      stage: 'carousel',
    },
  });
  const isWhatsHappeningVisible =
    isWhatsHappeningEnabled &&
    isWhatsHappeningSectionVisible({
      isLoading: whatsHappeningFeed.isLoading,
      items: whatsHappeningFeed.items,
      error: whatsHappeningFeed.error,
    });

  // Use centralized navigation hook
  const perpsNavigation = usePerpsNavigation();
  const { ensureArbitrumNetworkExists } = usePerpsNetworkManagement();

  // Ensure Arbitrum network exists when user lands on the main perps screen (not on button click)
  useFocusEffect(
    useCallback(() => {
      ensureArbitrumNetworkExists().catch(() => {
        // Error already logged in usePerpsNetworkManagement
      });
    }, [ensureArbitrumNetworkExists]),
  );

  // Bottom sheet state and refs
  const [showCloseAllSheet, setShowCloseAllSheet] = useState(false);
  const [showCancelAllSheet, setShowCancelAllSheet] = useState(false);
  const closeAllSheetRef = useRef<BottomSheetRef>(null);
  const cancelAllSheetRef = useRef<BottomSheetRef>(null);

  // Use hook for eligibility checks and action handlers
  // Pass button location for tracking deposit entry point
  const {
    handleAddFunds,
    handleWithdraw,
    isEligible,
    isEligibilityModalVisible,
    closeEligibilityModal,
  } = usePerpsHomeActions({
    buttonLocation: PERPS_EVENT_VALUE.BUTTON_LOCATION.PERPS_HOME,
  });

  // Separate geo-block modal state for close all / cancel all actions
  const [isCloseAllGeoBlockVisible, setIsCloseAllGeoBlockVisible] =
    useState(false);
  const { track } = usePerpsEventTracking();

  // Section scroll tracking for analytics
  const { handleSectionLayout, handleScroll, resetTracking } =
    usePerpsHomeSectionTracking();

  const { showLiveTrades } = usePerpsLiveTradesAbTest();
  const {
    isNearViewport: isSocialFeedNearViewport,
    handleLayout: handleSocialFeedNearViewportLayout,
    handleScroll: handleSocialFeedNearViewportScroll,
  } = usePerpsSectionNearViewport({
    enabled: showLiveTrades,
    marginPx: PERPS_LIVE_TRADES_CONFIG.NearViewportMarginPx,
  });
  const trackSocialFeedLayout = useMemo(
    () => handleSectionLayout('social_feed'),
    [handleSectionLayout],
  );
  const handleSocialFeedLayout = useCallback(
    (event: LayoutChangeEvent) => {
      trackSocialFeedLayout(event);
      handleSocialFeedNearViewportLayout(event);
    },
    [handleSocialFeedNearViewportLayout, trackSocialFeedLayout],
  );

  // Bridge analytics handler into the Reanimated worklet via onScrollEvent
  const handleScrollEvent = useCallback(
    (scrollY: number, viewportHeight: number) => {
      handleScroll({
        nativeEvent: {
          contentOffset: { x: 0, y: scrollY },
          layoutMeasurement: { width: 0, height: viewportHeight },
        } as NativeScrollEvent,
      });
      handleSocialFeedNearViewportScroll(scrollY, viewportHeight);
    },
    [handleScroll, handleSocialFeedNearViewportScroll],
  );
  // `useAnimatedScrollHandler` may retain the first worklet closure. Keep the
  // RN callback stable while forwarding each event to the latest tracker.
  const handleScrollEventRef = useRef(handleScrollEvent);
  handleScrollEventRef.current = handleScrollEvent;
  const scheduleScrollEventOnRN = useCallback(
    (scrollY: number, viewportHeight: number) => {
      handleScrollEventRef.current(scrollY, viewportHeight);
    },
    [],
  );

  const {
    scrollY: headerScrollY,
    setTitleSectionHeight,
    titleSectionHeightSv,
  } = useHeaderStandardAnimated();

  // The banner sits above the header, so whichever of the two is at the top of
  // the screen owns the status-bar inset.
  const { campaign: outreachCampaign } = usePerpsOutreachCampaign();
  const headerIncludesTopInset =
    !outreachCampaign && !isServiceInterruptionBannerEnabled;
  const safeAreaInsets = useSafeAreaInsets();
  const { inset: floatingHeaderInset, onLayout: handleFloatingHeaderLayout } =
    useHeaderGlassInset(
      isBrandRefresh,
      headerIncludesTopInset ? safeAreaInsets.top : 0,
    );

  const perpsScreenTitle = strings('perps.title');

  const perpsScrollHandler = useAnimatedScrollHandler({
    onScroll: (event) => {
      'worklet';
      // eslint-disable-next-line react-compiler/react-compiler -- Reanimated shared values are intentionally mutated from worklets.
      headerScrollY.value = event.contentOffset.y;
      scheduleOnRN(
        scheduleScrollEventOnRN,
        event.contentOffset.y,
        event.layoutMeasurement.height,
      );
    },
  });

  // Get balance state directly from Redux
  const { account: perpsAccount } = usePerpsLiveAccount({ throttleMs: 1000 });
  const totalBalance = perpsAccount?.totalBalance || '0';
  const spendableBalance = perpsAccount?.spendableBalance || '0';
  const totalBn = BigNumber(totalBalance);
  const isBalanceEmpty = !totalBn.isFinite() || totalBn.isZero();
  const isAggregatedBalance = Boolean(
    perpsAccount?.providerStates &&
      Object.keys(perpsAccount.providerStates).length > 1,
  );

  const {
    isCrossMarginEnabled,
    accountRatio: crossMarginRatio,
    tone: crossMarginTone,
  } = usePerpsCrossMarginSummary();
  const [isBalanceSheetVisible, setIsBalanceSheetVisible] = useState(false);
  const openBalanceSheet = useCallback(
    () => setIsBalanceSheetVisible(true),
    [],
  );
  const closeBalanceSheet = useCallback(
    () => setIsBalanceSheetVisible(false),
    [],
  );
  const { isMultiProviderEnabled } = usePerpsProvider();
  // Required by the repo device-capability rule (AGENTS.md, "Device
  // capability"): a screen that renders a list skeleton reads both tiers and
  // applies the UX matrix in app/util/deviceCapability/README.md. Hardware
  // picks the position skeleton length. Network NONE shows the
  // positions already on the stream instead of a spinner. Null stays on the
  // full skeleton, so an unknown device or transport is not treated as low-end
  // or offline.
  const hardwareTier = getHardwareTier();
  const networkTier = useNetworkTier();
  const positionSkeletonCount = hardwareTier === 'LOW' ? 1 : 2;
  const showPositionLoadingSkeleton = networkTier !== 'NONE';
  const crossMarginBannerSeverity = getCrossMarginRatioAlert(crossMarginTone);

  let availableBalance: React.ReactNode;
  if (!isBalanceEmpty) {
    const availableBalanceLabel = (
      <PerpsAvailableBalanceLabel
        spendableBalance={spendableBalance}
        isHidden={privacyMode}
        variant={TextVariant.BodySm}
      />
    );
    availableBalance =
      isCrossMarginEnabled ||
      (isMultiProviderEnabled && isAggregatedBalance) ? (
        <Pressable
          onPress={openBalanceSheet}
          accessibilityRole="button"
          testID={PerpsHomeViewSelectorsIDs.AVAILABLE_BALANCE_BUTTON}
        >
          <Box
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Center}
            gap={1}
            accessible={false}
          >
            {availableBalanceLabel}
            <Icon
              name={IconName.ArrowRight}
              size={IconSize.Sm}
              color={IconColor.IconAlternative}
              testID={PerpsHomeViewSelectorsIDs.AVAILABLE_BALANCE_CHEVRON}
            />
          </Box>
        </Pressable>
      ) : (
        availableBalanceLabel
      );
  }

  const network = useSelector(selectPerpsNetwork);
  const isTestnet = network === 'testnet';

  // Calculate P&L for positions subtitle
  const unrealizedPnl = perpsAccount?.unrealizedPnl || '0';
  const roe = parseFloat(perpsAccount?.returnOnEquity || '0');

  // Fetch all home screen data
  const {
    positions,
    orders,
    ordersError,
    retryOrders,
    activityError,
    retryActivity,
    watchlistMarkets,
    suggestedWatchlistMarkets,
    perpsMarkets, // Crypto markets (renamed from trendingMarkets)
    commoditiesMarkets, // Commodity markets
    stocksMarkets, // Equity markets only
    forexMarkets,
    recentlyAddedMarkets,
    recentActivity,
    sortBy,
    isLoading,
  } = usePerpsHomeData({});
  const isExploreVisible =
    showExploreTable && (isLoading.markets || exploreTabs.length > 0);

  // Independently gates the section from the Terminal backend flag that
  // supplies `listedAt` data, so it can be hidden even when that data flows.
  const isRecentlyAddedVisible =
    isRecentlyAddedEnabled && recentlyAddedMarkets.length > 0;

  // Mirrors PerpsWatchlistMarkets V1/V2 gating: suggestions only count toward
  // section visibility when the redesigned watchlist flag is on.
  const isWatchlistVisible =
    isLoading.markets ||
    watchlistMarkets.length > 0 ||
    (isWatchlistEnabled && (suggestedWatchlistMarkets?.length ?? 0) > 0);

  // Calculate positions subtitle with P&L
  const hasPositions = positions.length > 0;
  const { positionsSubtitle, positionsSubtitleColor, positionsSubtitleSuffix } =
    useMemo(() => {
      const pnlNum = parseFloat(unrealizedPnl);

      // Open (filled) positions only — hide when flat so spacing matches homepage sections
      if (!hasPositions) {
        return {
          positionsSubtitle: undefined,
          positionsSubtitleColor: undefined,
          positionsSubtitleSuffix: undefined,
        };
      }

      const color =
        pnlNum > 0
          ? TextColor.SuccessDefault
          : pnlNum < 0
            ? TextColor.ErrorDefault
            : TextColor.TextDefault;

      const subtitle = `${formatPnl(pnlNum)} (${formatPercentage(roe, 1)})`;
      const suffix = strings('perps.unrealized_pnl');

      return {
        positionsSubtitle: subtitle,
        positionsSubtitleColor: color,
        positionsSubtitleSuffix: suffix,
      };
    }, [hasPositions, unrealizedPnl, roe]);

  // Determine if any data is loading for initial load tracking
  // Orders and activity load via WebSocket instantly, only track positions and markets
  const isAnyLoading = isLoading.positions || isLoading.markets;

  // Performance tracking: Measure screen load time until data is displayed
  usePerpsMeasurement({
    traceName: TraceName.PerpsMarketListView, // Keep same trace name for consistency
    conditions: [!isAnyLoading],
  });

  const entryCufVariant = hasPositions
    ? PERPS_CUF_VARIANT.POSITION
    : PERPS_CUF_VARIANT.EMPTY;
  const entryCufEndData = {
    [PERPS_CUF_TAG.VARIANT]:
      orders.length > 0 ? PERPS_CUF_VARIANT.ORDER : entryCufVariant,
  };

  // Entry CUF: enter Perps -> live market list. Starts at mount; launch-context
  // tag splits cold from warm p75. Captured at mount so the tag is the launch
  // context, not the post-settle value.
  const entryCufTags = useMemo(() => buildPerpsCufStartTags(), []);
  usePerpsMeasurement({
    traceName: TraceName.PerpsEntryToLiveMarketList,
    // endConditions (not the simple `conditions` API): this span must measure
    // mount -> live data. The simple API auto-resets whenever its first
    // condition is false, which for a readiness flag means the span restarts on
    // every render during loading and under-reports the true latency. Using
    // endConditions starts at mount and never resets.
    // The variant endData reads orders.length, so — unlike the screen-load
    // metric above, which deliberately ignores orders for speed — this span
    // must wait for the orders stream too, or a user with open orders is
    // misrecorded as empty/position.
    endConditions: [!isAnyLoading, !isLoading.orders],
    tags: entryCufTags,
    endData: entryCufEndData,
  });

  // Reset section tracking when screen comes into focus
  // This ensures sections can be tracked again when navigating back to the screen
  useFocusEffect(
    useCallback(() => {
      resetTracking();
    }, [resetTracking]),
  );

  // Track home screen viewed event
  const source =
    route.params?.source || PERPS_EVENT_VALUE.SOURCE.MAIN_ACTION_BUTTON;

  // Get perp balance status for tracking
  const livePositions = usePerpsLivePositions({ throttleMs: 5000 });
  const hasPerpBalance =
    livePositions.positions.length > 0 ||
    (!!perpsAccount?.totalBalance && parseFloat(perpsAccount.totalBalance) > 0);

  // Extract button_clicked and button_location from route params
  const buttonClicked = route.params?.button_clicked;
  const buttonLocation = route.params?.button_location;

  // Raw watchlist symbols for analytics (unfiltered/uncapped list)
  const rawWatchlistSymbols = useSelector(selectPerpsWatchlistMarkets);

  // Build the ordered list of visible section names for sections_displayed.
  // Each condition mirrors the matching section component's own render gating
  // (content OR loading skeleton), so the array reflects what the user actually
  // sees and stays consistent with per-section scroll impressions.
  const sectionsDisplayed = useMemo(() => {
    const sections: string[] = [PERPS_EVENT_VALUE.SECTION_NAME.BALANCE];
    // Positions render a skeleton while loading, then self-hide when empty.
    // Orders do the same, and stay visible when the stream failed.
    if (isLoading.positions || positions.length > 0)
      sections.push(PERPS_EVENT_VALUE.SECTION_NAME.POSITIONS);
    if (ordersError || isLoading.orders || orders.length > 0)
      sections.push(PERPS_EVENT_VALUE.SECTION_NAME.ORDERS);
    if (isExploreVisible) {
      sections.push(PERPS_EVENT_VALUE.SECTION_NAME.EXPLORE);
    } else if (!showExploreTable) {
      if (isWatchlistVisible) {
        sections.push(PERPS_EVENT_VALUE.SECTION_NAME.WATCHLIST);
      }
      // Products self-hides when disabled, or when there are neither
      // categories nor a "New" pill to show (see isProductsVisible above).
      if (isProductsVisible)
        sections.push(PERPS_EVENT_VALUE.SECTION_NAME.PRODUCTS);
    }
    if (showExploreTable && isWhatsHappeningVisible)
      sections.push(PERPS_EVENT_VALUE.SECTION_NAME.WHATS_HAPPENING);
    // Top Movers self-hides when its feed finishes empty; mirror that here so
    // PerpsHomeSectionList does not render an orphan divider.
    if (isTopMoversVisible)
      sections.push(PERPS_EVENT_VALUE.SECTION_NAME.TOP_MOVERS);
    if (isSocialFeedVisible) sections.push('social_feed');
    // Explore category lists render a skeleton while markets load, then self-hide
    // when their own market array is empty. Treatment replaces them with the
    // single Explore section recorded above.
    if (!showExploreTable && (isLoading.markets || perpsMarkets.length > 0))
      sections.push(PERPS_EVENT_VALUE.SECTION_NAME.EXPLORE_CRYPTO);
    if (!showExploreTable && isWhatsHappeningVisible)
      sections.push(PERPS_EVENT_VALUE.SECTION_NAME.WHATS_HAPPENING);
    if (
      !showExploreTable &&
      (isLoading.markets || commoditiesMarkets.length > 0)
    )
      sections.push(PERPS_EVENT_VALUE.SECTION_NAME.EXPLORE_COMMODITIES);
    if (!showExploreTable && (isLoading.markets || stocksMarkets.length > 0))
      sections.push(PERPS_EVENT_VALUE.SECTION_NAME.EXPLORE_STOCKS);
    if (!showExploreTable && (isLoading.markets || forexMarkets.length > 0))
      sections.push(PERPS_EVENT_VALUE.SECTION_NAME.EXPLORE_FOREX);
    // Recently Added self-hides when there are no markets listed in the last
    // 30 days, or when the feature flag is off.
    if (isRecentlyAddedVisible)
      sections.push(PERPS_EVENT_VALUE.SECTION_NAME.RECENTLY_ADDED);
    // Recent activity shows a skeleton while loading, then self-hides when empty.
    if (activityError || isLoading.activity || recentActivity.length > 0)
      sections.push(PERPS_EVENT_VALUE.SECTION_NAME.RECENT_ACTIVITY);
    return sections;
  }, [
    isLoading,
    positions,
    orders,
    isWhatsHappeningVisible,
    showExploreTable,
    isExploreVisible,
    isWatchlistVisible,
    isProductsVisible,
    isTopMoversVisible,
    isSocialFeedVisible,
    isRecentlyAddedVisible,
    perpsMarkets,
    commoditiesMarkets,
    stocksMarkets,
    forexMarkets,
    recentActivity,
    activityError,
    ordersError,
  ]);

  usePerpsEventTracking({
    eventName: MetaMetricsEvents.PERPS_SCREEN_VIEWED,
    conditions: [!isAnyLoading],
    navigationAnalyticsContext: route.params?.source
      ? undefined
      : analyticsContext,
    properties: {
      [PERPS_EVENT_PROPERTY.SCREEN_TYPE]:
        PERPS_EVENT_VALUE.SCREEN_TYPE.PERPS_HOME,
      [PERPS_EVENT_PROPERTY.SOURCE]: source,
      [PERPS_EVENT_PROPERTY.HAS_PERP_BALANCE]: hasPerpBalance,
      [PERPS_EVENT_PROPERTY.OPEN_POSITION]: livePositions.positions.length,
      [PERPS_EVENT_PROPERTY.OPEN_ORDER]: orders?.length || 0,
      [PERPS_EVENT_PROPERTY.OUTAGE_BANNER_SHOWN]:
        isServiceInterruptionBannerEnabled,
      [PERPS_EVENT_PROPERTY.SECTIONS_DISPLAYED]: sectionsDisplayed,
      [PERPS_EVENT_PROPERTY.WATCHLIST_COUNT]: rawWatchlistSymbols.length,
      [PERPS_EVENT_PROPERTY.WATCHLIST_MARKETS]: rawWatchlistSymbols,
      ...(buttonClicked && {
        [PERPS_EVENT_PROPERTY.BUTTON_CLICKED]: buttonClicked,
      }),
      ...(buttonLocation && {
        [PERPS_EVENT_PROPERTY.BUTTON_LOCATION]: buttonLocation,
      }),
    },
  });

  const handleSearchToggle = useCallback(() => {
    // Track button click
    trackEvent(
      createEventBuilder(MetaMetricsEvents.PERPS_UI_INTERACTION)
        .addProperties({
          [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
            PERPS_EVENT_VALUE.INTERACTION_TYPE.BUTTON_CLICKED,
          [PERPS_EVENT_PROPERTY.BUTTON_CLICKED]:
            PERPS_EVENT_VALUE.BUTTON_CLICKED.MAGNIFYING_GLASS,
          [PERPS_EVENT_PROPERTY.BUTTON_LOCATION]:
            PERPS_EVENT_VALUE.BUTTON_LOCATION.PERPS_HOME,
        })
        .build(),
    );
    perpsNavigation.navigateToMarketList({
      defaultMarketTypeFilter: 'all',
      source: PERPS_EVENT_VALUE.SOURCE.PERPS_HOME,
      fromHome: true,
      button_clicked: PERPS_EVENT_VALUE.BUTTON_CLICKED.MAGNIFYING_GLASS,
      button_location: PERPS_EVENT_VALUE.BUTTON_LOCATION.PERPS_HOME,
      ...(transactionActiveAbTests?.length ? { transactionActiveAbTests } : {}),
    });
  }, [
    perpsNavigation,
    trackEvent,
    createEventBuilder,
    transactionActiveAbTests,
  ]);

  const handleWhatsHappeningHeaderPress = useCallback(() => {
    track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
      [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
        PERPS_EVENT_VALUE.INTERACTION_TYPE.BUTTON_CLICKED,
      [PERPS_EVENT_PROPERTY.BUTTON_CLICKED]:
        PERPS_EVENT_VALUE.BUTTON_CLICKED.WHATS_HAPPENING,
      [PERPS_EVENT_PROPERTY.BUTTON_LOCATION]:
        PERPS_EVENT_VALUE.BUTTON_LOCATION.PERPS_HOME,
    });
  }, [track]);

  const handleRecentlyAddedMarketPress = useCallback(
    (market: PerpsMarketData) => {
      perpsNavigation.navigateToMarketDetails(
        market,
        PERPS_EVENT_VALUE.SOURCE.PERPS_HOME,
        transactionActiveAbTests,
        RECENTLY_ADDED_SOURCE_SECTION,
      );
    },
    [perpsNavigation, transactionActiveAbTests],
  );

  const handleRecentlyAddedHeaderPress = useCallback(() => {
    perpsNavigation.navigateToMarketList({
      defaultMarketTypeFilter: 'new',
      source: PERPS_EVENT_VALUE.SOURCE.PERPS_HOME,
      ...(transactionActiveAbTests?.length ? { transactionActiveAbTests } : {}),
    });
  }, [perpsNavigation, transactionActiveAbTests]);

  const navigtateToTutorial = useCallback(() => {
    // Track tutorial button click
    trackEvent(
      createEventBuilder(MetaMetricsEvents.PERPS_UI_INTERACTION)
        .addProperties({
          [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
            PERPS_EVENT_VALUE.INTERACTION_TYPE.BUTTON_CLICKED,
          [PERPS_EVENT_PROPERTY.BUTTON_CLICKED]:
            PERPS_EVENT_VALUE.BUTTON_CLICKED.TUTORIAL,
          [PERPS_EVENT_PROPERTY.BUTTON_LOCATION]:
            PERPS_EVENT_VALUE.BUTTON_LOCATION.PERPS_HOME,
        })
        .build(),
    );
    navigation.navigate(Routes.PERPS.TUTORIAL, {
      source: PERPS_EVENT_VALUE.SOURCE.PERPS_HOME,
    });
  }, [navigation, trackEvent, createEventBuilder]);

  const navigateToContactSupport = useCallback(() => {
    openSupportWithConsent(
      (url) =>
        navigation.navigate(Routes.WEBVIEW.MAIN, {
          screen: Routes.WEBVIEW.SIMPLE,
          params: {
            url,
            title: strings(SUPPORT_CONFIG.TitleKey),
          },
        }),
      SUPPORT_CONFIG.Url,
      () => {
        trackEvent(
          createEventBuilder(
            MetaMetricsEvents.NAVIGATION_TAPS_GET_HELP,
          ).build(),
        );
      },
    );
    // Track contact support interaction for Perps analytics
    trackEvent(
      createEventBuilder(MetaMetricsEvents.PERPS_UI_INTERACTION)
        .addProperties({
          [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
            PERPS_EVENT_VALUE.INTERACTION_TYPE.CONTACT_SUPPORT,
          [PERPS_EVENT_PROPERTY.LOCATION]:
            PERPS_EVENT_VALUE.BUTTON_LOCATION.PERPS_HOME,
        })
        .build(),
    );
  }, [createEventBuilder, navigation, trackEvent, openSupportWithConsent]);

  const handleGiveFeedback = useCallback(() => {
    // Track feedback button click
    trackEvent(
      createEventBuilder(MetaMetricsEvents.PERPS_UI_INTERACTION)
        .addProperties({
          [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
            PERPS_EVENT_VALUE.INTERACTION_TYPE.BUTTON_CLICKED,
          [PERPS_EVENT_PROPERTY.BUTTON_CLICKED]:
            PERPS_EVENT_VALUE.BUTTON_CLICKED.GIVE_FEEDBACK,
          [PERPS_EVENT_PROPERTY.BUTTON_LOCATION]:
            PERPS_EVENT_VALUE.BUTTON_LOCATION.PERPS_HOME,
        })
        .build(),
    );
    // Open survey in in-app browser (same pattern as Contact Support)
    navigation.navigate(Routes.WEBVIEW.MAIN, {
      screen: Routes.WEBVIEW.SIMPLE,
      params: {
        url: FEEDBACK_CONFIG.Url,
        title: strings(FEEDBACK_CONFIG.TitleKey),
      },
    });
  }, [trackEvent, createEventBuilder, navigation]);

  const moreItems: PerpsMoreItem[] = useMemo(() => {
    const items: PerpsMoreItem[] = [
      {
        label: strings(SUPPORT_CONFIG.TitleKey),
        startIconName: IconName.Sms,
        onPress: () => navigateToContactSupport(),
        testID: PerpsHomeViewSelectorsIDs.SUPPORT_BUTTON,
      },
    ];

    if (isFeedbackEnabled) {
      items.push({
        label: strings(FEEDBACK_CONFIG.TitleKey),
        startIconName: IconName.Mail,
        onPress: handleGiveFeedback,
        testID: PerpsHomeViewSelectorsIDs.FEEDBACK_BUTTON,
      });
    }

    items.push({
      label: strings(LEARN_MORE_CONFIG.TitleKey),
      startIconName: IconName.Book,
      onPress: () => navigtateToTutorial(),
      testID: PerpsHomeViewSelectorsIDs.LEARN_MORE_BUTTON,
    });

    return items;
  }, [
    navigateToContactSupport,
    navigtateToTutorial,
    isFeedbackEnabled,
    handleGiveFeedback,
  ]);

  // Bottom sheet handlers - open sheets directly with geo-restriction check
  const handleCloseAllPress = useCallback(() => {
    // Geo-restriction check for close all positions
    if (!isEligible) {
      track(MetaMetricsEvents.PERPS_SCREEN_VIEWED, {
        [PERPS_EVENT_PROPERTY.SCREEN_TYPE]:
          PERPS_EVENT_VALUE.SCREEN_TYPE.GEO_BLOCK_NOTIF,
        [PERPS_EVENT_PROPERTY.SOURCE]:
          PERPS_EVENT_VALUE.SOURCE.CLOSE_ALL_POSITIONS_BUTTON,
      });
      setIsCloseAllGeoBlockVisible(true);
      return;
    }
    setShowCloseAllSheet(true);
  }, [isEligible, track]);

  const handleCancelAllPress = useCallback(() => {
    setShowCancelAllSheet(true);
  }, []);

  const handleWatchlistSeeAllPress = useCallback(() => {
    perpsNavigation.navigateToMarketList({
      showWatchlistOnly: true,
      source: PERPS_EVENT_VALUE.SOURCE.PERPS_HOME,
    });
  }, [perpsNavigation]);

  const homeSections = useMemo(
    () => [
      {
        key: 'positions',
        visible:
          (showPositionLoadingSkeleton && isLoading.positions) ||
          positions.length > 0,
        onLayout: handleSectionLayout(PERPS_EVENT_VALUE.SECTION_NAME.POSITIONS),
        content: (
          <PerpsHomeSection
            title={strings('perps.home.positions')}
            subtitle={privacyMode ? undefined : positionsSubtitle}
            subtitleColor={positionsSubtitleColor}
            subtitleSuffix={privacyMode ? undefined : positionsSubtitleSuffix}
            subtitleTestID={PerpsHomeViewSelectorsIDs.POSITIONS_PNL_VALUE}
            isLoading={showPositionLoadingSkeleton && isLoading.positions}
            isEmpty={positions.length === 0}
            showWhenEmpty={false}
            onActionPress={handleCloseAllPress}
            renderSkeleton={() => (
              <PerpsRowSkeleton count={positionSkeletonCount} />
            )}
          >
            <View>
              {positions.map((position, index) => (
                <PerpsCard
                  key={`${position.symbol}-${position.providerId ?? 'venue'}-${index}`}
                  position={position}
                  source={PERPS_EVENT_VALUE.SOURCE.PERPS_HOME}
                  source_section={PERPS_EVENT_VALUE.SOURCE_SECTION.POSITIONS}
                  testID={`${PerpsHomeViewSelectorsIDs.POSITION_CARD}-${index}`}
                />
              ))}
            </View>
          </PerpsHomeSection>
        ),
      },
      {
        key: 'orders',
        visible: Boolean(ordersError) || isLoading.orders || orders.length > 0,
        onLayout: handleSectionLayout(PERPS_EVENT_VALUE.SECTION_NAME.ORDERS),
        content: (
          <PerpsHomeSection
            title={strings('perps.home.orders')}
            isLoading={isLoading.orders}
            isEmpty={orders.length === 0 && !ordersError}
            showWhenEmpty={Boolean(ordersError)}
            onActionPress={ordersError ? undefined : handleCancelAllPress}
            renderSkeleton={() => <PerpsRowSkeleton count={2} />}
          >
            <View>
              {ordersError && (
                <Box
                  className="gap-2 px-4 py-3"
                  testID={PerpsHomeViewSelectorsIDs.ORDERS_ERROR}
                >
                  <Text
                    variant={TextVariant.BodyMd}
                    color={TextColor.ErrorDefault}
                  >
                    {strings('perps.home.orders_load_error')}
                  </Text>
                  <Button
                    variant={ButtonVariant.Secondary}
                    size={ButtonSize.Md}
                    onPress={retryOrders}
                    testID={PerpsHomeViewSelectorsIDs.ORDERS_RETRY}
                  >
                    {strings('perps.errors.connectionFailed.retry')}
                  </Button>
                </Box>
              )}
              {orders.map((order, index) => (
                <PerpsCard
                  key={order.orderId}
                  order={order}
                  source={PERPS_EVENT_VALUE.SOURCE.PERPS_HOME}
                  source_section={PERPS_EVENT_VALUE.SOURCE_SECTION.ORDERS}
                  testID={`${PerpsHomeViewSelectorsIDs.ORDER_CARD}-${index}`}
                />
              ))}
            </View>
          </PerpsHomeSection>
        ),
      },
      {
        key: 'explore',
        visible: isExploreVisible,
        onLayout: handleSectionLayout(PERPS_EVENT_VALUE.SECTION_NAME.EXPLORE),
        content: (
          <PerpsExploreSection
            transactionActiveAbTests={transactionActiveAbTests}
          />
        ),
      },
      {
        key: 'whats-happening',
        visible: showExploreTable && isWhatsHappeningVisible,
        onLayout: handleSectionLayout(
          PERPS_EVENT_VALUE.SECTION_NAME.WHATS_HAPPENING,
        ),
        content: (
          <WhatsHappeningSection
            source={WhatsHappeningSource.Perps}
            feed={whatsHappeningFeed}
            onHeaderPress={handleWhatsHappeningHeaderPress}
          />
        ),
      },
      {
        key: 'watchlist',
        visible: !showExploreTable && isWatchlistVisible,
        onLayout: handleSectionLayout(PERPS_EVENT_VALUE.SECTION_NAME.WATCHLIST),
        content: (
          <PerpsWatchlistMarkets
            markets={watchlistMarkets}
            suggestedMarkets={suggestedWatchlistMarkets}
            isLoading={isLoading.markets}
            positions={positions}
            orders={orders}
            source={PERPS_EVENT_VALUE.SOURCE.PERPS_HOME}
            source_section={PERPS_EVENT_VALUE.SOURCE_SECTION.WATCHLIST}
            transactionActiveAbTests={transactionActiveAbTests}
            showLeadingDivider={false}
            onSeeAllPress={
              watchlistMarkets.length > 0
                ? handleWatchlistSeeAllPress
                : undefined
            }
          />
        ),
      },
      {
        key: 'products',
        visible: !showExploreTable && isProductsVisible,
        onLayout: handleSectionLayout(PERPS_EVENT_VALUE.SECTION_NAME.PRODUCTS),
        content: (
          <PerpsProducts transactionActiveAbTests={transactionActiveAbTests} />
        ),
      },
      {
        key: 'top-movers',
        visible: isTopMoversVisible,
        onLayout: handleSectionLayout(
          PERPS_EVENT_VALUE.SECTION_NAME.TOP_MOVERS,
        ),
        content: (
          <PerpsTopMoversSection
            source={PERPS_EVENT_VALUE.SOURCE.PERPS_HOME}
            transactionActiveAbTests={transactionActiveAbTests}
          />
        ),
      },
      {
        key: 'social-feed',
        visible: isSocialFeedVisible,
        onLayout: handleSocialFeedLayout,
        content: (
          <PerpsSocialFeedSection isNearViewport={isSocialFeedNearViewport} />
        ),
      },
      {
        key: 'crypto',
        visible:
          !showExploreTable && (isLoading.markets || perpsMarkets.length > 0),
        onLayout: handleSectionLayout(
          PERPS_EVENT_VALUE.SECTION_NAME.EXPLORE_CRYPTO,
        ),
        content: (
          <PerpsMarketTypeSection
            testID={PerpsHomeViewSelectorsIDs.EXPLORE_CRYPTO_SECTION}
            title={strings('perps.home.crypto')}
            markets={perpsMarkets}
            marketType="crypto"
            sortBy={sortBy}
            isLoading={isLoading.markets}
            source={PERPS_EVENT_VALUE.SOURCE.PERPS_HOME}
            source_section={PERPS_EVENT_VALUE.SOURCE_SECTION.CRYPTO}
            transactionActiveAbTests={transactionActiveAbTests}
          />
        ),
      },
      {
        key: 'whats-happening',
        visible: !showExploreTable && isWhatsHappeningVisible,
        onLayout: handleSectionLayout(
          PERPS_EVENT_VALUE.SECTION_NAME.WHATS_HAPPENING,
        ),
        content: (
          <WhatsHappeningSection
            source={WhatsHappeningSource.Perps}
            feed={whatsHappeningFeed}
            onHeaderPress={handleWhatsHappeningHeaderPress}
          />
        ),
      },
      {
        key: 'commodities',
        visible:
          !showExploreTable &&
          (isLoading.markets || commoditiesMarkets.length > 0),
        onLayout: handleSectionLayout(
          PERPS_EVENT_VALUE.SECTION_NAME.EXPLORE_COMMODITIES,
        ),
        content: (
          <PerpsMarketTypeSection
            testID={PerpsHomeViewSelectorsIDs.EXPLORE_COMMODITIES_SECTION}
            title={strings('perps.home.commodities')}
            markets={commoditiesMarkets}
            marketType="commodity"
            sortBy={sortBy}
            isLoading={isLoading.markets}
            source={PERPS_EVENT_VALUE.SOURCE.PERPS_HOME}
            source_section={PERPS_EVENT_VALUE.SOURCE_SECTION.COMMODITY}
            transactionActiveAbTests={transactionActiveAbTests}
          />
        ),
      },
      {
        key: 'stocks',
        visible:
          !showExploreTable && (isLoading.markets || stocksMarkets.length > 0),
        onLayout: handleSectionLayout(
          PERPS_EVENT_VALUE.SECTION_NAME.EXPLORE_STOCKS,
        ),
        content: (
          <PerpsMarketTypeSection
            testID={PerpsHomeViewSelectorsIDs.EXPLORE_STOCKS_SECTION}
            title={strings('perps.home.stocks')}
            markets={stocksMarkets}
            marketType="stock"
            sortBy={sortBy}
            isLoading={isLoading.markets}
            source={PERPS_EVENT_VALUE.SOURCE.PERPS_HOME}
            source_section={PERPS_EVENT_VALUE.SOURCE_SECTION.STOCK}
            transactionActiveAbTests={transactionActiveAbTests}
          />
        ),
      },
      {
        key: 'forex',
        visible:
          !showExploreTable && (isLoading.markets || forexMarkets.length > 0),
        onLayout: handleSectionLayout(
          PERPS_EVENT_VALUE.SECTION_NAME.EXPLORE_FOREX,
        ),
        content: (
          <PerpsMarketTypeSection
            testID={PerpsHomeViewSelectorsIDs.EXPLORE_FOREX_SECTION}
            title={strings('perps.home.forex')}
            markets={forexMarkets}
            marketType="forex"
            isLoading={isLoading.markets}
            source={PERPS_EVENT_VALUE.SOURCE.PERPS_HOME}
            source_section={PERPS_EVENT_VALUE.SOURCE_SECTION.FOREX}
            transactionActiveAbTests={transactionActiveAbTests}
          />
        ),
      },
      {
        key: 'recently-added',
        // Mirrors PerpsRecentlyAddedSection's own render gate (markets.length
        // === 0 -> null) plus the feature flag, so PerpsHomeSectionList does
        // not render an orphan divider for an empty/disabled rail.
        visible: isRecentlyAddedVisible,
        onLayout: handleSectionLayout(
          PERPS_EVENT_VALUE.SECTION_NAME.RECENTLY_ADDED,
        ),
        content: (
          <PerpsRecentlyAddedSection
            markets={recentlyAddedMarkets}
            onMarketPress={handleRecentlyAddedMarketPress}
            onViewAllPress={handleRecentlyAddedHeaderPress}
          />
        ),
      },
      {
        key: 'recent-activity',
        visible:
          Boolean(activityError) ||
          isLoading.activity ||
          recentActivity.length > 0,
        onLayout: handleSectionLayout(
          PERPS_EVENT_VALUE.SECTION_NAME.RECENT_ACTIVITY,
        ),
        content: (
          <PerpsRecentActivityList
            transactions={recentActivity}
            isLoading={isLoading.activity}
            errorContent={
              activityError && (
                <Box
                  paddingHorizontal={4}
                  paddingVertical={3}
                  gap={2}
                  testID={PerpsHomeViewSelectorsIDs.ACTIVITY_ERROR}
                >
                  <Text
                    variant={TextVariant.BodyMd}
                    color={TextColor.ErrorDefault}
                  >
                    {strings('perps.home.activity_load_error')}
                  </Text>
                  <Button
                    variant={ButtonVariant.Secondary}
                    size={ButtonSize.Md}
                    onPress={retryActivity}
                    testID={PerpsHomeViewSelectorsIDs.ACTIVITY_RETRY}
                  >
                    {strings('perps.errors.connectionFailed.retry')}
                  </Button>
                </Box>
              )
            }
          />
        ),
      },
      {
        key: 'more',
        visible: true,
        content: <PerpsMoreSection items={moreItems} />,
      },
    ],
    [
      isLoading,
      positionSkeletonCount,
      showPositionLoadingSkeleton,
      positions,
      orders,
      ordersError,
      retryOrders,
      retryActivity,
      activityError,
      privacyMode,
      positionsSubtitle,
      positionsSubtitleColor,
      positionsSubtitleSuffix,
      handleCloseAllPress,
      handleCancelAllPress,
      isWhatsHappeningVisible,
      whatsHappeningFeed,
      handleWhatsHappeningHeaderPress,
      isWatchlistVisible,
      showExploreTable,
      isExploreVisible,
      watchlistMarkets,
      suggestedWatchlistMarkets,
      handleWatchlistSeeAllPress,
      transactionActiveAbTests,
      isProductsVisible,
      isTopMoversVisible,
      isSocialFeedVisible,
      handleSocialFeedLayout,
      isSocialFeedNearViewport,
      isRecentlyAddedVisible,
      recentlyAddedMarkets,
      handleRecentlyAddedMarketPress,
      handleRecentlyAddedHeaderPress,
      perpsMarkets,
      commoditiesMarkets,
      stocksMarkets,
      forexMarkets,
      sortBy,
      recentActivity,
      handleSectionLayout,
      moreItems,
    ],
  );

  // Open bottom sheets when state changes
  useEffect(() => {
    if (showCloseAllSheet) {
      closeAllSheetRef.current?.onOpenBottomSheet();
    }
  }, [showCloseAllSheet]);

  useEffect(() => {
    if (showCancelAllSheet) {
      cancelAllSheetRef.current?.onOpenBottomSheet();
    }
  }, [showCancelAllSheet]);

  // Handle sheet close callbacks
  const handleCloseAllSheetClose = useCallback(() => {
    setShowCloseAllSheet(false);
  }, []);

  const handleCancelAllSheetClose = useCallback(() => {
    setShowCancelAllSheet(false);
  }, []);

  // Calculate actual footer dimensions: the base footer geometry plus the
  // system navigation-bar inset added to its bottom padding at runtime.
  const footerHeight = FIXED_BOTTOM_CONTAINER_BASE_HEIGHT + bottomSafeAreaInset;

  const showsFixedFooter =
    !isBalanceEmpty &&
    !showCloseAllSheet &&
    !showCancelAllSheet &&
    !HOME_SCREEN_CONFIG.ShowHeaderActionButtons;

  const bottomSpacerStyle = useMemo(
    () => ({
      // Reserve space for the fixed footer only when it is rendered.
      height: showsFixedFooter
        ? footerHeight + FIXED_BOTTOM_CONTAINER_PADDING
        : FIXED_BOTTOM_CONTAINER_PADDING,
    }),
    [showsFixedFooter, footerHeight],
  );

  // Add safe area inset to footer for Android navigation bar
  const fixedFooterStyle = useMemo(
    () => [
      styles.fixedFooter,
      {
        paddingBottom: FIXED_BOTTOM_CONTAINER_PADDING + bottomSafeAreaInset,
      },
    ],
    [styles.fixedFooter, bottomSafeAreaInset],
  );

  const scrollContentContainerStyle = useMemo(
    () => [
      styles.scrollViewContent,
      { paddingTop: floatingHeaderInset },
      showsFixedFooter
        ? { paddingBottom: 0 }
        : {
            paddingBottom: FIXED_BOTTOM_CONTAINER_PADDING + bottomSafeAreaInset,
          },
    ],
    [
      styles.scrollViewContent,
      floatingHeaderInset,
      showsFixedFooter,
      bottomSafeAreaInset,
    ],
  );

  const titleEndAccessory = useMemo(() => {
    const homeHeadingTestID = PerpsHomeViewSelectorsIDs.HOME_HEADING;

    if (isMultiProviderEnabled) {
      return (
        <PerpsProviderSelectorBadge
          testID={`${homeHeadingTestID}-provider-badge`}
        />
      );
    }

    if (isTestnet) {
      return (
        <Tag
          severity={TagSeverity.Warning}
          testID={`${homeHeadingTestID}-testnet-badge`}
          className="self-center"
        >
          Testnet
        </Tag>
      );
    }

    return undefined;
  }, [isMultiProviderEnabled, isTestnet]);

  // Always navigate to wallet home to avoid navigation loops (tutorial/onboarding flow)
  const handleBackPress = perpsNavigation.navigateToWallet;

  const header = (
    <HeaderStandardAnimatedGlass
      isGlass={isBrandRefresh}
      onLayout={handleFloatingHeaderLayout}
      includesTopInset={headerIncludesTopInset}
      scrollY={headerScrollY}
      titleSectionHeight={titleSectionHeightSv}
      title={perpsScreenTitle}
      onBack={handleBackPress}
      backButtonProps={{
        accessibilityLabel: 'Back',
        testID: PerpsHomeViewSelectorsIDs.BACK_HOME_BUTTON,
      }}
      endAccessory={
        <Box
          accessible={false}
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Center}
          gap={2}
        >
          <ButtonIconGlass
            isCapsule={isBrandRefresh}
            iconName={IconName.Search}
            size={ButtonIconSize.Md}
            onPress={handleSearchToggle}
            accessibilityLabel="Search"
            testID={PerpsHomeViewSelectorsIDs.SEARCH_TOGGLE}
          />
          {isPerpsProModeEnabled ? (
            <PerpsModeToggle
              mode={perpsMode}
              onChange={handleModeChange}
              variant="active"
              enableHaptics
              isCapsule={isBrandRefresh}
              source={PERPS_EVENT_VALUE.SOURCE.PERPS_HOME}
            />
          ) : null}
        </Box>
      }
      testID="perps-home"
    />
  );

  const content = (
    <Reanimated.ScrollView
      style={styles.scrollView}
      contentContainerStyle={scrollContentContainerStyle}
      showsVerticalScrollIndicator={false}
      onScroll={perpsScrollHandler}
      scrollEventThrottle={16}
      testID={PerpsHomeViewSelectorsIDs.SCROLL_CONTENT}
    >
      <Box>
        <PerpsMarketBalanceActions
          showActionButtons={HOME_SCREEN_CONFIG.ShowHeaderActionButtons}
          hideBalanceSection
          isGlass={isGlass}
          onTitleSectionLayout={(event) =>
            setTitleSectionHeight(event.nativeEvent.layout.height)
          }
        >
          <TitleHub
            testID={PerpsHomeViewSelectorsIDs.HOME_HEADING}
            title={perpsScreenTitle}
            titleEndAccessory={titleEndAccessory}
            titleProps={{
              testID: `${PerpsHomeViewSelectorsIDs.HOME_HEADING}-title`,
            }}
            amount={
              !isBalanceEmpty ? (
                isMultiProviderEnabled && isAggregatedBalance ? (
                  <Pressable
                    onPress={openBalanceSheet}
                    accessibilityRole="button"
                    testID={PerpsHomeViewSelectorsIDs.BALANCE_BUTTON}
                  >
                    <SensitiveText
                      variant={TextVariant.AmountDisplayLg}
                      fontFamily={FontFamily.Hero}
                      color={TextColor.TextDefault}
                      testID={
                        PerpsMarketBalanceActionsSelectorsIDs.BALANCE_VALUE
                      }
                      isHidden={privacyMode}
                      length={SensitiveTextLength.Medium}
                    >
                      {formatPerpsBalance(totalBalance)}
                    </SensitiveText>
                  </Pressable>
                ) : (
                  <SensitiveText
                    variant={TextVariant.AmountDisplayLg}
                    fontFamily={FontFamily.Hero}
                    color={TextColor.TextDefault}
                    testID={PerpsMarketBalanceActionsSelectorsIDs.BALANCE_VALUE}
                    isHidden={privacyMode}
                    length={SensitiveTextLength.Medium}
                  >
                    {formatPerpsBalance(totalBalance)}
                  </SensitiveText>
                )
              ) : undefined
            }
            bottomLabel={availableBalance}
            className="px-4 py-5"
          />
        </PerpsMarketBalanceActions>

        {crossMarginBannerSeverity && crossMarginRatio !== undefined && (
          <Box className="px-4 pb-3">
            <PerpsCrossMarginRatioBanner
              ratio={formatCrossMarginRatio(crossMarginRatio)}
              severity={crossMarginBannerSeverity}
              isRatioHidden={privacyMode}
              testID={PerpsHomeViewSelectorsIDs.CROSS_MARGIN_RATIO_BANNER}
            />
          </Box>
        )}

        <PerpsCompetitionBanner
          isGlass={isGlass}
          testID={PerpsHomeViewSelectorsIDs.COMPETITION_BANNER}
        />
      </Box>

      <PerpsHomeSectionList sections={homeSections} />

      {/* Bottom spacing for tab bar */}
      <View
        style={bottomSpacerStyle}
        testID={PerpsHomeViewSelectorsIDs.BOTTOM_SPACER}
      />
    </Reanimated.ScrollView>
  );

  return (
    <View style={styles.container}>
      {/* Perps Outreach Banner */}
      <PerpsOutreachBanner includesTopInset location="perps_home" />

      {/* Service Interruption Banner — pinned above the header; collapses to
          its title row once the content is scrolled. Outer flag guard avoids
          mounting the padded wrapper (and banner hooks) when disabled. */}
      {isServiceInterruptionBannerEnabled && (
        <Box className="px-4 pb-2">
          <PerpsServiceInterruptionBanner
            includesTopInset={!outreachCampaign}
            scrollY={headerScrollY}
            testID={PerpsHomeViewSelectorsIDs.SERVICE_INTERRUPTION_BANNER}
          />
        </Box>
      )}

      {/* Header — scroll-linked compact title; Lite pill stays in endAccessory */}
      {isBrandRefresh ? (
        <View style={styles.scrollView}>
          {/* Mounted before the content so assistive tech reads the header first. */}
          {header}
          {content}
        </View>
      ) : (
        <>
          {header}
          {content}
        </>
      )}

      {/* Close All Positions Bottom Sheet */}
      {showCloseAllSheet && (
        <PerpsCloseAllPositionsView
          sheetRef={closeAllSheetRef}
          onClose={handleCloseAllSheetClose}
        />
      )}

      {isBalanceSheetVisible ? (
        <PerpsBalanceBottomSheet
          isVisible
          onClose={closeBalanceSheet}
          buttonLocation={PERPS_EVENT_VALUE.BUTTON_LOCATION.PERPS_HOME}
        />
      ) : null}

      {/* Cancel All Orders Bottom Sheet */}
      {showCancelAllSheet && (
        <PerpsCancelAllOrdersView
          sheetRef={cancelAllSheetRef}
          onClose={handleCancelAllSheetClose}
        />
      )}

      {/* Fixed Footer with Action Buttons - Only show when balance is not empty and no sheets are open */}
      {showsFixedFooter && (
        <View
          style={fixedFooterStyle}
          testID={PerpsHomeViewSelectorsIDs.FIXED_FOOTER}
        >
          <View style={styles.footerButtonsContainer} accessible={false}>
            <Button
              variant={ButtonVariant.Secondary}
              size={ButtonSize.Lg}
              onPress={handleWithdraw}
              style={styles.footerButton}
              testID={PerpsHomeViewSelectorsIDs.WITHDRAW_BUTTON}
            >
              {strings('perps.withdraw')}
            </Button>
            <Button
              variant={ButtonVariant.Primary}
              size={ButtonSize.Lg}
              onPress={handleAddFunds}
              style={styles.footerButton}
              testID={PerpsHomeViewSelectorsIDs.ADD_FUNDS_BUTTON}
            >
              {strings('perps.add_funds')}
            </Button>
          </View>
        </View>
      )}

      {/* Eligibility Modal */}
      {isEligibilityModalVisible && (
        // Android Compatibility: Wrap the <Modal> in a plain <View> component to prevent rendering issues and freezing.
        <View>
          <Modal visible transparent animationType="none" statusBarTranslucent>
            <ModalSafeAreaProvider>
              <PerpsBottomSheetTooltip
                isVisible
                onClose={closeEligibilityModal}
                contentKey={'geo_block'}
                testID={'perps-home-geo-block-tooltip'}
              />
            </ModalSafeAreaProvider>
          </Modal>
        </View>
      )}

      {/* Close All / Cancel All Geo-Block Modal */}
      {isCloseAllGeoBlockVisible && (
        <View>
          <Modal visible transparent animationType="none" statusBarTranslucent>
            <ModalSafeAreaProvider>
              <PerpsBottomSheetTooltip
                isVisible
                onClose={() => setIsCloseAllGeoBlockVisible(false)}
                contentKey={'geo_block'}
                testID={'perps-home-close-all-geo-block-tooltip'}
              />
            </ModalSafeAreaProvider>
          </Modal>
        </View>
      )}
    </View>
  );
};

export default PerpsHomeView;
