import React, {
  type FC,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { View } from 'react-native';
import type {
  CandlePeriod,
  CandleData,
  TimeDuration,
  PerpsProviderType,
} from '@metamask/perps-controller';
import AdvancedChart from '../../../Charts/AdvancedChart/AdvancedChart';
import {
  ChartType,
  type CrosshairData,
  type PositionLines,
  type PositionLineColors,
  type ChartRangeSettlePayload,
} from '../../../Charts/AdvancedChart/AdvancedChart.types';
import { useTheme } from '../../../../../util/theme';
import type { Colors } from '../../../../../util/theme/models';
import {
  endTrace,
  trace,
  TraceName,
  TraceOperation,
  type TraceValue,
} from '../../../../../util/trace';
import { playImpact, ImpactMoment } from '../../../../../util/haptics';
import IndicatorBar from '../../../Charts/AdvancedChart/IndicatorBar';
import { MAPicker } from '../../../Charts/AdvancedChart/MAPickerSheet';
import { usePerpsChartIndicators } from '../../hooks/usePerpsChartIndicators';
import { usePerpsMarketFills } from '../../hooks/usePerpsMarketFills';
import { getFillMarkers } from '../../utils/fillMarkers';
import { usePerpsAdvancedChartAdapter } from '../../hooks/usePerpsAdvancedChartAdapter';
import TradingViewChart, {
  type OhlcData,
  type TPSLLines,
} from '../TradingViewChart/TradingViewChart';
import { getPerpsVolumeColors } from '../../utils/chartColors';
import {
  DECIMAL_PRECISION_CONFIG,
  PERPS_EVENT_VALUE,
} from '@metamask/perps-controller/constants';
import performance from 'react-native-performance';

export interface PerpsAdvancedChartProps {
  /** Reuse one WebView across markets (see usePerpsAdvancedChartAdapter). */
  persistentWebView?: boolean;
  symbol: string;
  /** Exchange whose candles are shown; default exchange when omitted. */
  providerId?: PerpsProviderType;
  interval: CandlePeriod;
  visibleCandleCount: number;
  height: number;
  tpslLines?: TPSLLines;
  /** Signed position size string; used to derive long/short side for position lines. */
  positionSize?: string;
  /** Hyperliquid size decimals; price precision is derived as 6 - szDecimals. */
  szDecimals?: number | null;
  onCrosshairDataChange?: (data: OhlcData | null) => void;
  onLatestPriceChange?: (price: number | undefined) => void;
  onError?: (error: string) => void;
  onSkeletonHidden?: (payload?: ChartRangeSettlePayload) => void;
  /** Fires when the user pinch-zooms; used to persist visible candle count. */
  onVisibleCandleCountChange?: (count: number) => void;
  /** Fires when the initial chart or its Lightweight fallback has resolved. */
  onResolved?: (seriesKey: string, state: 'content' | 'empty') => void;
  /** Fires after this chart's exact consumer accepts a fresh delivery. */
  onFreshDelivery?: () => void;
  /** Identifies which Perps chart surface is being measured. */
  surface?: PerpsChartSurface;
  /** Fallback candle data for the Lightweight chart if AdvancedChart fails this mount. */
  fallbackCandleData: CandleData | null;
  /** Fresh-delivery revision for the Lightweight fallback consumer. */
  fallbackDeliveryRevision?: number;
  /** Fallback fetch-more-history for the Lightweight chart fallback. */
  fallbackFetchMoreHistory?: () => void;
  /** Duration used for RN-backed older-bar pagination. */
  paginationDuration?: TimeDuration;
  /** Renders the technical indicator bar under the chart (A/B treatment only). */
  showIndicatorBar?: boolean;
  /** Opens the moving-average picker in place instead of navigating (for use inside native modals). */
  inlineMAPicker?: boolean;
  /** Reports the indicator bar height so parents can fit the chart. */
  onIndicatorBarLayout?: (height: number) => void;
}

/**
 * Maps Perps TPSLLines (string-typed) to shared AdvancedChart PositionLines (numeric).
 * Returns undefined if there is no entry price (no open position overlay).
 * Exported for unit testing.
 */
export function mapTpslToPositionLines(
  tpslLines: TPSLLines | undefined,
  positionSize: string | undefined,
): PositionLines | undefined {
  const limitOrders = (tpslLines?.limitOrders ?? [])
    .map((order) => {
      const price = Number.parseFloat(order.price);
      if (!Number.isFinite(price)) {
        return undefined;
      }
      const side: PositionLines['side'] =
        order.side === 'sell' ? 'short' : 'long';
      return {
        price,
        side,
      };
    })
    .filter((order): order is { price: number; side: PositionLines['side'] } =>
      Boolean(order),
    );

  const entry = tpslLines?.entryPrice
    ? Number.parseFloat(tpslLines.entryPrice)
    : undefined;
  const hasFiniteEntry = Number.isFinite(entry);
  if (!hasFiniteEntry && limitOrders.length === 0) {
    return undefined;
  }

  let side: PositionLines['side'] = 'long';
  if (positionSize !== undefined && Number.parseFloat(positionSize) < 0) {
    side = 'short';
  }

  const result: PositionLines = {
    side,
  };

  if (hasFiniteEntry && entry !== undefined) {
    result.entryPrice = entry;

    const takeProfitPrice = tpslLines?.takeProfitPrice
      ? Number.parseFloat(tpslLines.takeProfitPrice)
      : undefined;
    if (Number.isFinite(takeProfitPrice)) {
      result.takeProfitPrice = takeProfitPrice;
    }

    const stopLossPrice = tpslLines?.stopLossPrice
      ? Number.parseFloat(tpslLines.stopLossPrice)
      : undefined;
    if (Number.isFinite(stopLossPrice)) {
      result.stopLossPrice = stopLossPrice;
    }

    const liquidationPrice = tpslLines?.liquidationPrice
      ? Number.parseFloat(tpslLines.liquidationPrice)
      : undefined;
    if (Number.isFinite(liquidationPrice)) {
      result.liquidationPrice = liquidationPrice;
    }
  }

  if (limitOrders.length > 0) {
    result.limitOrders = limitOrders;
  }

  return result;
}

/**
 * Resolves the four position-line colors from the MetaMask theme.
 * Uses the same tokens as the existing Lightweight chart
 * (TradingViewChartTemplate) for visual parity. Exported for unit testing.
 */
export function getPerpsPositionLineColors(colors: Colors): PositionLineColors {
  return {
    currentPrice: colors.text.default,
    entry: colors.text.alternative,
    takeProfit: colors.success.default,
    stopLoss: colors.warning.default,
    liquidation: colors.error.default,
    limitBuy: colors.success.default,
    limitSell: colors.error.default,
  };
}

type PerpsChartTransitionType = 'initial_load' | 'interval_change';
type PerpsChartSurface = 'market_detail' | 'full_screen_chart';

function getPerpsChartVisibilityTrace(
  previousSeriesKey: string | null,
  nextSeriesKey: string,
  surface: PerpsChartSurface,
): {
  name: TraceName;
  op: TraceOperation;
  transition: PerpsChartTransitionType;
} {
  if (previousSeriesKey === null) {
    return {
      name:
        surface === 'full_screen_chart'
          ? TraceName.PerpsChartFullscreenOpen
          : TraceName.PerpsChartFirstCandle,
      op: TraceOperation.PerpsChart,
      transition: 'initial_load',
    };
  }
  const [prevSymbol, prevInterval] = previousSeriesKey.split('|');
  const [nextSymbol, nextInterval] = nextSeriesKey.split('|');
  if (prevSymbol === nextSymbol && prevInterval !== nextInterval) {
    return {
      name: TraceName.PerpsAdvancedChartIntervalVisible,
      op: TraceOperation.PerpsAdvancedChartInterval,
      transition: 'interval_change',
    };
  }
  return {
    name:
      surface === 'full_screen_chart'
        ? TraceName.PerpsChartFullscreenOpen
        : TraceName.PerpsChartFirstCandle,
    op: TraceOperation.PerpsChart,
    transition: 'initial_load',
  };
}

/**
 * Thin adapter component that wraps the shared AdvancedChart for Perps.
 *
 * Handles data conversion (CandleStreamChannel → AdvancedChart props),
 * crosshair → OhlcData mapping, haptic feedback, Sentry traces,
 * position-line mapping, and per-mount fallback to TradingViewChart on error.
 */
const PerpsAdvancedChart: React.FC<PerpsAdvancedChartProps> = ({
  persistentWebView = false,
  symbol,
  providerId,
  interval,
  visibleCandleCount,
  height,
  tpslLines,
  positionSize,
  szDecimals,
  onCrosshairDataChange,
  onLatestPriceChange,
  onError,
  onSkeletonHidden,
  onResolved,
  onFreshDelivery,
  onVisibleCandleCountChange,
  surface = 'market_detail',
  fallbackCandleData,
  fallbackDeliveryRevision = 0,
  fallbackFetchMoreHistory,
  paginationDuration,
  showIndicatorBar = false,
  inlineMAPicker = false,
  onIndicatorBarLayout,
}) => {
  const {
    isEnabled: isIndicatorsEnabled,
    activeIndicators,
    chartIndicators,
    showVolume,
    maLabel,
    toggleIndicator,
    showFills,
    toggleFills,
    openMAPicker,
    selectedMAs,
    setMAs,
    trackMAPickerOpened,
  } = usePerpsChartIndicators(symbol);
  const [isMAPickerOpen, setIsMAPickerOpen] = useState(false);
  const showFillPills = isIndicatorsEnabled && showFills;
  const { fills } = usePerpsMarketFills({
    symbol,
    providerId,
    enabled: showFillPills,
  });
  // B/S pills for the user's fills, shown with the indicators (treatment).
  const tradeMarkers = useMemo(
    () => (showFillPills ? getFillMarkers(fills) : undefined),
    [fills, showFillPills],
  );
  const handleMAPress = (): void => {
    trackMAPickerOpened();
    if (inlineMAPicker) {
      setIsMAPickerOpen(true);
    } else {
      openMAPicker();
    }
  };
  const {
    ohlcvData,
    realtimeBar,
    latestBar,
    ohlcvSeriesKey,
    visibleFromMs,
    visibleToMs,
    isLoading,
    hasCurrentSeriesData = false,
    deliveryRevision,
    hasFreshCurrentSeriesDelivery,
    handleFetchOlderBarsRequest,
    webViewInstanceKey,
  } = usePerpsAdvancedChartAdapter({
    symbol,
    interval,
    visibleCandleCount,
    paginationDuration,
    providerId,
    persistentWebView,
  });

  // Per-mount error fallback: once errored, stay on Lightweight until unmount.
  const [hasFailed, setHasFailed] = useState(false);
  // A persistent chart never unmounts, so each market gets a fresh attempt.
  useEffect(() => {
    if (persistentWebView) {
      setHasFailed(false);
    }
  }, [persistentWebView, symbol, providerId]);
  const reportedResolutionRef = useRef<string | null>(null);
  const reportedFallbackResolutionRef = useRef<string | null>(null);
  const reportedFallbackFreshResolutionRef = useRef<string | null>(null);
  const previousDeliveryRevisionRef = useRef(deliveryRevision);
  const fallbackSeriesKey = `${symbol}|${interval}`;
  const fallbackDeliveryBaselineRef = useRef({
    key: fallbackSeriesKey,
    revision: fallbackDeliveryRevision,
  });
  if (fallbackDeliveryBaselineRef.current.key !== fallbackSeriesKey) {
    fallbackDeliveryBaselineRef.current = {
      key: fallbackSeriesKey,
      revision: fallbackDeliveryRevision,
    };
  }

  useEffect(() => {
    if (!hasFailed && deliveryRevision > previousDeliveryRevisionRef.current) {
      onFreshDelivery?.();
    }
    previousDeliveryRevisionRef.current = deliveryRevision;
  }, [deliveryRevision, hasFailed, onFreshDelivery]);

  const { colors } = useTheme();

  const tpslEntryPrice = tpslLines?.entryPrice;
  const tpslTakeProfitPrice = tpslLines?.takeProfitPrice;
  const tpslStopLossPrice = tpslLines?.stopLossPrice;
  const tpslLiquidationPrice = tpslLines?.liquidationPrice;
  const tpslLimitOrders = tpslLines?.limitOrders;

  const positionLines = useMemo(
    () =>
      mapTpslToPositionLines(
        {
          entryPrice: tpslEntryPrice,
          takeProfitPrice: tpslTakeProfitPrice,
          stopLossPrice: tpslStopLossPrice,
          liquidationPrice: tpslLiquidationPrice,
          limitOrders: tpslLimitOrders,
        },
        positionSize,
      ),
    [
      tpslEntryPrice,
      tpslTakeProfitPrice,
      tpslStopLossPrice,
      tpslLiquidationPrice,
      tpslLimitOrders,
      positionSize,
    ],
  );

  const positionLineColors = useMemo(
    () => getPerpsPositionLineColors(colors),
    [colors],
  );

  // Always a number: turning market-aware precision on later would rebuild the
  // WebView. The real value is forwarded once szDecimals loads.
  const priceDecimals =
    typeof szDecimals === 'number' && Number.isFinite(szDecimals)
      ? Math.max(0, DECIMAL_PRECISION_CONFIG.MaxPriceDecimals - szDecimals)
      : DECIMAL_PRECISION_CONFIG.MaxPriceDecimals;

  const volumeColors = useMemo(() => getPerpsVolumeColors(colors), [colors]);

  useEffect(() => {
    onLatestPriceChange?.(
      latestBar && Number.isFinite(latestBar.close)
        ? latestBar.close
        : undefined,
    );
  }, [latestBar, onLatestPriceChange]);

  // ---- Crosshair + haptics ----

  const prevOhlcRef = useRef<OhlcData | null>(null);

  const handleCrosshairMove = useCallback(
    (data: CrosshairData | null) => {
      if (!data) {
        onCrosshairDataChange?.(null);
        return;
      }
      const ohlc: OhlcData = {
        time: data.time,
        open: String(data.open),
        high: String(data.high),
        low: String(data.low),
        close: String(data.close),
        ...(data.volume !== undefined ? { volume: String(data.volume) } : {}),
      };
      const prev = prevOhlcRef.current;
      if (
        !prev ||
        prev.open !== ohlc.open ||
        prev.high !== ohlc.high ||
        prev.low !== ohlc.low ||
        prev.close !== ohlc.close ||
        prev.volume !== ohlc.volume
      ) {
        playImpact(ImpactMoment.ChartCrosshair);
      }
      prevOhlcRef.current = ohlc;
      onCrosshairDataChange?.(ohlc);
    },
    [onCrosshairDataChange],
  );

  // ---- Sentry traces ----

  const visibilityTraceStartedRef = useRef<string | null>(null);
  const activeVisibilityTraceRef = useRef<{
    seriesKey: string;
    traceName: TraceName;
    startedAt: number;
    transition: PerpsChartTransitionType;
  } | null>(null);
  const settleSignalRef = useRef<{
    seriesKey: string;
    payload?: ChartRangeSettlePayload;
  } | null>(null);

  useEffect(() => {
    const previousSeriesKey = visibilityTraceStartedRef.current;
    if (previousSeriesKey === ohlcvSeriesKey) return;

    // Supersede any open trace for the previous series.
    if (previousSeriesKey !== null) {
      const open = activeVisibilityTraceRef.current;
      if (open?.seriesKey === previousSeriesKey) {
        endTrace({
          name: open.traceName,
          id: previousSeriesKey,
          data: { superseded: true },
        });
        activeVisibilityTraceRef.current = null;
      }
    }

    const { name, op, transition } = getPerpsChartVisibilityTrace(
      previousSeriesKey,
      ohlcvSeriesKey,
      surface,
    );

    visibilityTraceStartedRef.current = ohlcvSeriesKey;
    activeVisibilityTraceRef.current = {
      seriesKey: ohlcvSeriesKey,
      traceName: name,
      startedAt: performance.now(),
      transition,
    };

    trace({
      name,
      op,
      id: ohlcvSeriesKey,
      data: {
        symbol,
        interval: interval as string,
        surface,
        chart_library: PERPS_EVENT_VALUE.CHART_LIBRARY.ADVANCED,
      },
    });
  }, [ohlcvSeriesKey, symbol, interval, surface]);

  useEffect(
    () => () => {
      const open = activeVisibilityTraceRef.current;
      if (open) {
        endTrace({
          name: open.traceName,
          id: open.seriesKey,
          data: { unmounted: true },
        });
        activeVisibilityTraceRef.current = null;
        visibilityTraceStartedRef.current = null;
      }
    },
    [],
  );

  const settleSeries = useCallback(
    (payload?: ChartRangeSettlePayload) => {
      if (isLoading || !hasCurrentSeriesData) return;

      const open = activeVisibilityTraceRef.current;
      if (open) {
        const completedAt = performance.now();
        const totalVisibleMs = completedAt - open.startedAt;
        const data: Record<string, TraceValue> = {
          symbol,
          interval: interval as string,
          surface,
          chart_library: PERPS_EVENT_VALUE.CHART_LIBRARY.ADVANCED,
          transition: open.transition,
          chart_load_latency_ms: totalVisibleMs,
          first_candle_rendered: ohlcvData.length > 0,
          ...(payload
            ? Object.fromEntries(
                Object.entries(payload).filter(
                  ([, v]) =>
                    typeof v === 'number' ||
                    typeof v === 'string' ||
                    typeof v === 'boolean',
                ),
              )
            : {}),
        };
        endTrace({ name: open.traceName, id: open.seriesKey, data });
        activeVisibilityTraceRef.current = null;
      }
      const state = ohlcvData.length > 0 ? 'content' : 'empty';
      const resolutionKey = `${ohlcvSeriesKey}|${state}`;
      if (reportedResolutionRef.current !== resolutionKey) {
        reportedResolutionRef.current = resolutionKey;
        onResolved?.(ohlcvSeriesKey, state);
      }
    },
    [
      isLoading,
      hasCurrentSeriesData,
      symbol,
      interval,
      surface,
      ohlcvData.length,
      ohlcvSeriesKey,
      onResolved,
    ],
  );

  useEffect(() => {
    if (
      !isLoading &&
      hasCurrentSeriesData &&
      hasFreshCurrentSeriesDelivery &&
      ohlcvData.length === 0
    ) {
      settleSeries();
    }
  }, [
    hasFreshCurrentSeriesDelivery,
    hasCurrentSeriesData,
    isLoading,
    ohlcvData.length,
    settleSeries,
  ]);

  const markSeriesSettled = useCallback(
    (payload?: ChartRangeSettlePayload) => {
      const previousSignal = settleSignalRef.current;
      settleSignalRef.current = {
        seriesKey: ohlcvSeriesKey,
        payload:
          payload ??
          (previousSignal?.seriesKey === ohlcvSeriesKey
            ? previousSignal.payload
            : undefined),
      };
      settleSeries(settleSignalRef.current.payload);
    },
    [ohlcvSeriesKey, settleSeries],
  );

  useEffect(() => {
    const settleSignal = settleSignalRef.current;
    if (settleSignal?.seriesKey !== ohlcvSeriesKey) return;
    settleSeries(settleSignal.payload);
  }, [ohlcvSeriesKey, settleSeries]);

  const handleSkeletonHidden = useCallback(
    (payload?: ChartRangeSettlePayload) => {
      markSeriesSettled(payload);
      onSkeletonHidden?.(payload);
    },
    [markSeriesSettled, onSkeletonHidden],
  );

  const handleChartLayoutSettled = useCallback(() => {
    markSeriesSettled();
  }, [markSeriesSettled]);

  // ---- Error fallback ----

  const handleError = useCallback(
    (error: string) => {
      setHasFailed(true);
      const open = activeVisibilityTraceRef.current;
      if (open) {
        endTrace({
          name: open.traceName,
          id: open.seriesKey,
          data: {
            symbol,
            interval: interval as string,
            surface,
            chart_library: PERPS_EVENT_VALUE.CHART_LIBRARY.ADVANCED,
            fallbackToLightweight: true,
            errorMessage: error.slice(0, 200),
          },
        });
        activeVisibilityTraceRef.current = null;
      }
      onError?.(error);
    },
    [symbol, interval, surface, onError],
  );

  useEffect(() => {
    if (
      hasFailed &&
      fallbackCandleData?.symbol === symbol &&
      fallbackCandleData.interval === interval
    ) {
      const state = fallbackCandleData.candles.length > 0 ? 'content' : 'empty';
      const resolutionKey = `${ohlcvSeriesKey}|${state}`;
      if (reportedFallbackResolutionRef.current !== resolutionKey) {
        reportedFallbackResolutionRef.current = resolutionKey;
        onResolved?.(ohlcvSeriesKey, state);
      }
      if (
        fallbackDeliveryRevision >
          fallbackDeliveryBaselineRef.current.revision &&
        reportedFallbackFreshResolutionRef.current !== resolutionKey
      ) {
        reportedFallbackFreshResolutionRef.current = resolutionKey;
        onFreshDelivery?.();
      }
    }
  }, [
    fallbackCandleData,
    fallbackDeliveryRevision,
    hasFailed,
    interval,
    ohlcvSeriesKey,
    onFreshDelivery,
    onResolved,
    symbol,
  ]);

  if (hasFailed) {
    return (
      <TradingViewChart
        candleData={fallbackCandleData}
        height={height}
        visibleCandleCount={visibleCandleCount}
        tpslLines={tpslLines}
        symbol={symbol}
        onNeedMoreHistory={fallbackFetchMoreHistory}
        onOhlcDataChange={onCrosshairDataChange}
        showOverlay={false}
        coloredVolume
        onVisibleCandleCountChange={onVisibleCandleCountChange}
      />
    );
  }

  const chart = (
    <AdvancedChart
      ohlcvData={ohlcvData}
      ohlcvSeriesKey={ohlcvSeriesKey}
      webViewInstanceKey={webViewInstanceKey}
      realtimeBar={realtimeBar}
      height={height}
      chartType={ChartType.Candles}
      showVolume={showVolume}
      indicators={chartIndicators}
      legendMode={isIndicatorsEnabled ? 'overlay' : 'none'}
      subPaneHeightRatio={isIndicatorsEnabled ? 0.2 : undefined}
      volumeOverlay={false}
      hidePaneSeparator
      priceDecimals={priceDecimals}
      gridLineColorOverride={colors.border.muted}
      isLoading={isLoading}
      skeletonVariant="candles"
      positionLines={positionLines}
      positionLineColors={positionLineColors}
      tradeMarkers={tradeMarkers}
      rnBackedPagination={{ enabled: true }}
      onFetchOlderBarsRequest={handleFetchOlderBarsRequest}
      onCrosshairMove={handleCrosshairMove}
      onError={handleError}
      onSkeletonHidden={handleSkeletonHidden}
      onChartLayoutSettled={handleChartLayoutSettled}
      onVisibleCandleCountChange={onVisibleCandleCountChange}
      visibleFromMs={visibleFromMs}
      visibleToMs={visibleToMs}
      currentPriceLineColorOverride={positionLineColors.currentPrice}
      volumeSuccessColorOverride={volumeColors.success}
      volumeErrorColorOverride={volumeColors.error}
    />
  );

  if (!showIndicatorBar || !isIndicatorsEnabled) {
    return chart;
  }

  return (
    <>
      {chart}
      <View
        onLayout={(event) =>
          onIndicatorBarLayout?.(event.nativeEvent.layout.height)
        }
      >
        <IndicatorBar
          maLabel={maLabel}
          onMAPress={handleMAPress}
          activeIndicators={activeIndicators}
          onIndicatorToggle={toggleIndicator}
          fillsActive={showFills}
          onFillsToggle={toggleFills}
        />
      </View>
      {isMAPickerOpen && (
        <MAPicker
          selectedMAs={selectedMAs}
          onDone={setMAs}
          onClose={() => setIsMAPickerOpen(false)}
        />
      )}
    </>
  );
};

export default PerpsAdvancedChart;
