import React, { useCallback, useMemo } from 'react';
import { View, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Box } from '@metamask/design-system-react-native';
import AdvancedChart from '../../Charts/AdvancedChart/AdvancedChart';
import { ChartType } from '../../Charts/AdvancedChart/AdvancedChart.types';
import TimeRangeSelector from '../../Charts/AdvancedChart/TimeRangeSelector';
import IndicatorBar from '../../Charts/AdvancedChart/IndicatorBar';
import IntervalBar from '../../Charts/AdvancedChart/IntervalBar';
import LinePriceChart, {
  type PriceChartAvatarMarkers,
} from '../PriceChart/PriceChart';
import { useFollowingTokenCandleAvatarMarkers } from '../../Charts/socialMarkers';
import type { CandleAvatarMarkerEntry } from '../../Charts/socialMarkers/mapFollowingPositionsToCandleAvatarMarkers';
import Routes from '../../../../constants/navigation/Routes';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import { ImpactMoment, playImpact } from '../../../../util/haptics';
import { SocialEvent } from '../../../Views/SocialLeaderboard/analytics/socialEvents';
import { useSocialScreenAnalytics } from '../../../Views/SocialLeaderboard/analytics/useSocialV1Analytics';
import NoDataOverlay from '../NoDataOverlay/NoDataOverlay';
import type { TimePeriod } from '../../../../components/hooks/useTokenHistoricalPrices';
import {
  LINE_CHART_TIME_RANGES,
  TIME_PERIOD_MS,
} from './tokenOverviewChart.constants';
import { usePriceChartContext } from './Price.context';

export const PRICE_CHART_INDICATOR_BAR_SPACER_TEST_ID =
  'price-chart-indicator-bar-spacer';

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
    assetId,
    chartHeight,
    chartLoading,
    chartPresets,
    chartType,
    chartWebViewSessionKey,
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

  // Followed-trader avatar markers (ASSETS-4102), drawn on both the line and
  // candlestick charts. Gated inside the hook on the Chart Social Markers flag
  // + Social access.
  const {
    markers: avatarMarkers,
    avatars: avatarImages,
    byId: avatarMarkerLookup,
  } = useFollowingTokenCandleAvatarMarkers(assetId);

  // One view per focus once markers are drawn. Losing every marker (e.g. a
  // range with no trades) ends the activation, so the next markers fire again.
  const markerCount = avatarMarkers.length;
  const markerAnalyticsProperties = useMemo(
    () => ({
      chart_type:
        chartType === ChartType.Candles
          ? ('candlestick' as const)
          : ('line' as const),
      chart_timeframe: timeRange,
      marker_count: markerCount,
    }),
    [chartType, timeRange, markerCount],
  );
  const trackMarkerInteraction = useSocialScreenAnalytics(
    SocialEvent.Screen.TOKEN_DETAILS_CHART,
    {
      source: SocialEvent.Source.TOKEN_DETAILS_CHART,
      outcome: SocialEvent.Outcome.CONTENT,
      properties: markerAnalyticsProperties,
      isActive: markerCount > 0,
    },
  );

  // A marker tap sends the ids of every trade on that candle. Open the markers
  // sheet listing them. The hook only yields markers when that route is
  // registered (same gate: selectIsChartSocialMarkersAvailable).
  const navigation = useNavigation<AppNavigationProp>();
  const handleAvatarMarkerPress = useCallback(
    (ids: string[]) => {
      const entries = ids
        .map((id) => avatarMarkerLookup[id])
        .filter((entry): entry is CandleAvatarMarkerEntry => Boolean(entry));
      if (!entries.length) return;
      playImpact(ImpactMoment.SecondaryCTA).catch(() => undefined);
      trackMarkerInteraction(SocialEvent.Interaction.TAP, {
        marker_count: entries.length,
      });
      navigation.navigate(Routes.SOCIAL.CHART_MARKERS_SHEET, { entries });
    },
    [avatarMarkerLookup, navigation, trackMarkerInteraction],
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
        <View
          testID="advanced-chart-touch-container"
          style={[styles.chartContainer, { height: chartHeight }]}
        >
          {Platform.OS === 'ios' && (
            <View style={styles.edgeOverlay} pointerEvents="box-only" />
          )}
          <AdvancedChart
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
            onChartLayoutSettled={
              isTechnicalIndicatorsEnabled
                ? handleAdvancedChartLayoutSettled
                : undefined
            }
            onError={handleAdvancedChartError}
            onInitFailed={handleAdvancedChartInitFailed}
            lineColorOverride={initialAmbientColor}
            successColorOverride={ambientSuccessGreen}
            errorColorOverride={ambientErrorRed}
            legendMode={legendMode}
          />
        </View>
      </Box>

      {/* ── Bottom chrome ──────────────────────────────────────────────── */}
      <BottomChrome uniformSpacing={uniformSpacing} isGlass={isGlass} />
    </>
  );
};
