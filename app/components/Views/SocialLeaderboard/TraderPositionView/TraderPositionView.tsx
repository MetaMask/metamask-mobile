import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { type LayoutChangeEvent, View } from 'react-native';
import { PullToRefresh } from '../../../../component-library/components-temp/PullToRefresh';
import Animated, {
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSelector } from 'react-redux';
import {
  useIsFocused,
  useNavigation,
  useRoute,
  type RouteProp,
} from '@react-navigation/native';
import type {
  AppNavigationProp,
  RootStackParamList,
} from '../../../../core/NavigationService/types';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { playImpact, ImpactMoment } from '../../../../util/haptics';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
  toast,
  ToastSeverity,
  useHeaderStandardAnimated,
} from '@metamask/design-system-react-native';
import {
  CandlePeriod,
  TimeDuration,
  getPerpsDisplaySymbol,
  type PerpsMarketData,
} from '@metamask/perps-controller';
import { strings } from '../../../../../locales/i18n';
import Routes from '../../../../constants/navigation/Routes';
import { isSocialV1Treatment } from '../Onboarding/socialLeaderboardOnboardingNavigation';
import {
  buildSocialPositionOpenGraph,
  readTraderShareName,
} from '../navigation/socialShareOpenGraph';
import {
  shareSocialTraderPosition,
  type SocialShareCardContext,
} from '../navigation/socialTraderDeeplink';
import { useSocialShareInProgress } from '../navigation/useSocialShareInProgress';
import { navigateToSocialV1Profile } from '../navigation/navigateToSocialV1Profile';
import ClipboardManager from '../../../../core/ClipboardManager';
import { TraderPositionViewSelectorsIDs } from './TraderPositionView.testIds';
import TraderPositionBuyCta from './components/TraderPositionBuyCta';
import {
  narrowQuickBuyOriginalEntryPoint,
  resolveQuickBuyOriginalEntryPointFromPositionSource,
  type QuickBuyOriginalEntryPoint,
  type QuickBuySheetSource,
} from '../../../UI/QuickBuy/analytics';
import TraderPositionHeader from './components/TraderPositionHeader';
import TraderPositionAnimatedHeader from './components/TraderPositionAnimatedHeader';
import TraderTokenInfoRow from './components/TraderTokenInfoRow';
import TraderPositionChartSection, {
  SOCIAL_POSITION_CHART_HEIGHT,
} from './components/TraderPositionChartSection';
import TraderTimePeriodSelector from './components/TraderTimePeriodSelector';
import ChartTypeToggle from '../../../UI/Charts/AdvancedChart/ChartTypeToggle';
import { ChartType } from '../../../UI/Charts/AdvancedChart/AdvancedChart.types';
import {
  CandlePeriodSelector,
  CandlePeriodBottomSheet,
  getCandlePeriodLabel,
} from '../../../UI/Charts/CandlePeriodSelector';
import { PerpsStreamProvider } from '../../../UI/Perps/providers/PerpsStreamManager';
import TraderPositionPnLCard from './components/TraderPositionPnLCard';
import TraderTradesSection, {
  type TraderTradesSectionGeometry,
  type TraderTradesSectionHandle,
} from './components/TraderTradesSection';
import TraderPositionSkeleton from './components/TraderPositionSkeleton';
import TraderPositionFallback from './components/TraderPositionFallback';
import {
  useTraderPositionData,
  type TimePeriod,
} from './useTraderPositionData';
import { useTraderPosition } from './hooks/useTraderPosition';
import { useTraderProfile } from '../TraderProfileView/hooks/useTraderProfile';
import { getPositionFlagLabelKey } from '../TraderProfileView/utils/positionFlags';
import { resolvePositionAuthorProfileId } from '../../../../util/social/positionOwnership';
import {
  buildFollowTradingTokenContext,
  getSocialEventSource,
  pickFollowTradingDismissedProperties,
  SocialEvent,
  SocialLeaderboardEventProperties,
  SocialLeaderboardEventValues,
  useSocialAnalytics,
  useSocialLeaderboardAnalytics,
  useTrackSocialActionBlocked,
  type FollowTradingTokenSource,
} from '../analytics';
import type { SocialGate } from '../analytics/socialEvents';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import { resolvePerpsSocialOrderSource } from '../../../UI/Perps/utils/perpsAnalyticsAttribution';
import { chainNameToId } from '../../../UI/SocialFeed/utils/chainMapping';
import { isProfileVerified } from '../../../UI/SocialFeed/utils/profileVerified';
import {
  getPerpPositionDirection,
  isPerpPosition,
} from '../../../UI/SocialFeed/utils/perp';
import PerpsTradeButton from './components/PerpsTradeButton';
import { toAssetId } from '../../../UI/Bridge/hooks/useAssetMetadata/utils';
import type { Trade } from '@metamask/social-controllers';
import {
  getPerpTradeFocusSpanMs,
  getTradeFocusSpanMs,
  type PerpMetrics,
  type TradeFocusRequest,
} from './components/TraderAdvancedChart';
import { selectSocialLeaderboardPerpsEnabled } from '../../../../selectors/featureFlagController/socialLeaderboard';
import { selectHasSocialV1Access } from '../../../../selectors/featureFlagController/socialV1';
import { useSocialTermsGate } from '../terms/useSocialTermsGate';
import { useRequireSocialProfileOnboarding } from '../hooks/useRequireSocialProfileOnboarding';
import {
  buildSocialTradeOgImageRequest,
  fetchPerpOgSeries,
  getEarliestTradeMs,
} from '../navigation/socialOgImageCards';
import { logSocialOgShare } from '../navigation/socialOgShareLog';

/** The Trade CTA opens a perps market order. */
const PERP_TRADE_GATE: SocialGate = {
  trigger: SocialEvent.OnboardingTrigger.POSITION_TRADE,
  tradeType: SocialEvent.Trade.PERPS,
};

// Estimate (chart + vertical margins + time selector) so the spacer and the
// sticky-header math are close before onLayout measures the real height — avoids
// a first-frame jump and a premature/late sticky toggle.
const INITIAL_CHART_BLOCK_HEIGHT = SOCIAL_POSITION_CHART_HEIGHT + 24 + 58;

const TraderPositionView = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const route = useRoute<RouteProp<RootStackParamList, 'TraderPositionView'>>();
  const tw = useTailwind();
  const insets = useSafeAreaInsets();

  const {
    traderId,
    traderName: traderNameParam,
    traderImageUrl: traderImageUrlParam,
    traderAddress: traderAddressParam,
    tokenSymbol,
    position: positionParam,
    positionId,
    source: sourceParam,
    originalEntryPoint: originalEntryPointParam,
    isClosed: isClosedParam,
    notificationSubtype,
    isSocialV1,
  } = route.params;
  const { track } = useSocialLeaderboardAnalytics();
  const { trackInteraction: trackSocialPost } = useSocialAnalytics();
  const isPerpsEnabled = useSelector(selectSocialLeaderboardPerpsEnabled);
  const hasSocialV1Access = useSelector(selectHasSocialV1Access);
  const onBlocked = useTrackSocialActionBlocked(
    SocialEvent.Screen.TRADER_POSITION,
  );
  const { ensureSocialTermsAccepted } = useSocialTermsGate({ onBlocked });
  const { ensureSocialProfileOnboarding } = useRequireSocialProfileOnboarding({
    onBlocked,
  });

  const [isRefreshing, setIsRefreshing] = useState(false);
  const ctaClickedRef = useRef(false);

  // Position resolution: always fetch by id when we have one so pull-to-refresh
  // can swap in fresh data. The row-tap snapshot (`positionParam`) is used as
  // the initial value to avoid a loading skeleton; once `fetchedPosition`
  // resolves it takes precedence. Falls back to `positionParam.positionId`
  // when the deeplink-style `positionId` route param isn't provided.
  const effectivePositionId = positionId ?? positionParam?.positionId;
  const {
    position: fetchedPosition,
    isLoading: isPositionLoading,
    refetch: refetchPosition,
  } = useTraderPosition(effectivePositionId);
  const resolvedPosition = fetchedPosition ?? positionParam;
  const isBlockedPerpPosition =
    resolvedPosition != null &&
    !isPerpsEnabled &&
    isPerpPosition(resolvedPosition);
  const displayPosition = isBlockedPerpPosition ? undefined : resolvedPosition;
  // Any server flag excludes the position from P&L. Those positions must not
  // be copy-traded, so the history view stays readable without Buy or Trade.
  const isFlaggedPosition =
    displayPosition != null && getPositionFlagLabelKey(displayPosition) != null;

  // Nav-param values win on first render to avoid a header flicker; once the
  // profile resolves it fills in any missing fields and powers pull-to-refresh.
  const {
    profile: fetchedProfile,
    isLoading: isProfileLoading,
    refresh: refreshProfile,
  } = useTraderProfile(traderId);

  // `traderId` is a hint fetched alongside the position; once both settle,
  // the position's owner confirms it or names who to show instead.
  const authorProfileId =
    resolvedPosition && !isProfileLoading
      ? resolvePositionAuthorProfileId(
          resolvedPosition,
          traderId,
          fetchedProfile?.profile,
        )
      : traderId;
  const isOwnerMismatch = authorProfileId !== traderId;
  // An owner that isn't the link's `traderId` verbatim can only be confirmed
  // through the profile, so hold the position back until it settles.
  const isOwnershipPending =
    isProfileLoading &&
    Boolean(resolvedPosition?.profileId) &&
    resolvedPosition?.profileId !== traderId;
  const { profile: ownerProfile, refresh: refreshOwnerProfile } =
    useTraderProfile(isOwnerMismatch ? authorProfileId : '');
  const authorProfile = isOwnerMismatch ? ownerProfile : fetchedProfile;
  const authorParams = isOwnerMismatch
    ? {}
    : {
        name: traderNameParam,
        imageUrl: traderImageUrlParam,
        address: traderAddressParam,
      };
  const traderName = authorParams.name ?? authorProfile?.profile?.name ?? '';
  const traderImageUrl =
    authorParams.imageUrl ?? authorProfile?.profile?.imageUrl ?? undefined;
  const traderAddress =
    authorParams.address ?? authorProfile?.profile?.address ?? '';
  const isTraderVerified = isProfileVerified(authorProfile?.profile);

  const positionData = useTraderPositionData(
    displayPosition,
    tokenSymbol,
    isClosedParam,
  );
  const {
    symbol,
    marketCap,
    currentPrice,
    historicalPrices,
    priceDiff,
    isPricesLoading,
    pricePercentChange,
    isClosed,
    positionValue,
    pnlValue,
    pnlPercent,
    isPnlPositive,
    allTrades,
    tradeActions,
    activeTimePeriod,
    isTimePeriodAutoSelected,
    setActiveTimePeriod,
    setAutomaticTimePeriod,
    timePeriods,
  } = positionData;

  const isFocused = useIsFocused();

  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      // Both hooks rethrow after logging; allSettled keeps one failure from
      // taking down the other refetch and prevents an unhandled rejection
      // from surfacing in the UI.
      await Promise.allSettled([
        refetchPosition(),
        refreshProfile(),
        ...(isOwnerMismatch ? [refreshOwnerProfile()] : []),
      ]);
    } finally {
      setIsRefreshing(false);
    }
  }, [isOwnerMismatch, refetchPosition, refreshOwnerProfile, refreshProfile]);

  // Plain goBack: returns to whatever the user was on before opening this
  // screen — Profile (in-app row tap), Wallet Home (cold-start push), or the
  // Notifications panel (in-app notification tap). The trader's name in the
  // header is the affordance for navigating onward to Profile.
  const handleBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const { isSharing, runShare } = useSocialShareInProgress();
  const handleSharePosition = useCallback(() => {
    if (!effectivePositionId) {
      return;
    }
    const source = getSocialEventSource(sourceParam);
    const sharedPosition = displayPosition;
    const buildOgImageRequest = sharedPosition
      ? async ({ promoCode }: SocialShareCardContext) => {
          const prices = positionData.isPerp
            ? await fetchPerpOgSeries(
                sharedPosition.tokenSymbol,
                getEarliestTradeMs(sharedPosition.trades),
                Date.now(),
              )
            : historicalPrices;
          logSocialOgShare('Building trade card on the position screen', {
            positionId: effectivePositionId,
            isPerp: positionData.isPerp,
            isClosed,
            priceSource: positionData.isPerp
              ? 'hyperliquid candles'
              : 'on-screen chart',
            pricePoints: prices.length,
          });
          return buildSocialTradeOgImageRequest({
            traderId: authorProfileId,
            positionId: effectivePositionId,
            username: authorProfile?.profile?.name || traderName,
            avatarUrl: traderImageUrl,
            position: sharedPosition,
            market: symbol,
            marketIconUrl:
              sharedPosition.tokenImageUrl ?? positionData.tokenImageUrl,
            isPerp: positionData.isPerp,
            isClosed,
            pnlUsd: pnlValue,
            pnlPct: pnlPercent,
            markPrice: currentPrice,
            prices,
            promoCode,
          });
        }
      : undefined;
    runShare(() =>
      shareSocialTraderPosition(
        effectivePositionId,
        authorProfileId,
        () => {
          trackSocialPost({
            interaction_type: SocialEvent.Interaction.POST_SHARED,
            screen_name: SocialEvent.Screen.SHARE_POSITION_SHEET,
            share_destination: SocialEvent.ShareDestination.EXTERNAL,
            ...(source ? { source } : {}),
          });
        },
        buildSocialPositionOpenGraph({
          traderName: readTraderShareName(authorProfile?.profile, traderName),
          assetSymbol: symbol,
        }),
        buildOgImageRequest,
      ),
    );
  }, [
    authorProfile?.profile,
    authorProfileId,
    currentPrice,
    displayPosition,
    effectivePositionId,
    historicalPrices,
    isClosed,
    pnlPercent,
    pnlValue,
    positionData.isPerp,
    positionData.tokenImageUrl,
    runShare,
    sourceParam,
    symbol,
    trackSocialPost,
    traderImageUrl,
    traderName,
  ]);

  const handleTraderPress = useCallback(() => {
    if (isSocialV1Treatment()) {
      navigateToSocialV1Profile(navigation, {
        traderId: authorProfileId,
        traderName,
        traderAddress,
        traderAvatarUri: traderImageUrl,
      });
      return;
    }
    navigation.navigate(Routes.SOCIAL.PROFILE, {
      traderId: authorProfileId,
      traderName,
    });
  }, [authorProfileId, navigation, traderAddress, traderImageUrl, traderName]);

  const handleCopyTokenAddress = useCallback(async () => {
    if (!displayPosition?.tokenAddress) {
      return;
    }

    await ClipboardManager.setString(displayPosition.tokenAddress);
    toast({
      title: strings('detected_tokens.address_copied_to_clipboard'),
      severity: ToastSeverity.Success,
      hasNoTimeout: false,
      showCloseButton: false,
    });
  }, [displayPosition?.tokenAddress]);

  // Quick Buy `source` is always the trade screen; upstream journey attribution
  // is carried separately on `original_entry_point`.
  const quickBuySource: QuickBuySheetSource = 'profile_position';
  const quickBuyOriginalEntryPoint: QuickBuyOriginalEntryPoint | undefined =
    narrowQuickBuyOriginalEntryPoint(originalEntryPointParam) ??
    resolveQuickBuyOriginalEntryPointFromPositionSource(sourceParam);

  // Narrow into FollowTradingTokenSource. `profile_position` from a row-tap
  // maps to `trader_profile` (the upstream surface in the schema).
  const followTradingTokenSource: FollowTradingTokenSource =
    sourceParam === 'leaderboard' ||
    sourceParam === 'notification' ||
    sourceParam === 'deep_link'
      ? sourceParam
      : 'trader_profile';

  // Derive identifiers once so screen-viewed / cta-clicked / dismissed share them.
  const followTradingTokenContext = useMemo(() => {
    if (!displayPosition) return null;
    return buildFollowTradingTokenContext(displayPosition, traderAddress);
  }, [displayPosition, traderAddress]);

  // Ref-guarded so the event fires once per mount, not on every context refresh.
  const hasFiredScreenViewedRef = useRef(false);
  useEffect(() => {
    if (hasFiredScreenViewedRef.current) return;
    if (!followTradingTokenContext) return;
    hasFiredScreenViewedRef.current = true;
    track(MetaMetricsEvents.SOCIAL_FOLLOW_TRADING_TOKEN_SCREEN_VIEWED, {
      ...followTradingTokenContext,
      [SocialLeaderboardEventProperties.SOURCE]: followTradingTokenSource,
      ...(notificationSubtype !== undefined && {
        [SocialLeaderboardEventProperties.NOTIFICATION_SUBTYPE]:
          notificationSubtype,
      }),
    });
  }, [
    followTradingTokenContext,
    followTradingTokenSource,
    notificationSubtype,
    track,
  ]);

  // Keep a stable ref to the latest context so the dismissed-cleanup effect
  // can read the current value without listing it as a dependency.
  // Listing followTradingTokenContext as a dep would cause the cleanup to run
  // (and fire a false "dismissed" event) every time the position re-fetches.
  const followTradingTokenContextRef = useRef(followTradingTokenContext);
  useEffect(() => {
    followTradingTokenContextRef.current = followTradingTokenContext;
  }, [followTradingTokenContext]);

  // Dismissed fires only when the user backs out without ever clicking Buy or Trade.
  // Closing the QuickBuy sheet still counts as having visited the token screen.
  // Empty dep array ensures the cleanup runs ONLY on unmount, never on re-render.
  useEffect(
    () => () => {
      if (ctaClickedRef.current) return;
      const ctx = followTradingTokenContextRef.current;
      if (!ctx) return;
      track(
        MetaMetricsEvents.SOCIAL_FOLLOW_TRADING_TOKEN_DISMISSED,
        pickFollowTradingDismissedProperties(ctx),
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const trackFollowTradingCtaClicked = useCallback(
    (
      ctaType:
        | typeof SocialLeaderboardEventValues.CTA_TYPE.BUY
        | typeof SocialLeaderboardEventValues.CTA_TYPE.TRADE,
    ) => {
      if (!followTradingTokenContext) return;
      track(MetaMetricsEvents.SOCIAL_FOLLOW_TRADING_TOKEN_CTA_CLICKED, {
        ...followTradingTokenContext,
        [SocialLeaderboardEventProperties.CTA_TYPE]: ctaType,
      });
    },
    [followTradingTokenContext, track],
  );

  // Fires the CTA-clicked event and marks the CTA as clicked (so the
  // "dismissed" cleanup is suppressed) for both A/B variants. The variant-
  // specific navigation (QuickBuy vs swaps) lives in TraderPositionBuyCta.
  const handleBuyCtaClicked = useCallback(() => {
    ctaClickedRef.current = true;
    trackFollowTradingCtaClicked(SocialLeaderboardEventValues.CTA_TYPE.BUY);
  }, [trackFollowTradingCtaClicked]);

  const handleChartIndexChange = useCallback((_index: number) => {
    // Legacy (perp) chart scrub: price readout not wired for the SVG chart.
  }, []);

  // Crosshair % change reported by the AdvancedChart while scrubbing.
  // Overrides the header percent until the crosshair leaves the chart.
  const [scrubPercent, setScrubPercent] = useState<number | null>(null);
  const [selectedCandlePeriod, setSelectedCandlePeriod] =
    useState<CandlePeriod>(CandlePeriod.FifteenMinutes);
  const [isMoreCandlePeriodsVisible, setIsMoreCandlePeriodsVisible] =
    useState(false);
  const hasRoutePositionSnapshot = positionParam != null;
  const [chartType, setChartType] = useState<ChartType>(() =>
    hasRoutePositionSnapshot && isPerpPosition(positionParam)
      ? ChartType.Candles
      : ChartType.Line,
  );
  const chartTypeInitializedRef = useRef(hasRoutePositionSnapshot);
  const [perpMetrics, setPerpMetrics] = useState<PerpMetrics>({
    percentChange: undefined,
    currentPrice: undefined,
  });

  const isPerp = displayPosition ? isPerpPosition(displayPosition) : false;
  const [isAdvancedChartActive, setIsAdvancedChartActive] = useState(true);

  useEffect(() => {
    if (!displayPosition || chartTypeInitializedRef.current) return;
    chartTypeInitializedRef.current = true;
    setChartType(isPerp ? ChartType.Candles : ChartType.Line);
  }, [displayPosition, isPerp]);

  // Reset the scrub override whenever the chart interval changes so a stale
  // percent from a previous range never lingers in the header.
  const chartPeriodKey = isPerp ? selectedCandlePeriod : activeTimePeriod;
  useEffect(() => {
    setScrubPercent(null);
  }, [chartPeriodKey]);

  const periodLabel = isPerp
    ? getCandlePeriodLabel(selectedCandlePeriod)
    : activeTimePeriod;
  const displayPercentChange =
    scrubPercent ?? (isPerp ? perpMetrics.percentChange : pricePercentChange);
  const displayCurrentPrice = isPerp ? perpMetrics.currentPrice : currentPrice;

  // Perp positions surface Long/Short CTAs instead of Buy. Hyperliquid has no
  // long/short preselect param on the market page (direction only exists on the
  // funded trade-entry flow), so both CTAs land the user on that market's Perps
  // page. A minimal { symbol, name } market is enough — PerpsMarketDetailsView
  // enriches it from usePerpsMarkets (same pattern as PerpsPositionTransactionView).
  const perpDirection =
    isPerp && displayPosition
      ? getPerpPositionDirection(displayPosition)
      : null;

  // CAIP-19 asset id for the spot chart. Resolves only for non-perp positions on
  // a supported chain; when undefined the chart section uses the legacy SVG
  // chart (perps have no CAIP id and feed prices from the Hyperliquid candle
  // feed instead).
  const chartAssetId = useMemo(() => {
    if (!resolvedPosition || isPerp) return undefined;
    const caipChainId = chainNameToId(resolvedPosition.chain);
    if (!caipChainId) return undefined;
    return toAssetId(resolvedPosition.tokenAddress, caipChainId);
  }, [resolvedPosition, isPerp]);

  // The xyz/HIP-3 resolution + existence check lives in PerpsTradeButton (it
  // owns the market-data subscription); here we just navigate to whichever
  // `xyz` market it resolved. A minimal { symbol, name } market is enough —
  // PerpsMarketDetailsView enriches it from usePerpsMarkets (same pattern as
  // PerpsPositionTransactionView).
  const handlePerpTrade = useCallback(
    function perpTrade(targetSymbol: string): void {
      const resume = () => perpTrade(targetSymbol);
      if (
        hasSocialV1Access &&
        (!ensureSocialTermsAccepted(PERP_TRADE_GATE, resume) ||
          !ensureSocialProfileOnboarding(PERP_TRADE_GATE, resume))
      ) {
        return;
      }
      playImpact(ImpactMoment.PrimaryCTA);
      ctaClickedRef.current = true;
      trackFollowTradingCtaClicked(SocialLeaderboardEventValues.CTA_TYPE.TRADE);

      const market = {
        symbol: targetSymbol,
        name: getPerpsDisplaySymbol(targetSymbol),
      } as PerpsMarketData;
      navigation.navigate(Routes.PERPS.ROOT, {
        screen: Routes.PERPS.MARKET_DETAILS,
        params: {
          market,
          source: resolvePerpsSocialOrderSource(
            sourceParam,
            'social_leaderboard',
          ),
        },
      });
    },
    [
      ensureSocialProfileOnboarding,
      ensureSocialTermsAccepted,
      hasSocialV1Access,
      navigation,
      sourceParam,
      trackFollowTradingCtaClicked,
    ],
  );

  // Tapping a trade row slides the chart to center that trade. The nonce changes
  // on every tap so re-tapping the same trade re-centers it.
  const focusNonceRef = useRef(0);
  const [focusRequest, setFocusRequest] = useState<TradeFocusRequest>();
  const handleRequestFocusTimePeriod = useCallback(
    (timePeriod: TimePeriod) => {
      setAutomaticTimePeriod(timePeriod);
      setFocusRequest((current) =>
        current
          ? {
              ...current,
              spanMs: getTradeFocusSpanMs(timePeriod),
            }
          : current,
      );
    },
    [setAutomaticTimePeriod],
  );

  const handleRequestFocusCandlePeriod = useCallback(
    (candlePeriod: CandlePeriod) => {
      setSelectedCandlePeriod(candlePeriod);
      setFocusRequest((current) =>
        current
          ? {
              ...current,
              spanMs: getPerpTradeFocusSpanMs(candlePeriod),
            }
          : current,
      );
    },
    [],
  );

  const handleTradePress = useCallback(
    (trade: Trade) => {
      focusNonceRef.current += 1;
      setFocusRequest({
        id: trade.transactionHash,
        timestamp: trade.timestamp,
        nonce: focusNonceRef.current,
        spanMs: isPerp
          ? getPerpTradeFocusSpanMs(selectedCandlePeriod)
          : getTradeFocusSpanMs(activeTimePeriod),
      });
    },
    [activeTimePeriod, isPerp, selectedCandlePeriod],
  );

  // Reverse interaction: tapping a circle on the chart scrolls the trades list
  // to that trade and briefly highlights its row. The emphasis is cleared after
  // a short delay so a later tap can re-trigger it.
  const tradesListRef = useRef<TraderTradesSectionHandle>(null);
  const [emphasizedTradeId, setEmphasizedTradeId] = useState<string | null>(
    null,
  );
  const emphasisTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleMarkerPress = useCallback(
    (id: string) => {
      if (!allTrades.some((t) => t.transactionHash === id)) return;
      setEmphasizedTradeId(id);
      tradesListRef.current?.scrollToTrade(id);
      if (emphasisTimeoutRef.current) {
        clearTimeout(emphasisTimeoutRef.current);
      }
      emphasisTimeoutRef.current = setTimeout(() => {
        setEmphasizedTradeId(null);
        emphasisTimeoutRef.current = null;
      }, 2000);
    },
    [allTrades],
  );

  useEffect(
    () => () => {
      if (emphasisTimeoutRef.current) {
        clearTimeout(emphasisTimeoutRef.current);
      }
    },
    [],
  );

  const isInitialLoading =
    isOwnershipPending ||
    (!displayPosition &&
      !isBlockedPerpPosition &&
      (isPositionLoading || isProfileLoading));
  const hasFailed =
    isBlockedPerpPosition ||
    (!displayPosition && !isPositionLoading && !isProfileLoading);

  const {
    scrollY: scrollYShared,
    onScroll,
    setTitleSectionHeight,
    titleSectionHeightSv,
  } = useHeaderStandardAnimated();

  // Scroll-linked pinned-chart layout:
  // - The token info row lives in the trades list header and scrolls up behind
  //   the nav; its measured height becomes `titleSectionHeight`, the threshold
  //   for the compact header AND for pinning the chart.
  // - The chart + time-period selector render in an absolutely-positioned overlay
  //   that translates up so it stays glued below the token row, then pins under
  //   the nav once the token row has scrolled off. A spacer in the list header
  //   reserves its height so the PnL card / trades start below the chart at rest.
  const [chartBlockHeight, setChartBlockHeight] = useState(
    INITIAL_CHART_BLOCK_HEIGHT,
  );
  const [isPinnedChartElevated, setIsPinnedChartElevated] = useState(false);
  // Floating sticky day header, driven by scroll OFFSET (not viewability):
  // `topDayIndex` is the index of the day section currently pinned behind the
  // chart's bottom edge (-1 = hidden). It is resolved on the UI thread from the
  // measured section geometry and only crosses back to JS when the index
  // actually changes — so the label tracks the scroll smoothly and never
  // burst-lags/snaps across day boundaries on fast scroll.
  const [topDayIndex, setTopDayIndex] = useState(-1);
  const [dayLabels, setDayLabels] = useState<string[]>([]);

  // UI-thread mirrors of the measured heights + section offsets so the sticky
  // reaction can read them off the worklet (React state isn't readable from a
  // worklet). `sectionOffsetsSv` holds each section's start offset relative to
  // the first section (see computeSectionStartOffsets).
  const chartBlockHeightSv = useSharedValue(INITIAL_CHART_BLOCK_HEIGHT);
  const listHeaderHeightSv = useSharedValue(0);
  const sectionOffsetsSv = useSharedValue<number[]>([]);

  // Geometry arrives only when the sections / measured heights change (never per
  // frame): mirror the offsets into the shared value for the worklet and keep
  // the labels in JS to map the resolved index back to its day label.
  const handleSectionGeometryChange = useCallback(
    (geometry: TraderTradesSectionGeometry) => {
      setDayLabels(geometry.dayLabels);
      sectionOffsetsSv.value = geometry.sectionOffsets;
    },
    [sectionOffsetsSv],
  );

  // Label shown by the floating sticky (and hidden in-list to avoid a duplicate).
  // Guarded with `?? null` so a stale index from a previous section set (e.g.
  // mid pull-to-refresh) never indexes past the new labels.
  const stickyTopDayLabel =
    topDayIndex >= 0 ? (dayLabels[topDayIndex] ?? null) : null;

  const handleTitleSectionLayout = useCallback(
    (event: LayoutChangeEvent) => {
      // Ceil to avoid a sub-pixel under-measure that would fire the compact
      // header / pin the chart a hair before the token row is fully gone.
      setTitleSectionHeight(Math.ceil(event.nativeEvent.layout.height));
    },
    [setTitleSectionHeight],
  );

  const handleChartBlockLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const height = Math.ceil(event.nativeEvent.layout.height);
      if (height > 0) {
        setChartBlockHeight(height);
        chartBlockHeightSv.value = height;
      }
    },
    [chartBlockHeightSv],
  );

  // Total list-header height (token row + chart spacer + PnL card). The first
  // in-list section header sits directly below this, so it's the basis for the
  // sticky-header handoff threshold.
  const handleListHeaderLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const height = Math.ceil(event.nativeEvent.layout.height);
      if (height > 0) {
        listHeaderHeightSv.value = height;
      }
    },
    [listHeaderHeightSv],
  );

  // Visual offset that also follows pull-to-refresh overscroll: at scrollY < 0
  // the chart moves DOWN with the bounce instead of freezing. Math is inlined
  // here (not imported) because Reanimated does not auto-bundle sibling worklet
  // helpers called from inside another worklet.
  const pinnedChartStyle = useAnimatedStyle(() => {
    const titleHeight = titleSectionHeightSv.value;
    const scroll = scrollYShared.value;
    const clamped = scroll < titleHeight ? scroll : titleHeight;
    return { transform: [{ translateY: titleHeight - clamped }] };
  });

  useAnimatedReaction(
    () => {
      const titleHeight = titleSectionHeightSv.value;
      return titleHeight > 0 && scrollYShared.value >= titleHeight;
    },
    (elevated, previous) => {
      if (elevated !== previous) {
        scheduleOnRN(setIsPinnedChartElevated, elevated);
      }
    },
  );

  // Resolve the floating sticky's day index from scroll offset on the UI thread.
  // The probe is the chart's bottom edge in content space, relative to the first
  // section (`scrollY + chartHeight - listHeaderHeight`): while negative the
  // first in-list header is still visible below the chart (sticky hidden, index
  // -1); otherwise the active section is the last one whose start offset is at or
  // before the probe. Only crossing to JS on an index CHANGE keeps this off the
  // per-frame React path (the screen previously regressed FPS from per-frame JS
  // state). Math is inlined (not imported) because Reanimated does not
  // auto-bundle sibling worklet helpers called from inside another worklet.
  useAnimatedReaction(
    () => {
      const headerHeight = listHeaderHeightSv.value;
      const chartHeight = chartBlockHeightSv.value;
      const offsets = sectionOffsetsSv.value;
      if (headerHeight <= 0 || chartHeight <= 0) {
        return -1;
      }
      const probe = scrollYShared.value + chartHeight - headerHeight;
      if (probe < 0) {
        return -1;
      }
      let index = -1;
      for (let i = 0; i < offsets.length; i++) {
        if (offsets[i] <= probe) {
          index = i;
        } else {
          break;
        }
      }
      return index;
    },
    (index, previous) => {
      if (index !== previous) {
        scheduleOnRN(setTopDayIndex, index);
      }
    },
  );

  // Flagged positions stay on the history screen with Buy and Trade hidden.
  let copyTradeAction: ReactNode;
  if (isFlaggedPosition) {
    copyTradeAction = null;
  } else if (isPerp && displayPosition) {
    copyTradeAction = (
      <PerpsTradeButton
        symbol={displayPosition.tokenSymbol}
        onTrade={handlePerpTrade}
        testID={TraderPositionViewSelectorsIDs.TRADE_BUTTON}
      />
    );
  } else {
    copyTradeAction = (
      <TraderPositionBuyCta
        position={displayPosition ?? null}
        traderAddress={traderAddress}
        marketCap={typeof marketCap === 'number' ? marketCap : undefined}
        tokenPriceFiat={
          typeof currentPrice === 'number' ? currentPrice : undefined
        }
        source={quickBuySource}
        originalEntryPoint={quickBuyOriginalEntryPoint}
        isTraderPositionClosed={isClosed}
        onBuyCtaClicked={handleBuyCtaClicked}
        postTradeShare={isSocialV1 === true}
        requireSocialProfile={hasSocialV1Access}
        buyButtonTestID={TraderPositionViewSelectorsIDs.BUY_BUTTON}
      />
    );
  }

  const loadedPositionContent = (
    <>
      {/* Scroll-linked pinned-chart layout. The trades list owns the page
          scroll: its header carries the token info row (scrolls behind the
          nav), a spacer reserving the pinned chart's height, and the PnL
          card. The chart + time selector live in an absolutely-positioned
          overlay that translates up and pins below the nav. */}
      <PullToRefresh
        refreshing={isRefreshing}
        onRefresh={handleRefresh}
        isActive={isFocused}
        scrollY={scrollYShared}
      >
        {({ scrollProps, refreshControl, renderScrollComponent }) => (
          <View collapsable={false} style={tw.style('flex-1')}>
            <TraderTradesSection
              ref={tradesListRef}
              trades={allTrades}
              tradeActions={tradeActions}
              traderImageUrl={traderImageUrl}
              traderAddress={traderAddress}
              traderProfileId={authorProfileId}
              onTradePress={
                chartAssetId || isPerp ? handleTradePress : undefined
              }
              emphasizedTradeId={emphasizedTradeId}
              onScroll={onScroll}
              onSectionGeometryChange={handleSectionGeometryChange}
              stickyDayLabel={stickyTopDayLabel}
              listHeaderComponent={
                // Measured as a whole (token row + spacer + PnL card) to derive
                // the sticky-header handoff threshold.
                <View onLayout={handleListHeaderLayout}>
                  <View
                    testID={TraderPositionViewSelectorsIDs.TOKEN_INFO_ROW}
                    onLayout={handleTitleSectionLayout}
                  >
                    <TraderTokenInfoRow
                      symbol={symbol}
                      position={displayPosition}
                      marketCap={marketCap}
                      currentPrice={displayCurrentPrice}
                      pricePercentChange={displayPercentChange}
                      activeTimePeriodLabel={periodLabel}
                      onCopyTokenAddress={handleCopyTokenAddress}
                      copyTokenAddressTestID={
                        TraderPositionViewSelectorsIDs.COPY_TOKEN_ADDRESS_BUTTON
                      }
                    />
                  </View>
                  {/* Reserves the pinned chart overlay's footprint so the PnL
                      card and trades begin below the chart at rest. */}
                  <View style={{ height: chartBlockHeight }} />
                  <TraderPositionPnLCard
                    isClosed={isClosed}
                    positionValue={positionValue}
                    pnlValue={pnlValue}
                    pnlPercent={pnlPercent}
                    isPnlPositive={isPnlPositive}
                  />
                </View>
              }
              scrollProps={scrollProps}
              renderScrollComponent={renderScrollComponent}
              refreshControl={refreshControl}
            />

            <Animated.View
              testID={TraderPositionViewSelectorsIDs.PINNED_CHART_OVERLAY}
              pointerEvents="box-none"
              style={[
                tw.style(
                  'absolute inset-x-0 top-0',
                  // Raise above the scrolling list only once the chart is pinned,
                  // so the token info row stays fully visible at rest.
                  isPinnedChartElevated ? 'z-10' : 'z-0',
                ),
                pinnedChartStyle,
              ]}
            >
              <View
                onLayout={handleChartBlockLayout}
                pointerEvents="box-none"
                style={tw.style('bg-default')}
              >
                <TraderPositionChartSection
                  historicalPrices={historicalPrices}
                  priceDiff={priceDiff}
                  isPricesLoading={isPricesLoading}
                  onChartIndexChange={handleChartIndexChange}
                  trades={allTrades}
                  assetId={chartAssetId}
                  isPerp={isPerp}
                  perpSymbol={displayPosition?.tokenSymbol}
                  selectedCandlePeriod={selectedCandlePeriod}
                  chartType={chartType}
                  activeTimePeriod={activeTimePeriod}
                  shouldAutoRequestTimePeriod={isTimePeriodAutoSelected}
                  onScrubPercentChange={setScrubPercent}
                  focusRequest={focusRequest}
                  onRequestTimePeriod={handleRequestFocusTimePeriod}
                  onRequestCandlePeriod={handleRequestFocusCandlePeriod}
                  onPerpMetricsChange={setPerpMetrics}
                  onTradeMarkerPress={
                    chartAssetId || isPerp ? handleMarkerPress : undefined
                  }
                  onSupportsChartTypeChange={setIsAdvancedChartActive}
                />
                <Box
                  flexDirection={BoxFlexDirection.Row}
                  alignItems={BoxAlignItems.Center}
                  className="pr-4"
                >
                  <Box className="min-w-0 flex-1">
                    {isPerp ? (
                      <CandlePeriodSelector
                        selectedPeriod={selectedCandlePeriod}
                        onPeriodChange={setSelectedCandlePeriod}
                        onMorePress={() => setIsMoreCandlePeriodsVisible(true)}
                        twClassName="px-4 pt-3 pb-3"
                      />
                    ) : (
                      <TraderTimePeriodSelector
                        timePeriods={timePeriods}
                        activeTimePeriod={activeTimePeriod}
                        onSelectPeriod={setActiveTimePeriod}
                      />
                    )}
                  </Box>
                  {/* Chart-type toggle only applies while AdvancedChart is
                  the active surface (it honors chartType). Hide it on
                  unsupported spot and whenever either advanced chart
                  falls back to the price-only TraderPriceChart. */}
                  {(chartAssetId || isPerp) && isAdvancedChartActive && (
                    <ChartTypeToggle
                      chartType={chartType}
                      onChartTypeSelect={setChartType}
                    />
                  )}
                </Box>
              </View>

              {stickyTopDayLabel ? (
                <View pointerEvents="none">
                  <Box
                    className="bg-default px-4 pt-3"
                    testID={TraderPositionViewSelectorsIDs.STICKY_DAY_HEADER}
                  >
                    <Box className="self-start pb-2">
                      <Text
                        variant={TextVariant.BodyMd}
                        fontWeight={FontWeight.Bold}
                        color={TextColor.TextDefault}
                      >
                        {stickyTopDayLabel}
                      </Text>
                    </Box>
                    <Box className="h-px bg-muted" />
                  </Box>
                </View>
              ) : null}
            </Animated.View>
          </View>
        )}
      </PullToRefresh>

      {copyTradeAction}
    </>
  );

  return (
    // The top edge is deliberately off: a native SafeAreaView top padding is
    // recalculated as the view is attached, which lands after this screen's
    // `slide_from_right` push and visibly drops the header into place. The top
    // inset is applied in JS below instead, off the already resolved provider.
    <SafeAreaView
      edges={['bottom', 'left', 'right']}
      style={tw.style('flex-1 bg-default')}
      testID={TraderPositionViewSelectorsIDs.CONTAINER}
    >
      {/* The inset sits on this wrapper rather than on the headers themselves so
          both branches share one value — swapping between the loading/failed
          header and the loaded one must not move the back button. */}
      <Box style={{ paddingTop: insets.top }}>
        {/* Loading and failed both render the plain (non-collapsing) header:
            there is no scrollable content behind it to drive the animation. */}
        {isInitialLoading || hasFailed ? (
          <TraderPositionHeader
            traderName={traderName}
            traderImageUrl={traderImageUrl}
            traderAddress={traderAddress}
            traderProfileId={authorProfileId}
            isTraderVerified={isTraderVerified}
            onBack={handleBack}
            onTraderPress={handleTraderPress}
            onShare={
              effectivePositionId && !isOwnershipPending
                ? handleSharePosition
                : undefined
            }
            isSharing={isSharing}
            backButtonTestID={TraderPositionViewSelectorsIDs.BACK_BUTTON}
            shareButtonTestID={TraderPositionViewSelectorsIDs.SHARE_BUTTON}
            traderNameTestID={TraderPositionViewSelectorsIDs.TRADER_NAME_LINK}
          />
        ) : (
          <TraderPositionAnimatedHeader
            scrollY={scrollYShared}
            titleSectionHeight={titleSectionHeightSv}
            traderName={traderName}
            traderImageUrl={traderImageUrl}
            traderAddress={traderAddress}
            traderProfileId={authorProfileId}
            isTraderVerified={isTraderVerified}
            symbol={symbol}
            pricePercentChange={displayPercentChange}
            activeTimePeriodLabel={periodLabel}
            perpDirection={perpDirection}
            perpLeverage={displayPosition?.perpLeverage}
            onBack={handleBack}
            onTraderPress={handleTraderPress}
            onShare={
              effectivePositionId && !isOwnershipPending
                ? handleSharePosition
                : undefined
            }
            isSharing={isSharing}
          />
        )}
      </Box>

      {isInitialLoading ? (
        <TraderPositionSkeleton />
      ) : hasFailed ? (
        <TraderPositionFallback
          traderId={authorProfileId}
          traderName={traderName}
        />
      ) : isPerp ? (
        <PerpsStreamProvider>
          {loadedPositionContent}
          <CandlePeriodBottomSheet
            isVisible={isMoreCandlePeriodsVisible}
            onClose={() => setIsMoreCandlePeriodsVisible(false)}
            selectedPeriod={selectedCandlePeriod}
            selectedDuration={TimeDuration.YearToDate}
            onPeriodChange={setSelectedCandlePeriod}
            showAllPeriods
          />
        </PerpsStreamProvider>
      ) : (
        loadedPositionContent
      )}
    </SafeAreaView>
  );
};

export default TraderPositionView;
