import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { View, Platform } from 'react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { useNavigation } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import { selectBasicFunctionalityEnabled } from '../../../../selectors/settings';
import { Box } from '@metamask/design-system-react-native';
import AdvancedChart from '../../Charts/AdvancedChart/AdvancedChart';
import {
  ChartType,
  type AvatarMarker,
  type ChartLayoutSettledPayload,
} from '../../Charts/AdvancedChart/AdvancedChart.types';
import TimeRangeSelector from '../../Charts/AdvancedChart/TimeRangeSelector';
import IndicatorBar from '../../Charts/AdvancedChart/IndicatorBar';
import IntervalBar from '../../Charts/AdvancedChart/IntervalBar';
import LinePriceChart, {
  type PriceChartAvatarMarkers,
} from '../PriceChart/PriceChart';
import { useFollowingTokenCandleAvatarMarkers } from '../../Charts/socialMarkers';
import {
  buildMarkerTappedProperties,
  type ChartSocialMarkersChartContext,
} from '../../Charts/socialMarkers/analytics/chartSocialMarkersEvents';
import { useChartSocialMarkersViewed } from '../../Charts/socialMarkers/analytics/useChartSocialMarkersViewed';
import type { CandleAvatarMarkerEntry } from '../../Charts/socialMarkers/mapFollowingPositionsToCandleAvatarMarkers';
import Routes from '../../../../constants/navigation/Routes';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import { useAnalytics } from '../../../hooks/useAnalytics/useAnalytics';
import { ImpactMoment, playImpact } from '../../../../util/haptics';
import NoDataOverlay from '../NoDataOverlay/NoDataOverlay';
import type { TimePeriod } from '../../../../components/hooks/useTokenHistoricalPrices';
import {
  LINE_CHART_TIME_RANGES,
  TIME_PERIOD_MS,
} from './tokenOverviewChart.constants';
import { usePriceChartContext } from './Price.context';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { useChartSettings } from './ChartSettings/ChartSettingsContext';

/**
 * Outline that previews the new chart height while the Chart height slider
 * is dragged in `outline` resize mode. Drawn over the chart and the content
 * below it; hidden otherwise.
 */
const CHART_HEIGHT_OUTLINE_CLASSES =
  'absolute top-0 left-0 right-0 z-20 rounded-lg border-2 border-dashed border-primary-default bg-primary-muted';

type ChartSettingsValue = NonNullable<ReturnType<typeof useChartSettings>>;

/**
 * Advanced chart container whose height follows Chart settings (UI thread),
 * plus the outline-mode preview.
 */
const ResizableChartContainer = ({
  settings,
  style,
  children,
}: {
  settings: ChartSettingsValue;
  style: React.ComponentProps<typeof View>['style'];
  children: React.ReactNode;
}) => {
  const tw = useTailwind();
  const { chartHeight, outlineHeight, outlineOpacity } = settings;
  const heightStyle = useAnimatedStyle(() => ({ height: chartHeight.value }));
  const outlineStyle = useAnimatedStyle(() => ({
    height: outlineHeight.value,
    opacity: outlineOpacity.value,
  }));
  return (
    <View>
      <Animated.View
        testID="advanced-chart-touch-container"
        style={[style, heightStyle]}
      >
        {children}
      </Animated.View>
      <Animated.View
        pointerEvents="none"
        style={[tw.style(CHART_HEIGHT_OUTLINE_CLASSES), outlineStyle]}
      />
    </View>
  );
};

/**
 * Resizable container inside a `ChartSettingsProvider` (Token Details);
 * otherwise a plain container with a fixed height.
 */
const ChartContainer = ({
  style,
  chartHeight,
  children,
}: {
  style: React.ComponentProps<typeof View>['style'];
  chartHeight: number;
  children: React.ReactNode;
}) => {
  const settings = useChartSettings();
  return settings ? (
    <ResizableChartContainer settings={settings} style={style}>
      {children}
    </ResizableChartContainer>
  ) : (
    <View
      testID="advanced-chart-touch-container"
      style={[style, { height: chartHeight }]}
    >
      {children}
    </View>
  );
};

const NO_MARKERS: AvatarMarker[] = [];

export const PRICE_CHART_INDICATOR_BAR_SPACER_TEST_ID =
  'price-chart-indicator-bar-spacer';

export const PRICE_CHART_BASIC_FUNCTIONALITY_OFF_TEST_ID =
  'price-chart-basic-functionality-off';

/** Interval selector in line mode, granularity selector in candle mode. */
const IntervalBarRow = () => {
  const {
    chartType,
    displayInterval,
    handleChartTypeSelect,
    handleInlineIntervalSelect,
    handleLineTimeRangeSelect,
    isLineMode,
    styles,
    timeRange,
  } = usePriceChartContext();

  return (
    <View style={styles.intervalBarContainer}>
      <View style={styles.timeRangeSelectorWrap}>
        <Box className="w-full">
          <IntervalBar
            intervals={isLineMode ? LINE_CHART_TIME_RANGES : undefined}
            selectedInterval={isLineMode ? timeRange : displayInterval}
            onIntervalSelect={
              isLineMode
                ? handleLineTimeRangeSelect
                : handleInlineIntervalSelect
            }
            chartType={chartType}
            onChartTypeSelect={handleChartTypeSelect}
          />
        </Box>
      </View>
    </View>
  );
};

/**
 * Below-chart controls: the time-range selector when technical indicators are
 * off, the indicator bar when they are on, and height-matched spacers so
 * switching modes never shifts the content underneath.
 *
 * With `uniformSpacing`, the spacers collapse to a fixed 16px and the
 * indicator bar keeps 16px below it, so content underneath can shift when
 * switching modes.
 */
const BottomChrome = ({
  uniformSpacing = false,
  isGlass = false,
}: PriceChartSectionProps) => {
  const {
    activeIndicators,
    chartType,
    handleIndicatorToggle,
    handleLineTimeRangeSelect,
    handleMAPress,
    handleTimeRangeSelect,
    initialAmbientColor,
    isLineMode,
    isTechnicalIndicatorsEnabled,
    maLabel,
    showCandleEmptyState,
    styles,
    timeRange,
    toggleChartType,
  } = usePriceChartContext();
  const chartSettings = useChartSettings();

  const indicatorBarSpacing = uniformSpacing ? 'mt-4 mb-4' : 'mt-4 mb-6';

  if (
    uniformSpacing &&
    isTechnicalIndicatorsEnabled &&
    (isLineMode || showCandleEmptyState)
  ) {
    return <Box className="pb-4" />;
  }

  if (isLineMode) {
    if (isTechnicalIndicatorsEnabled) {
      // Match the IndicatorBar height so switching modes doesn't shift buttons
      return (
        <Box
          testID={PRICE_CHART_INDICATOR_BAR_SPACER_TEST_ID}
          className="mb-6 mt-4 w-full"
          style={styles.indicatorBarSpacer}
        />
      );
    }
    return (
      <View style={styles.timeRangeContainer}>
        <View style={styles.timeRangeSelectorWrap}>
          <TimeRangeSelector
            selected={timeRange}
            onSelect={handleLineTimeRangeSelect}
            chartType={chartType}
            onChartTypeToggle={toggleChartType}
            selectedColor={initialAmbientColor}
          />
        </View>
      </View>
    );
  }

  if (showCandleEmptyState && isTechnicalIndicatorsEnabled) {
    // Match the IndicatorBar height so switching modes doesn't shift buttons
    return (
      <Box
        testID={PRICE_CHART_INDICATOR_BAR_SPACER_TEST_ID}
        className="mb-6 mt-4 w-full"
        style={styles.indicatorBarSpacer}
      />
    );
  }

  if (isTechnicalIndicatorsEnabled && chartType === ChartType.Candles) {
    return (
      <Box className={`w-full ${indicatorBarSpacing}`}>
        <IndicatorBar
          maLabel={maLabel}
          onMAPress={handleMAPress}
          activeIndicators={activeIndicators}
          onIndicatorToggle={handleIndicatorToggle}
          isGlass={isGlass}
          onSettingsPress={chartSettings?.openSheet}
        />
      </Box>
    );
  }

  if (!isTechnicalIndicatorsEnabled) {
    return (
      <View style={styles.timeRangeContainer}>
        <View style={styles.timeRangeSelectorWrap}>
          <TimeRangeSelector
            selected={timeRange}
            onSelect={handleTimeRangeSelect}
            chartType={chartType}
            onChartTypeToggle={toggleChartType}
            selectedColor={initialAmbientColor}
          />
        </View>
      </View>
    );
  }

  return <Box className="pb-4" />;
};

/**
 * The chart itself plus its surrounding chrome. `AdvancedChart` stays mounted
 * even in line mode or the candle empty state so the WebView is not torn down
 * and rebuilt every time the user toggles.
 */
export interface PriceChartSectionProps {
  /**
   * Keep 12px between the interval bar and the chart, and a fixed 16px between
   * the chart chrome and the content below.
   */
  uniformSpacing?: boolean;
  /** Draws the controls under the chart as glass; the screen passes its flag. */
  isGlass?: boolean;
}

export const PriceChartSection = ({
  uniformSpacing = false,
  isGlass = false,
}: PriceChartSectionProps) => {
  const {
    activeIndicators,
    ambientErrorRed,
    ambientSuccessGreen,
    assetChainId,
    assetId,
    chartHeight,
    chartLoading,
    chartPresets,
    chartType,
    chartWebViewSessionKey,
    displayInterval,
    distributedRealtimePrices,
    handleAdvancedChartError,
    handleAdvancedChartInitFailed,
    handleAdvancedChartLayoutSettled,
    handleAdvancedChartSkeletonHidden,
    handleChartInteracted,
    handleChartTradingViewClicked,
    handleCrosshairMove,
    handleLineChartInteraction,
    hasChartBeenRevealed,
    hasInsufficientCoverage,
    indicatorsArray,
    initialAmbientColor,
    isLineMode,
    isLoading,
    isTechnicalIndicatorsEnabled,
    ohlcvData,
    ohlcvPagination,
    ohlcvSeriesKey,
    priceDiff,
    realtimeBar,
    showCandleEmptyState,
    showChartIndicators,
    styles,
    theme,
    timeRange,
    legendMode,
    visibleFromMs,
    visibleToMs,
  } = usePriceChartContext();
  const isChartResizable = Boolean(useChartSettings());

  // Followed-trader avatar markers (ASSETS-4102), drawn on both the line and
  // candlestick charts. Gated inside the hook on the Chart Social Markers flag
  // + Social access.
  const {
    markers: avatarMarkers,
    avatars: avatarImages,
    byId: avatarMarkerLookup,
    isLoading: areAvatarMarkersLoading,
    hasLoadedMarkers,
  } = useFollowingTokenCandleAvatarMarkers(assetId);

  const isBasicFunctionalityEnabled = useSelector(
    selectBasicFunctionalityEnabled,
  );

  // Chart mode + active timeframe selector, as Chart Interacted sends them:
  // candles with the interval bar report the candle interval, every other
  // chart the time range.
  const markerChartContext = useMemo<ChartSocialMarkersChartContext>(
    () =>
      isLineMode
        ? { chart_type: 'line', chart_timeframe: timeRange }
        : isTechnicalIndicatorsEnabled
          ? {
              chart_type: 'candlestick',
              chart_granularity: displayInterval.toLowerCase(),
            }
          : { chart_type: 'candlestick', chart_timeframe: timeRange },
    [isLineMode, isTechnicalIndicatorsEnabled, timeRange, displayInterval],
  );

  // Candles: the bars on screen when the chart first lays out a series.
  // The WebView sends them with CHART_LAYOUT_SETTLED (load and full data
  // loads, never pan or zoom). Only the first one per series is kept: loading
  // older bars on scroll-back also resends the data and settles again.
  const [settledRange, setSettledRange] = useState<{
    seriesKey: string;
    range: ChartLayoutSettledPayload;
  } | null>(null);
  const seriesKeyRef = useRef(ohlcvSeriesKey);
  seriesKeyRef.current = ohlcvSeriesKey;
  const chartLoadingRef = useRef(chartLoading);
  chartLoadingRef.current = chartLoading;
  const handleLayoutSettled = useCallback(
    (payload: ChartLayoutSettledPayload) => {
      handleAdvancedChartLayoutSettled();
      const seriesKey = seriesKeyRef.current;
      // A settle while the next series loads still shows the previous one.
      if (chartLoadingRef.current) return;
      setSettledRange((prev) =>
        prev?.seriesKey === seriesKey ? prev : { seriesKey, range: payload },
      );
    },
    [handleAdvancedChartLayoutSettled],
  );
  const candleSettledRange =
    settledRange?.seriesKey === ohlcvSeriesKey ? settledRange.range : undefined;

  // Chart Social Markers Viewed: trades in the chart's load window vs every
  // trade returned, once per chart type + timeframe (sent with 0 too).
  // Scroll-back and zoom are not tracked.
  // Line: the selected range ending now (PriceChart's x-domain).
  // Candles: the bars on screen at first layout (above), which already
  // reflect an anchored window when one is set. If TradingView can't report
  // them, every loaded bar. An empty candle state shows no markers.
  const isChartReady = isLineMode
    ? !isLoading
    : showCandleEmptyState ||
      (!chartLoading && ohlcvData.length > 0 && Boolean(candleSettledRange));
  const isMarkersViewReady = Boolean(isChartReady) && !areAvatarMarkersLoading;
  const lineRangeMs =
    TIME_PERIOD_MS[timeRange.toLowerCase() as TimePeriod] ?? undefined;
  const firstBarTime = ohlcvData[0]?.time;
  const markersViewWindow = useMemo(() => {
    if (!isMarkersViewReady) return {};
    if (isLineMode) {
      return lineRangeMs === undefined
        ? {}
        : { fromMs: Date.now() - lineRangeMs };
    }
    return {
      fromMs: candleSettledRange?.visibleFromMs ?? firstBarTime,
      toMs: candleSettledRange?.visibleToMs,
    };
  }, [
    isMarkersViewReady,
    isLineMode,
    lineRangeMs,
    candleSettledRange,
    firstBarTime,
  ]);

  // Token keys so the chart events join to Token Details Opened by token:
  // Viewed can be sent before Token Details Opened.
  const markerTokenContext = useMemo(
    () => ({ chain_id: assetChainId, caip19: assetId }),
    [assetChainId, assetId],
  );
  useChartSocialMarkersViewed({
    markers: !isLineMode && showCandleEmptyState ? NO_MARKERS : avatarMarkers,
    totalMarkerCount: avatarMarkers.length,
    hasLoadedMarkers,
    isReady: isMarkersViewReady,
    timeWindow: markersViewWindow,
    context: markerChartContext,
    token: markerTokenContext,
  });

  // A marker tap sends the ids of every trade on that candle. Open the markers
  // sheet listing them. The hook only yields markers when that route is
  // registered (same gate: selectIsChartSocialMarkersAvailable).
  const navigation = useNavigation<AppNavigationProp>();
  const analytics = useAnalytics();
  const handleAvatarMarkerPress = useCallback(
    (ids: string[]) => {
      const entries = ids
        .map((id) => avatarMarkerLookup[id])
        .filter((entry): entry is CandleAvatarMarkerEntry => Boolean(entry));
      if (!entries.length) return;
      playImpact(ImpactMoment.SecondaryCTA).catch(() => undefined);
      analytics.trackEvent(
        analytics
          .createEventBuilder(MetaMetricsEvents.CHART_SOCIAL_MARKERS_INTERACTED)
          .addProperties(
            buildMarkerTappedProperties(
              entries,
              avatarMarkers,
              markerChartContext,
              markerTokenContext,
            ),
          )
          .build(),
      );
      navigation.navigate(Routes.SOCIAL.CHART_MARKERS_SHEET, { entries });
    },
    [
      avatarMarkerLookup,
      avatarMarkers,
      markerChartContext,
      markerTokenContext,
      navigation,
      analytics,
    ],
  );

  const lineAvatarMarkers = useMemo<PriceChartAvatarMarkers | undefined>(
    () =>
      avatarMarkers.length
        ? {
            markers: avatarMarkers,
            avatars: avatarImages,
            successColor: ambientSuccessGreen,
            errorColor: ambientErrorRed,
            onPress: handleAvatarMarkerPress,
          }
        : undefined,
    [
      avatarMarkers,
      avatarImages,
      ambientSuccessGreen,
      ambientErrorRed,
      handleAvatarMarkerPress,
    ],
  );

  // The interval bar above the chart already adds 8px of bottom padding.
  let chartMarginTop = 'mt-3 ';
  if (isTechnicalIndicatorsEnabled) {
    chartMarginTop = uniformSpacing ? 'mt-1 ' : '';
  }

  const showVolume = isTechnicalIndicatorsEnabled
    ? chartType === ChartType.Candles && activeIndicators.has('Volume')
    : chartType === ChartType.Candles;

  // With Basic Functionality off, remote flags read as unset and the chart
  // would fall back to its pre-indicators layout. Show the empty state instead
  // of the chart and its controls.
  if (!isBasicFunctionalityEnabled) {
    return (
      <Box
        testID={PRICE_CHART_BASIC_FUNCTIONALITY_OFF_TEST_ID}
        className={`${chartMarginTop}mb-4 w-full`}
        style={{ height: chartHeight }}
      >
        <NoDataOverlay
          chartHeight={chartHeight}
          chartPlaceholderFill={theme.colors.border.muted}
        />
      </Box>
    );
  }

  return (
    <>
      {/* ── IntervalBar (flag ON). Stays visible while the chart skeleton shows. */}
      {isTechnicalIndicatorsEnabled && <IntervalBarRow />}

      {/* ── Chart area ─────────────────────────────────────────────────── */}
      {isLineMode && (
        <Box
          className={`${chartMarginTop}w-full overflow-hidden`}
          style={{ height: chartHeight }}
        >
          <LinePriceChart
            prices={distributedRealtimePrices}
            priceDiff={priceDiff}
            isLoading={isLoading}
            onChartIndexChange={handleLineChartInteraction}
            chartColorOverride={initialAmbientColor ?? undefined}
            hasInsufficientCoverage={hasInsufficientCoverage}
            timePeriodMs={
              TIME_PERIOD_MS[timeRange.toLowerCase() as TimePeriod] ?? undefined
            }
            avatarMarkers={lineAvatarMarkers}
          />
        </Box>
      )}

      {/* ── Candle empty state (no OHLCV data / chart error / init failed) ── */}
      {showCandleEmptyState && (
        <Box
          className={`${chartMarginTop}w-full`}
          style={{ height: chartHeight }}
        >
          <NoDataOverlay
            chartHeight={chartHeight}
            chartPlaceholderFill={theme.colors.border.muted}
          />
        </Box>
      )}

      {/* Keep AdvancedChart mounted but hidden in line mode or candle empty state */}
      <Box
        className={`${chartMarginTop}w-full`}
        style={
          isLineMode || showCandleEmptyState
            ? styles.hiddenChartContainer
            : undefined
        }
      >
        <ChartContainer style={styles.chartContainer} chartHeight={chartHeight}>
          {Platform.OS === 'ios' && (
            <View style={styles.edgeOverlay} pointerEvents="box-only" />
          )}
          <AdvancedChart
            fillParent={isChartResizable}
            ohlcvData={ohlcvData}
            ohlcvSeriesKey={ohlcvSeriesKey}
            webViewInstanceKey={
              isTechnicalIndicatorsEnabled ? chartWebViewSessionKey : undefined
            }
            realtimeBar={realtimeBar}
            height={chartHeight}
            showVolume={showVolume}
            volumeOverlay
            chartType={chartType}
            // Passed in line mode too: the hidden chart keeps its faces laid
            // out, so switching back to candles doesn't rebuild them mid-layout.
            avatarMarkers={avatarMarkers}
            avatarImages={avatarImages}
            onAvatarMarkerPress={handleAvatarMarkerPress}
            indicators={showChartIndicators ? indicatorsArray : []}
            subPaneHeightRatio={chartPresets.subPaneHeightRatio}
            useSubscriptPriceFormat={chartPresets.useSubscriptPriceFormat}
            isLoading={
              isTechnicalIndicatorsEnabled
                ? !hasChartBeenRevealed && chartLoading
                : chartLoading
            }
            skeletonVariant="candles"
            ohlcvPagination={ohlcvPagination}
            visibleFromMs={visibleFromMs}
            visibleToMs={visibleToMs}
            onCrosshairMove={handleCrosshairMove}
            onChartInteracted={handleChartInteracted}
            onChartTradingViewClicked={handleChartTradingViewClicked}
            onSkeletonHidden={handleAdvancedChartSkeletonHidden}
            onChartLayoutSettled={handleLayoutSettled}
            onError={handleAdvancedChartError}
            onInitFailed={handleAdvancedChartInitFailed}
            lineColorOverride={initialAmbientColor}
            successColorOverride={ambientSuccessGreen}
            errorColorOverride={ambientErrorRed}
            legendMode={legendMode}
          />
        </ChartContainer>
      </Box>

      {/* ── Bottom chrome ──────────────────────────────────────────────── */}
      <BottomChrome uniformSpacing={uniformSpacing} isGlass={isGlass} />
    </>
  );
};
