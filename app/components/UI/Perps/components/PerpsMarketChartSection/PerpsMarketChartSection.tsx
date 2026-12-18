import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  ButtonIcon,
  ButtonIconSize,
  ButtonIconVariant,
  FilterButtonVariant,
  IconName,
  TextVariant,
} from '@metamask/design-system-react-native';
import {
  CandlePeriod,
  TimeDuration,
  getPerpsDisplaySymbol,
  type PerpsProviderType,
} from '@metamask/perps-controller';
import {
  PERPS_EVENT_PROPERTY,
  PERPS_EVENT_VALUE,
} from '@metamask/perps-controller/constants';
import { AnimationDuration } from '@metamask/design-tokens';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useSelector } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import { Platform, View, type LayoutChangeEvent } from 'react-native';
import { strings } from '../../../../../../locales/i18n';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import Routes from '../../../../../constants/navigation/Routes';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import { selectPerpsPriceAlertsEnabledFlag } from '../../selectors/featureFlags';
import ChartCandleSkeleton from '../../../Charts/ChartCandleSkeleton';
import { useHaptics } from '../../../../../util/haptics';
import ComponentErrorBoundary from '../../../ComponentErrorBoundary';
import { usePerpsMarketData } from '../../hooks';
import type { PerpsMarketDetailSectionState } from '../../hooks/usePerpsMarketDetailSession';
import { usePerpsProChartExpanded } from '../../hooks/usePerpsProChartExpanded';
import { usePerpsVisibleCandleCount } from '../../hooks/usePerpsVisibleCandleCount';
import { usePerpsEventTracking } from '../../hooks/usePerpsEventTracking';
import { useHasExistingPosition } from '../../hooks/useHasExistingPosition';
import { useIsPriceDeviatedAboveThreshold } from '../../hooks/useIsPriceDeviatedAboveThreshold';
import { usePerpsLiveCandles } from '../../hooks/stream/usePerpsLiveCandles';
import { usePerpsLiveOrders } from '../../hooks/stream/usePerpsLiveOrders';
import { getPerpsChartAnalyticsProperties } from '../../utils/chartAnalytics';
import { matchesPerpsProvider } from '../../utils/marketUtils';
import {
  buildChartOverlayLines,
  getChartLimitOrderLines,
} from '../../utils/chartOverlayLines';
import PerpsAdvancedChart from '../PerpsAdvancedChart/PerpsAdvancedChart';
import PerpsChartSlot from '../PerpsChartPortal/PerpsChartSlot';
import { perpsChartPortalStore } from '../PerpsChartPortal/perpsChartPortalStore';
import { usePerpsPersistentChart } from '../PerpsChartPortal/usePerpsPersistentChart';
import { CandlePeriodSelector } from '../../../Charts/CandlePeriodSelector';
import PerpsChartFullscreenModal from '../PerpsChartFullscreenModal/PerpsChartFullscreenModal';
import PerpsOHLCVBar from '../PerpsOHLCVBar';
import PerpsPriceDeviationWarning from '../PerpsPriceDeviationWarning';
import { type OhlcData } from '../TradingViewChart';
import PerpsMarketSummary from '../PerpsMarketSummary';

// Section stays 344px (Figma): 288 chart + 32 nav row + 8 gap + 16 padding.
const CHART_HEIGHT = 288;
// Invisible strip over the chart's left edge. iOS starts its back swipe from
// screen-left, which otherwise steals horizontal chart gestures.
const EDGE_GUARD_STYLE = {
  position: 'absolute',
  left: 0,
  top: 0,
  bottom: 0,
  width: 15,
  zIndex: 10,
} as const;
/**
 * Typed button-clicked labels for the Pro chart collapse/expand analytics
 * (mirrors the local-constant pattern used by e.g. `COMPETITION_BANNER_BUTTON`),
 * since `@metamask/perps-controller` has no dedicated chart collapse/expand
 * interaction value.
 */
const PRO_CHART_BUTTON = {
  COLLAPSE_CHART: 'collapse_chart',
  EXPAND_CHART: 'expand_chart',
} as const;
export interface PerpsMarketChartSectionTestIDs {
  summary: string;
  price: string;
  priceChange: string;
  priceAlertsButton: string;
  toggleButton?: string;
  panel?: string;
  content?: string;
  nav?: string;
  periodSelector: string;
  fullscreenButton: string;
  ohlcv: string;
  skeleton: string;
  priceDeviationWarning: string;
  edgeGuard: string;
}

export interface PerpsMarketChartSectionProps {
  /** Test IDs for the section's elements; owned by the screen using it. */
  testIDs: PerpsMarketChartSectionTestIDs;
  /** Label reported by the chart's error boundary. */
  errorBoundaryLabel: string;
  /**
   * Shows the collapse/expand button (persisted preference). When false the
   * chart is always expanded.
   */
  collapsible?: boolean;
  /** Bump to remount the inline chart (e.g. pull-to-refresh). */
  chartResetKey?: number;
  symbol: string;
  selectedCandlePeriod: CandlePeriod;
  effectiveChartLibrary: string;
  marketContextKey: string;
  /**
   * Readiness identity for this chart, owned by the parent so it matches the
   * key the parent compares resolved states against.
   */
  chartContextKey: string;
  isMarketContextReady: boolean;
  onCandlePeriodChange: (period: CandlePeriod) => void;
  onMorePress: () => void;
  onChartError: (error?: Error | string) => void;
  /**
   * Parent-owned display price (`usePerpsSyncedChartPrice`), same value as
   * the compact header. Shown in the summary and chart current-price line.
   */
  currentPrice: number;
  /** Forwards Advanced Chart latest-bar close into `usePerpsSyncedChartPrice`. */
  onLatestPriceChange?: (price: number | undefined) => void;
  /**
   * Stable backend market identifier (e.g. 'btc-hyperliquid-mainnet'), sourced
   * from `PerpsMarketData.id` in the parent. Used as the perp-alerts API key.
   * Falls back to symbol+provider derivation when absent.
   */
  marketId?: string;
  /** Exchange the market belongs to; scopes candles and market metadata. */
  providerId?: PerpsProviderType;
  onResolvedStateChange?: (
    symbol: string,
    state: PerpsMarketDetailSectionState,
    contextKey: string,
  ) => void;
  onFreshDelivery?: () => void;
  /** Price row layout: Pro's default, or Lite's content-hugging `'large'`. */
  summarySize?: 'prominent' | 'large';
  /** Rendered above the price summary, inside the measured summary area. */
  summaryHeader?: React.ReactNode;
  /**
   * Measured height of the summary area (`summaryHeader` plus the price row),
   * used as the header crossfade threshold.
   */
  onSummaryLayout?: (event: LayoutChangeEvent) => void;
}

/**
 * Price summary + chart section shared by the Lite and Pro market screens.
 */
const PerpsMarketChartSection = ({
  testIDs,
  errorBoundaryLabel,
  collapsible = false,
  chartResetKey = 0,
  symbol,
  providerId,
  selectedCandlePeriod,
  effectiveChartLibrary,
  marketContextKey,
  chartContextKey,
  isMarketContextReady,
  onCandlePeriodChange,
  onMorePress,
  onChartError,
  currentPrice,
  onLatestPriceChange,
  onResolvedStateChange,
  onFreshDelivery,
  marketId: marketIdProp,
  summarySize,
  summaryHeader,
  onSummaryLayout,
}: PerpsMarketChartSectionProps) => {
  const isPersistentChart = usePerpsPersistentChart();
  const persistentResolved = useSyncExternalStore(
    perpsChartPortalStore.subscribe,
    () => perpsChartPortalStore.get().resolved,
  );
  const persistentResetEpoch = useSyncExternalStore(
    perpsChartPortalStore.subscribe,
    () => perpsChartPortalStore.get().resetEpoch,
  );
  const hasPersistentChartCrashed = useSyncExternalStore(
    perpsChartPortalStore.subscribe,
    () => perpsChartPortalStore.get().hasCrashed,
  );
  // Shared by every market; only a reset, another exchange or market context,
  // or an earlier crash (the boundary shows nothing until it remounts) gives a
  // market its own chart.
  const persistentChartKey = `persistent|${persistentResetEpoch}|${providerId ?? ''}|${marketContextKey}|${hasPersistentChartCrashed ? symbol : ''}`;
  const { track } = usePerpsEventTracking();
  const { playSelection } = useHaptics();
  const { isChartExpanded: isChartExpandedPreference, setChartExpanded } =
    usePerpsProChartExpanded();
  const isChartExpanded = collapsible ? isChartExpandedPreference : true;
  const navigation = useNavigation<AppNavigationProp>();
  const isPriceAlertsEnabled = useSelector(selectPerpsPriceAlertsEnabledFlag);
  const { visibleCandleCount, onVisibleCandleCountChange } =
    usePerpsVisibleCandleCount(symbol);
  const [isFullscreenChartVisible, setIsFullscreenChartVisible] =
    useState(false);
  const [inlineViewportRevision, setInlineViewportRevision] = useState(0);
  const [ohlcData, setOhlcData] = useState<OhlcData | null>(null);

  // The Advanced Chart leaves the screen while collapsed, so drop its last
  // reported close. A persistent chart stays parked and keeps reporting the
  // same candle close. Symbol/period resets are owned by
  // `usePerpsSyncedChartPrice` (same as Lite).
  useEffect(() => {
    if (!isChartExpanded) {
      onLatestPriceChange?.(undefined);
    }
  }, [isChartExpanded, onLatestPriceChange]);

  const chartAnalyticsProperties = useMemo(
    () => getPerpsChartAnalyticsProperties(effectiveChartLibrary),
    [effectiveChartLibrary],
  );

  const {
    candleData,
    fetchMoreHistory,
    deliveryRevision = 0,
  } = usePerpsLiveCandles({
    symbol,
    interval: selectedCandlePeriod,
    duration: TimeDuration.YearToDate,
    throttleMs: 1000,
    resetKey: marketContextKey,
    enabled: isMarketContextReady,
    providerId,
  });
  const previousDeliveryRevisionRef = useRef(deliveryRevision);
  useEffect(() => {
    if (
      effectiveChartLibrary !== PERPS_EVENT_VALUE.CHART_LIBRARY.ADVANCED &&
      deliveryRevision > previousDeliveryRevisionRef.current
    ) {
      onFreshDelivery?.();
    }
    previousDeliveryRevisionRef.current = deliveryRevision;
  }, [deliveryRevision, effectiveChartLibrary, onFreshDelivery]);
  useEffect(() => {
    if (!isMarketContextReady) {
      setOhlcData(null);
      setIsFullscreenChartVisible(false);
    }
  }, [isMarketContextReady, marketContextKey]);

  useEffect(() => {
    if (!isChartExpanded) {
      onResolvedStateChange?.(symbol, 'not_applicable', chartContextKey);
      return;
    }
    onResolvedStateChange?.(symbol, 'loading', chartContextKey);
  }, [
    chartContextKey,
    isChartExpanded,
    isMarketContextReady,
    onResolvedStateChange,
    selectedCandlePeriod,
    symbol,
  ]);

  const isExpectedSeries = useCallback(
    (resolvedSeriesKey: string) => {
      const expectedSeriesKey = `${symbol}|${selectedCandlePeriod}`;
      return (
        resolvedSeriesKey === expectedSeriesKey ||
        resolvedSeriesKey.startsWith(`${expectedSeriesKey}|`)
      );
    },
    [selectedCandlePeriod, symbol],
  );
  const reportResolved = useCallback(
    (
      resolvedSeriesKey: string,
      state: Extract<PerpsMarketDetailSectionState, 'content' | 'empty'>,
    ) => {
      if (isExpectedSeries(resolvedSeriesKey)) {
        onResolvedStateChange?.(symbol, state, chartContextKey);
      }
    },
    [chartContextKey, isExpectedSeries, onResolvedStateChange, symbol],
  );
  const handleAdvancedChartResolved = useCallback(
    (
      resolvedSeriesKey: string,
      state: Extract<PerpsMarketDetailSectionState, 'content' | 'empty'>,
    ) => {
      if (isPersistentChart) {
        // The chart reports a series once. Going through the store lets any
        // screen that takes the chart over report it too.
        perpsChartPortalStore.set({
          resolved: {
            chartKey: persistentChartKey,
            seriesKey: resolvedSeriesKey,
            state,
          },
        });
        return;
      }
      reportResolved(resolvedSeriesKey, state);
    },
    [isPersistentChart, persistentChartKey, reportResolved],
  );
  const resolvedByCurrentChart =
    persistentResolved?.chartKey === persistentChartKey
      ? persistentResolved
      : null;
  useEffect(() => {
    if (isPersistentChart && isChartExpanded && resolvedByCurrentChart) {
      reportResolved(
        resolvedByCurrentChart.seriesKey,
        resolvedByCurrentChart.state,
      );
    }
  }, [
    isChartExpanded,
    isPersistentChart,
    reportResolved,
    resolvedByCurrentChart,
  ]);

  // The chart is shared, so a reset on this screen resets it for every screen.
  const previousResetRef = useRef({ inlineViewportRevision, chartResetKey });
  useEffect(() => {
    const previous = previousResetRef.current;
    if (
      previous.inlineViewportRevision === inlineViewportRevision &&
      previous.chartResetKey === chartResetKey
    ) {
      return;
    }
    previousResetRef.current = { inlineViewportRevision, chartResetKey };
    if (isPersistentChart) {
      perpsChartPortalStore.set({
        resetEpoch: perpsChartPortalStore.get().resetEpoch + 1,
      });
    }
  }, [chartResetKey, inlineViewportRevision, isPersistentChart]);
  const { existingPosition } = useHasExistingPosition({
    asset: symbol,
    providerId,
    loadOnMount: true,
  });
  const { orders: liveOrders } = usePerpsLiveOrders({ hideTpSl: true });
  const { marketData } = usePerpsMarketData({ asset: symbol, providerId });
  const {
    isDeviatedAboveThreshold: isTradingHalted,
    isLoading: isLoadingTradingHalted,
  } = useIsPriceDeviatedAboveThreshold(symbol, providerId);

  const limitOrders = useMemo(() => {
    const marketOrders = liveOrders.filter(
      (order) =>
        order.symbol === symbol &&
        matchesPerpsProvider(order.providerId, providerId),
    );
    return getChartLimitOrderLines(marketOrders);
  }, [liveOrders, providerId, symbol]);

  const tpslLines = useMemo(() => {
    const chartPriceStr =
      currentPrice > 0 ? currentPrice.toString() : undefined;

    return buildChartOverlayLines({
      currentPrice: chartPriceStr,
      existingPosition,
      limitOrders,
    });
  }, [currentPrice, existingPosition, limitOrders]);

  const handleToggleChartExpanded = useCallback(
    (expanded: boolean) => {
      playSelection().catch(() => undefined);
      setChartExpanded(expanded);
      track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
        [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
          PERPS_EVENT_VALUE.INTERACTION_TYPE.BUTTON_CLICKED,
        [PERPS_EVENT_PROPERTY.BUTTON_CLICKED]: expanded
          ? PRO_CHART_BUTTON.EXPAND_CHART
          : PRO_CHART_BUTTON.COLLAPSE_CHART,
        [PERPS_EVENT_PROPERTY.ASSET]: symbol,
        ...chartAnalyticsProperties,
      });
    },
    [chartAnalyticsProperties, playSelection, setChartExpanded, symbol, track],
  );

  const handleFullscreenChartOpen = useCallback(() => {
    setIsFullscreenChartVisible(true);
    track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
      [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
        PERPS_EVENT_VALUE.INTERACTION_TYPE.FULL_SCREEN_CHART,
      [PERPS_EVENT_PROPERTY.ASSET]: symbol,
      ...chartAnalyticsProperties,
    });
  }, [chartAnalyticsProperties, symbol, track]);

  const handleFullscreenChartClose = useCallback(() => {
    setIsFullscreenChartVisible(false);
    // The inline WebView remains mounted behind the modal and does not
    // reframe from a count-only prop update. Remount it after closing so both
    // chart libraries initialize from the fullscreen chart's persisted count.
    setInlineViewportRevision((revision) => revision + 1);
  }, []);

  const handlePriceAlertsPress = useCallback(() => {
    // Use the stable backend-issued id from the prop (sourced from PerpsMarketData
    // in the parent); fall back to deriving it from symbol + provider + network.
    // providerId is 'hyperliquid', not 'hyperliquid-mainnet', so we append '-mainnet'.
    const marketId =
      marketIdProp ??
      `${symbol.toLowerCase()}-${providerId ?? marketData?.providerId ?? 'hyperliquid'}-mainnet`;
    // Display symbol strips any provider prefix (e.g. "xyz:BTC" → "BTC")
    const displaySymbol = getPerpsDisplaySymbol(symbol);
    navigation.navigate(Routes.PERPS.PRICE_ALERTS, {
      symbol: displaySymbol,
      ticker: displaySymbol,
      currentPrice,
      currentCurrency: 'usd',
      assetId: symbol,
      mode: 'perps',
      marketId,
      szDecimals: marketData?.szDecimals,
    });
  }, [
    symbol,
    marketIdProp,
    providerId,
    marketData?.providerId,
    marketData?.szDecimals,
    currentPrice,
    navigation,
  ]);

  const handlePersistentChartError = useCallback(() => {
    perpsChartPortalStore.set({ hasCrashed: true, resolved: null });
    onChartError();
  }, [onChartError]);

  const chartSkeleton = (
    <ChartCandleSkeleton height={CHART_HEIGHT} testID={testIDs.skeleton} />
  );
  let chartContent: React.ReactNode = chartSkeleton;
  if (isMarketContextReady) {
    const chart = (
      <PerpsAdvancedChart
        key={
          isPersistentChart
            ? undefined
            : `${symbol}|${providerId ?? ''}|${marketContextKey}|${inlineViewportRevision}|${chartResetKey}`
        }
        persistentWebView={isPersistentChart}
        symbol={symbol}
        providerId={providerId}
        interval={selectedCandlePeriod}
        visibleCandleCount={visibleCandleCount}
        height={CHART_HEIGHT}
        tpslLines={tpslLines}
        positionSize={existingPosition?.size}
        // marketData still holds the previous market until the new fetch lands.
        szDecimals={
          marketData?.name === symbol ? marketData.szDecimals : undefined
        }
        onCrosshairDataChange={setOhlcData}
        onLatestPriceChange={onLatestPriceChange}
        onResolved={handleAdvancedChartResolved}
        onFreshDelivery={onFreshDelivery}
        onError={onChartError}
        onVisibleCandleCountChange={onVisibleCandleCountChange}
        fallbackCandleData={candleData}
        fallbackDeliveryRevision={deliveryRevision}
        fallbackFetchMoreHistory={fetchMoreHistory}
        paginationDuration={TimeDuration.YearToDate}
        showIndicatorBar
        onIndicatorBarLayout={
          isPersistentChart
            ? (extraHeight) => perpsChartPortalStore.set({ extraHeight })
            : undefined
        }
      />
    );
    chartContent = isPersistentChart ? (
      <PerpsChartSlot
        chart={
          // The chart renders outside this screen, so it needs its own boundary.
          <ComponentErrorBoundary
            key={persistentChartKey}
            componentLabel={errorBoundaryLabel}
            onError={handlePersistentChartError}
          >
            {chart}
          </ComponentErrorBoundary>
        }
        height={CHART_HEIGHT}
        isReady={Boolean(
          resolvedByCurrentChart &&
            isExpectedSeries(resolvedByCurrentChart.seriesKey),
        )}
        placeholder={chartSkeleton}
      />
    ) : (
      chart
    );
  }

  return (
    <>
      <View onLayout={onSummaryLayout}>
        {summaryHeader}
        <PerpsMarketSummary
          size={summarySize}
          providerId={providerId ?? marketData?.providerId}
          symbol={symbol}
          currentPrice={currentPrice}
          testID={testIDs.summary}
          testIDPrice={testIDs.price}
          testIDChange={testIDs.priceChange}
          endAccessory={
            <Box
              flexDirection={BoxFlexDirection.Row}
              alignItems={BoxAlignItems.Center}
              gap={2}
            >
              {isPriceAlertsEnabled && (
                <ButtonIcon
                  iconName={IconName.Notification}
                  size={ButtonIconSize.Md}
                  variant={ButtonIconVariant.Filled}
                  onPress={handlePriceAlertsPress}
                  isDisabled={!isMarketContextReady}
                  accessibilityLabel={strings('perps.price_alerts.open')}
                  testID={testIDs.priceAlertsButton}
                />
              )}
              {collapsible && (
                <ButtonIcon
                  iconName={IconName.Candlestick}
                  size={ButtonIconSize.Md}
                  variant={ButtonIconVariant.Filled}
                  onPress={() => handleToggleChartExpanded(!isChartExpanded)}
                  testID={testIDs.toggleButton}
                  accessibilityLabel={strings(
                    isChartExpanded
                      ? 'perps.market_details.collapse_chart'
                      : 'perps.market_details.expand_chart',
                  )}
                  accessibilityState={{ expanded: isChartExpanded }}
                />
              )}
            </Box>
          }
        />
      </View>
      {isChartExpanded ? (
        <Animated.View
          entering={
            collapsible ? FadeIn.duration(AnimationDuration.Fast) : undefined
          }
          exiting={
            collapsible ? FadeOut.duration(AnimationDuration.Fast) : undefined
          }
        >
          <Box testID={testIDs.panel} className="my-2 p-2">
            <Box testID={testIDs.content} className="gap-2">
              <Box
                flexDirection={BoxFlexDirection.Row}
                alignItems={BoxAlignItems.Center}
                className="gap-6"
                testID={testIDs.nav}
              >
                <CandlePeriodSelector
                  selectedPeriod={selectedCandlePeriod}
                  onPeriodChange={onCandlePeriodChange}
                  onMorePress={onMorePress}
                  className="flex-1 py-0"
                  groupClassName="gap-2"
                  filterVariant={FilterButtonVariant.Secondary}
                  periodButtonClassName="h-8 rounded-lg px-1"
                  moreButtonClassName="h-8 rounded-lg px-1"
                  textVariant={TextVariant.BodySm}
                  fillWidth
                  testID={testIDs.periodSelector}
                />
                <ButtonIcon
                  iconName={IconName.Expand}
                  size={ButtonIconSize.Sm}
                  onPress={handleFullscreenChartOpen}
                  isDisabled={!isMarketContextReady}
                  testID={testIDs.fullscreenButton}
                  accessibilityLabel={strings(
                    'perps.market_details.fullscreen_chart',
                  )}
                />
              </Box>
              <ComponentErrorBoundary
                componentLabel={errorBoundaryLabel}
                onError={onChartError}
              >
                <Box className="relative">
                  {Platform.OS === 'ios' && (
                    <View
                      style={EDGE_GUARD_STYLE}
                      pointerEvents="box-only"
                      testID={testIDs.edgeGuard}
                    />
                  )}
                  {isMarketContextReady && ohlcData ? (
                    <Box className="absolute inset-x-0 top-0 z-10">
                      <PerpsOHLCVBar
                        open={ohlcData.open}
                        high={ohlcData.high}
                        low={ohlcData.low}
                        close={ohlcData.close}
                        volume={ohlcData.volume}
                        testID={testIDs.ohlcv}
                      />
                    </Box>
                  ) : null}
                  {chartContent}
                </Box>
              </ComponentErrorBoundary>
            </Box>
          </Box>
        </Animated.View>
      ) : null}
      {isTradingHalted && !isLoadingTradingHalted ? (
        <Box className="mb-4 px-4">
          <PerpsPriceDeviationWarning testID={testIDs.priceDeviationWarning} />
        </Box>
      ) : null}
      {isMarketContextReady && (
        <PerpsChartFullscreenModal
          isVisible={isFullscreenChartVisible}
          candleData={candleData}
          tpslLines={tpslLines}
          selectedInterval={selectedCandlePeriod}
          visibleCandleCount={visibleCandleCount}
          onClose={handleFullscreenChartClose}
          onIntervalChange={onCandlePeriodChange}
          onVisibleCandleCountChange={onVisibleCandleCountChange}
          providerId={providerId}
          symbol={symbol}
          positionSize={existingPosition?.size}
          szDecimals={
            marketData?.name === symbol ? marketData.szDecimals : undefined
          }
          fallbackFetchMoreHistory={fetchMoreHistory}
        />
      )}
    </>
  );
};

export default PerpsMarketChartSection;
