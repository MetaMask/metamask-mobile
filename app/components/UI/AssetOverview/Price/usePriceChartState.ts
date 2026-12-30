import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useSelector } from 'react-redux';
import { strings } from '../../../../../locales/i18n';
import { useStyles } from '../../../../component-library/hooks';
import { toDateFormat } from '../../../../util/date';
import styleSheet from './Price.styles';
import {
  CHART_DATA_THRESHOLD,
  CHART_INTERVAL_CONFIGS,
  DEFAULT_TOKEN_OVERVIEW_CHART_INTERVAL,
  isTokenOverviewChartInterval,
  TOKEN_OVERVIEW_CHART_HEIGHT as BASE_CHART_HEIGHT,
} from './tokenOverviewChart.constants';
import { TokenI } from '../../Tokens/types';
import { useLiveQuote } from '../../../../hooks/assets/market-stats';
import { resolveOhlcvChartAssetId } from './resolveOhlcvChartAssetId';
import { advancedChartLineChromePresets } from '../../Charts/AdvancedChart/advancedChartLineChrome.presets';
import {
  ChartType,
  type ChartInteractedPayload,
  type CrosshairData,
  type IndicatorType,
  type LegendMode,
} from '../../Charts/AdvancedChart/AdvancedChart.types';
import { type TimeRange } from '../../Charts/AdvancedChart/TimeRangeSelector';
import { useOHLCVChart } from '../../Charts/AdvancedChart/useOHLCVChart';
import { useOHLCVRealtime } from '../../Charts/AdvancedChart/useOHLCVRealtime';
import { createMAPickerNavDetails } from '../../Charts/AdvancedChart/MAPickerSheet';
import {
  getMALabel,
  applyMASelection,
  isMovingAverage,
} from '../../Charts/AdvancedChart/indicatorRegistry';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import { navigateWithDetails } from '../../../../util/navigation/navUtils';
import { TextColor } from '@metamask/design-system-react-native';
import { useTheme, LIGHT_MODE_SUCCESS_GREEN } from '../../../../util/theme';
import { AppThemeKey } from '../../../../util/theme/models';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import { useAnalytics } from '../../../hooks/useAnalytics/useAnalytics';
import { useTokenChartPreferences } from './hooks/useTokenChartPreferences';
import type {
  TimePeriod,
  TokenPrice,
} from '../../../../components/hooks/useTokenHistoricalPrices';
import { distributeDataPoints } from '../PriceChart/utils';
import {
  endTrace,
  trace,
  TraceName,
  TraceOperation,
} from '../../../../util/trace';
import { selectTokenDetailsOhlcvWsEnabled } from '../../../../selectors/featureFlagController/tokenDetailsOhlcvWsIntegration';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import { getHardwareTier } from '../../../../util/deviceCapability';

export const TIME_RANGE_LABELS: Record<TimeRange, string> = {
  '1H': 'asset_overview.chart_time_period.1h',
  '1D': 'asset_overview.chart_time_period.1d',
  '1W': 'asset_overview.chart_time_period.1w',
  '1M': 'asset_overview.chart_time_period.1m',
  '1Y': 'asset_overview.chart_time_period.1y',
};

/** Maps {@link ohlcvSeriesKey} transitions to Sentry trace name/op (dashboards filter by name or op). */
function getAdvancedChartVisibilityTraceRequest(
  previousSeriesKey: string | null,
  nextSeriesKey: string,
): { name: TraceName; op: TraceOperation } {
  if (previousSeriesKey === null) {
    return {
      name: TraceName.TokenOverviewAdvancedChartInitialVisible,
      op: TraceOperation.TokenOverviewAdvancedChart,
    };
  }
  const prev = previousSeriesKey.split('|');
  const next = nextSeriesKey.split('|');
  if (prev.length >= 4 && next.length >= 4) {
    const sameAsset = prev[0] === next[0];
    const sameCurrency = prev[prev.length - 1] === next[next.length - 1];
    const rangeChanged = prev[1] !== next[1] || prev[2] !== next[2];
    if (sameAsset && sameCurrency && rangeChanged) {
      return {
        name: TraceName.TokenOverviewAdvancedChartTimeRangeVisible,
        op: TraceOperation.TokenOverviewAdvancedChartTimeRange,
      };
    }
  }
  return {
    name: TraceName.TokenOverviewAdvancedChartInitialVisible,
    op: TraceOperation.TokenOverviewAdvancedChart,
  };
}

/** Upper-cased candle interval for the interval bar; the default when unset or unknown. */
const resolveDisplayInterval = (interval: string | undefined | null) => {
  const normalised = interval?.toLowerCase();
  return (
    isTokenOverviewChartInterval(normalised)
      ? normalised
      : DEFAULT_TOKEN_OVERVIEW_CHART_INTERVAL
  ).toUpperCase();
};

const getChangePercentColor = (
  displayDiff: number | null,
): TextColor | undefined => {
  if (displayDiff === null) return undefined;
  if (displayDiff > 0) return TextColor.SuccessDefault;
  if (displayDiff < 0) return TextColor.ErrorDefault;
  return TextColor.TextAlternative;
};

export interface UsePriceChartStateParams {
  asset: TokenI & { caipAssetId?: string };
  currentPrice: number;
  currentCurrency: string;
  priceDiff: number;
  comparePrice: number;
  isLoading: boolean;
  prices?: TokenPrice[];
  timePeriod?: TimePeriod;
  setTimePeriod?: (period: TimePeriod) => void;
  onPriceDirectionChange?: (isPositive: boolean) => void;
  /**
   * CAIP-19 id whose streamed market-stats quote drives the resting header
   * price and 24h change in both Line and Candle mode.
   */
  marketStatsAssetId?: string;
  /**
   * Polled 24h % change, independent of the selected range. Used when the
   * market-stats quote has none.
   */
  pricePercentChange1d?: number;
  hasInsufficientCoverage?: boolean;
}

/**
 * Owns every piece of state, derived value, and handler the token-overview
 * price header and chart need. Called once by `Price.Provider`; `Price.Header`
 * and `Price.Chart` read the result through context so they stay presentational.
 */
export const usePriceChartState = ({
  asset,
  currentPrice,
  currentCurrency,
  priceDiff,
  comparePrice,
  isLoading,
  prices = [],
  setTimePeriod,
  onPriceDirectionChange,
  marketStatsAssetId,
  pricePercentChange1d,
  hasInsufficientCoverage = false,
}: UsePriceChartStateParams) => {
  const navigation = useNavigation<AppNavigationProp>();
  const { trackEvent, createEventBuilder } = useAnalytics();
  const [timeRange, setTimeRange] = useState<TimeRange>('1D');
  const {
    chartType,
    chartInterval: persistedChartInterval,
    indicators: persistedIndicators,
    setChartType,
    setChartInterval,
    setIndicators,
  } = useTokenChartPreferences();
  const isOhlcvWsEnabled = useSelector(selectTokenDetailsOhlcvWsEnabled);
  /** `null` = WebView init pending; `false` = chart ready; `true` = init failed → legacy fallback. */
  const [chartInitFailed, setChartInitFailed] = useState<boolean | null>(null);
  /** True after the chart skeleton has been hidden once this WebView session. */
  const [hasChartBeenRevealed, setHasChartBeenRevealed] = useState(false);
  const [crosshairData, setCrosshairData] = useState<CrosshairData | null>(
    null,
  );

  // Define activeIndicators early so it's available in all callbacks
  const [activeIndicators, setActiveIndicators] = useState<Set<string>>(
    () => new Set(persistedIndicators),
  );

  /** Tracks which data point the user is hovering on the line chart. -1 = not active. */
  const [lineChartActiveIndex, setLineChartActiveIndex] = useState(-1);

  const handleLineChartInteraction = useCallback(
    (index: number) => setLineChartActiveIndex(index),
    [],
  );

  const handleCrosshairMove = useCallback(
    (data: CrosshairData | null) => setCrosshairData(data),
    [],
  );

  const handleChartInteracted = useCallback(
    (payload: ChartInteractedPayload) => {
      trackEvent(
        createEventBuilder(MetaMetricsEvents.CHART_INTERACTED)
          .addProperties({
            interaction_type: payload.interaction_type,
            chart_type:
              chartType === ChartType.Candles ? 'candlestick' : 'line',
            indicators_active: [...activeIndicators],
          })
          .build(),
      );
    },
    [createEventBuilder, trackEvent, chartType, activeIndicators],
  );

  const handleChartTradingViewClicked = useCallback(() => {
    trackEvent(
      createEventBuilder(MetaMetricsEvents.CHART_INTERACTED)
        .addProperties({
          interaction_type: 'tradingview_clicked',
          chart_type: chartType === ChartType.Candles ? 'candlestick' : 'line',
          indicators_active: [...activeIndicators],
        })
        .build(),
    );
  }, [createEventBuilder, trackEvent, chartType, activeIndicators]);

  // Sync activeIndicators to Redux for persistence
  useEffect(() => {
    setIndicators([...activeIndicators]);
  }, [activeIndicators, setIndicators]);

  // Every chart study (MAs included). Volume is drawn via `showVolume`.
  const indicatorsArray = useMemo(
    () =>
      ([...activeIndicators] as IndicatorType[]).filter((i) => i !== 'Volume'),
    [activeIndicators],
  );

  const handleChartTypeSelect = useCallback(
    (next: ChartType) => {
      if (next === chartType) return;
      if (next !== ChartType.Candles) {
        setCrosshairData(null);
      }

      trackEvent(
        createEventBuilder(MetaMetricsEvents.CHART_INTERACTED)
          .addProperties({
            interaction_type: 'chart_type_changed',
            chart_type: next === ChartType.Candles ? 'candlestick' : 'line',
            indicators_active: [...activeIndicators],
          })
          .build(),
      );
      setChartType(next);
    },
    [chartType, createEventBuilder, trackEvent, setChartType, activeIndicators],
  );

  /**
   * Time-range handler for line mode. Syncs the parent's `timePeriod`
   * (Historical Prices API) in addition to the local `timeRange`.
   */
  const handleLineTimeRangeSelect = useCallback(
    (range: string) => {
      const typedRange = range as TimeRange;
      if (typedRange === timeRange) return;
      setCrosshairData(null);
      setLineChartActiveIndex(-1);
      setTimeRange(typedRange);
      setTimePeriod?.(typedRange.toLowerCase() as TimePeriod);
      trackEvent(
        createEventBuilder(MetaMetricsEvents.CHART_INTERACTED)
          .addProperties({
            interaction_type: 'timeframe_changed',
            chart_timeframe: typedRange,
            chart_type: 'line',
          })
          .build(),
      );
    },
    [timeRange, setTimePeriod, trackEvent, createEventBuilder],
  );

  const assetId = useMemo(
    () =>
      resolveOhlcvChartAssetId({
        caipAssetId: asset.caipAssetId,
        address: asset.address,
        chainId: asset.chainId,
      }),
    [asset.caipAssetId, asset.address, asset.chainId],
  );
  // The candle interval: the user's pick, else the default. It is also the
  // interval of the one OHLCV subscription this page holds, in both modes.
  const [displayInterval, setDisplayInterval] = useState(() =>
    resolveDisplayInterval(persistedChartInterval),
  );

  useEffect(() => {
    setDisplayInterval(resolveDisplayInterval(persistedChartInterval));
  }, [persistedChartInterval]);

  const chartInterval = displayInterval.toLowerCase();

  const effectiveTimePeriod = CHART_INTERVAL_CONFIGS[chartInterval];
  const effectiveInterval = chartInterval;

  /**
   * Used to make sure changing time range always sends a full SET_OHLCV_DATA
   */
  const ohlcvSeriesKey = useMemo(
    () =>
      `${assetId}|${effectiveTimePeriod}|${effectiveInterval}|${currentCurrency}`,
    [assetId, effectiveTimePeriod, effectiveInterval, currentCurrency],
  );

  /** Stable per-asset session key — time-range switches must not reset chart init state. */
  const chartWebViewSessionKey = useMemo(
    () => `${assetId}|${currentCurrency}`,
    [assetId, currentCurrency],
  );

  const assetIdRef = useRef(assetId);
  useEffect(() => {
    assetIdRef.current = assetId;
  });

  const visibilityTraceStartedRef = useRef<string | null>(null);
  /** Matches pending manual trace so {@link endTrace} uses the same `TraceName` as {@link trace}. */
  const activeVisibilityTraceRef = useRef<{
    seriesKey: string;
    traceName: TraceName;
  } | null>(null);

  const completeVisibilityTrace = useCallback(() => {
    const open = activeVisibilityTraceRef.current;
    if (open?.seriesKey !== visibilityTraceStartedRef.current) {
      return;
    }
    endTrace({
      name: open.traceName,
      id: open.seriesKey,
    });
    activeVisibilityTraceRef.current = null;
  }, []);

  const handleAdvancedChartSkeletonHidden = useCallback(() => {
    const isInitialReveal = !hasChartBeenRevealed;
    setHasChartBeenRevealed(true);
    setChartInitFailed(false);
    // Skeleton hides once; interval refreshes complete via layout settled.
    if (isInitialReveal) {
      completeVisibilityTrace();
    }
  }, [hasChartBeenRevealed, completeVisibilityTrace]);

  const handleAdvancedChartLayoutSettled = useCallback(() => {
    if (!hasChartBeenRevealed) {
      return;
    }
    completeVisibilityTrace();
  }, [hasChartBeenRevealed, completeVisibilityTrace]);

  const handleAdvancedChartError = useCallback((error: string) => {
    const open = activeVisibilityTraceRef.current;
    if (!open) {
      return;
    }
    endTrace({
      name: open.traceName,
      id: open.seriesKey,
      data: {
        errorMessage: error.slice(0, 200),
      },
    });
    activeVisibilityTraceRef.current = null;
  }, []);

  const handleAdvancedChartInitFailed = useCallback((error: string) => {
    setChartInitFailed(true);
    const open = activeVisibilityTraceRef.current;
    if (!open) {
      return;
    }
    endTrace({
      name: open.traceName,
      id: open.seriesKey,
      data: {
        errorMessage: error.slice(0, 200),
        chartInitFailed: true,
      },
    });
    activeVisibilityTraceRef.current = null;
  }, []);

  useEffect(() => {
    setChartInitFailed(null);
    setHasChartBeenRevealed(false);
  }, [chartWebViewSessionKey]);

  // When the user toggles to line mode, sync timeRange to the parent's timePeriod
  // so that the Historical Prices API fetches data for the correct range.
  useEffect(() => {
    if (chartType === ChartType.Line) {
      setTimePeriod?.(timeRange.toLowerCase() as TimePeriod);
    }
  }, [chartType, timeRange, setTimePeriod]);

  const {
    ohlcvData,
    isLoading: chartLoading,
    error: chartError,
    hasMore,
    nextCursor,
    hasEmptyData,
  } = useOHLCVChart({
    assetId,
    timePeriod: effectiveTimePeriod,
    interval: effectiveInterval,
    vsCurrency: currentCurrency,
  });

  const maLabel = useMemo(
    () => getMALabel(activeIndicators),
    [activeIndicators],
  );

  const handleMAPress = useCallback(() => {
    trackEvent(
      createEventBuilder(MetaMetricsEvents.CHART_INTERACTED)
        .addProperties({
          interaction_type: 'indicator_selector_opened',
          selector_type: 'moving_averages',
          chart_type: chartType === ChartType.Candles ? 'candlestick' : 'line',
          indicators_active: [...activeIndicators],
        })
        .build(),
    );

    navigateWithDetails(
      navigation,
      createMAPickerNavDetails({
        selectedMAs: [...activeIndicators].filter(isMovingAverage),
        onDone: (selected: string[]) => {
          setActiveIndicators((prev) => {
            const { next, added, removed } = applyMASelection(prev, selected);

            // Track individual MA state changes
            [...added, ...removed].forEach((ma) => {
              trackEvent(
                createEventBuilder(MetaMetricsEvents.CHART_INTERACTED)
                  .addProperties({
                    interaction_type: 'indicator_toggled',
                    indicator_type: ma,
                    indicator_action: added.includes(ma) ? 'on' : 'off',
                    indicators_active: next,
                    chart_type:
                      chartType === ChartType.Candles ? 'candlestick' : 'line',
                  })
                  .build(),
              );
            });

            return new Set(next);
          });
        },
      }),
    );
  }, [navigation, trackEvent, createEventBuilder, chartType, activeIndicators]);

  const chartHeight = BASE_CHART_HEIGHT;

  const handleIndicatorToggle = useCallback(
    (name: string) => {
      setActiveIndicators((prev) => {
        const next = new Set(prev);
        const wasActive = next.has(name);

        if (wasActive) {
          next.delete(name);
        } else {
          next.add(name);
        }

        // Track immediately with the new state
        const updatedIndicators = [...next];
        trackEvent(
          createEventBuilder(MetaMetricsEvents.CHART_INTERACTED)
            .addProperties({
              interaction_type: 'indicator_toggled',
              indicator_type: name,
              indicator_action: wasActive ? 'off' : 'on',
              indicators_active: updatedIndicators,
              chart_type:
                chartType === ChartType.Candles ? 'candlestick' : 'line',
            })
            .build(),
        );

        return next;
      });
    },
    [trackEvent, createEventBuilder, chartType],
  );

  /** The candle chart has bars a live bar can be appended to. */
  const hasCandleData =
    !chartLoading &&
    ohlcvData.length >= CHART_DATA_THRESHOLD &&
    !hasEmptyData &&
    !chartError;

  /** OHLCV or WebView init still in flight. Controls stay visible; only the chart skeletons. */
  const isAdvancedChartUiPending = chartLoading || chartInitFailed === null;

  /** First visit only; time-range / interval refresh keeps selector and bars visible. */
  const isInitialChartPending =
    !hasChartBeenRevealed && isAdvancedChartUiPending;

  /**
   * Only show technical indicators UI when we're certain the advanced chart is being used.
   * After first reveal, keep bars visible during interval refresh.
   */
  const shouldShowTechnicalIndicators =
    hasChartBeenRevealed ||
    (!isInitialChartPending &&
      ohlcvData.length >= CHART_DATA_THRESHOLD &&
      !hasEmptyData &&
      !chartError);

  /** Candlestick-only: keep selections in state/Redux but hide studies on line chart. */
  const showChartIndicators = chartType === ChartType.Candles;

  // Device capability (app/util/deviceCapability/README.md): no live candle
  // stream (nor its `/latest` polling) without usable internet, or on LOW
  // hardware over slow cellular, the matrix's "rare poll" cell. The header
  // then keeps the last bar and the polled price. The tiers are read
  // separately, and an unknown (`null`) tier is the product default.
  const networkTier = useNetworkTier();
  // RAM is fixed for the process, and each read is a synchronous native call.
  const [hardwareTier] = useState(getHardwareTier);
  const isLiveOhlcvAllowed =
    networkTier !== 'NONE' &&
    !(hardwareTier === 'LOW' && networkTier === 'SLOW_CELLULAR');

  // One OHLCV subscription for the page: opened on mount, closed on unmount,
  // at the candle interval in both modes. Line only reads the close, which is
  // the same on every interval, so switching modes or Line ranges never
  // resubscribes. Only picking another candle interval does.
  const { latestBar } = useOHLCVRealtime({
    assetId,
    interval: chartInterval,
    currency: currentCurrency,
    timePeriod: effectiveTimePeriod,
    enabled: isOhlcvWsEnabled && isLiveOhlcvAllowed,
  });

  const handleInlineIntervalSelect = useCallback(
    (interval: string) => {
      setDisplayInterval(interval);
      setChartInterval(interval);

      trackEvent(
        createEventBuilder(MetaMetricsEvents.CHART_INTERACTED)
          .addProperties({
            interaction_type: 'granularity_changed',
            chart_granularity: interval.toLowerCase(),
            chart_type:
              chartType === ChartType.Candles ? 'candlestick' : 'line',
            indicators_active: [...activeIndicators],
          })
          .build(),
      );
    },
    [
      trackEvent,
      createEventBuilder,
      chartType,
      activeIndicators,
      setChartInterval,
    ],
  );

  // TradingView Advanced Charts Bar.time expects milliseconds
  // https://www.tradingview.com/charting-library-docs/latest/api/interfaces/Datafeed.Bar/
  // OHLCVService delivers bars with `timestamp` in Unix seconds — multiply by 1000
  //
  // Candles only, and only once the candle bars are loaded: a live bar needs
  // a series to append to. The hidden chart in line mode gets nothing.
  const realtimeBar = useMemo(() => {
    if (chartType !== ChartType.Candles || !hasCandleData || !latestBar) {
      return undefined;
    }
    return {
      time: latestBar.timestamp * 1000,
      open: latestBar.open,
      high: latestBar.high,
      low: latestBar.low,
      close: latestBar.close,
      volume: latestBar.volume,
    };
  }, [chartType, hasCandleData, latestBar]);

  /**
   * Historical prices with the last data point replaced by the latest WS close
   * so the line chart end-dot moves in real time.
   *
   * `latestBar.timestamp` is the candle OPEN time (start of the bucket), while
   * `latestBar.close` is the live price now. Plotting close at the open time
   * moves the current price back by up to one interval (15m on 1D, 1d on 1M),
   * which can land it before earlier history points and make the line go
   * backward. Stamp it with the current time instead, never earlier than the
   * last historical point.
   */
  const realtimePrices = useMemo(() => {
    if (chartType !== ChartType.Line || !latestBar || prices.length === 0)
      return prices;
    const lastHistTs = Number(prices.at(-1)?.[0]);
    const updated = [...prices];
    updated[updated.length - 1] = [
      String(Math.max(lastHistTs, Date.now())),
      latestBar.close,
    ] as TokenPrice;
    return updated;
  }, [chartType, latestBar, prices]);

  const ohlcvPagination = useMemo(
    () => ({
      nextCursor,
      hasMore,
      assetId,
      vsCurrency: currentCurrency,
    }),
    [nextCursor, hasMore, assetId, currentCurrency],
  );
  const lastBarTime = ohlcvData[ohlcvData.length - 1]?.time;

  const dateLabel = strings('asset_overview.chart_time_period.1d');

  // Calculate the current compare price from OHLCV data: the bar closest to
  // exactly 24 h before the last bar, so the percentage always represents 24H
  // change regardless of selected interval.
  const currentComparePrice = useMemo(() => {
    if (ohlcvData.length === 0 || lastBarTime == null) return null;
    const target24h = lastBarTime - 24 * 60 * 60 * 1000;
    const bar24h = ohlcvData.find((c) => c.time >= target24h) ?? ohlcvData[0];
    return bar24h.close;
  }, [ohlcvData, lastBarTime]);

  // Last good compare price, used while loading or before the series key commits.
  const [stableComparePrice, setStableComparePrice] = useState<number | null>(
    currentComparePrice,
  );
  const [stableSeriesKey, setStableSeriesKey] = useState(ohlcvSeriesKey);

  useEffect(() => {
    if (stableSeriesKey !== ohlcvSeriesKey) {
      setStableSeriesKey(ohlcvSeriesKey);
    } else if (
      !chartLoading &&
      currentComparePrice !== null &&
      stableComparePrice !== currentComparePrice
    ) {
      setStableComparePrice(currentComparePrice);
    }
  }, [
    chartLoading,
    currentComparePrice,
    ohlcvSeriesKey,
    stableSeriesKey,
    stableComparePrice,
  ]);

  const dynamicComparePrice =
    (chartLoading || stableSeriesKey !== ohlcvSeriesKey) &&
    stableComparePrice !== null
      ? stableComparePrice
      : currentComparePrice;

  // Use last bar's close price for consistent percentage calculation with chart data
  const lastBarClose = ohlcvData[ohlcvData.length - 1]?.close;
  const realtimeClose = latestBar?.close;

  // Hold the last WS price while the stream resubscribes (asset or interval
  // change) so the header doesn't fall back to an older price meanwhile.
  const [realtimeHold, setRealtimeHold] = useState(() => ({
    tracked: realtimeClose,
    last: realtimeClose,
  }));
  if (realtimeHold.tracked !== realtimeClose) {
    setRealtimeHold({
      tracked: realtimeClose,
      last: realtimeClose ?? realtimeHold.last,
    });
  }
  const stablePrice = realtimeClose ?? realtimeHold.last;

  const isCrosshairActive = !!crosshairData && chartType === ChartType.Candles;

  // ── Header at rest: one price for Line and Candle ───────────────────
  // The streamed market-stats quote first, so the header matches the home
  // list; then the live OHLCV close; then the last candle; then the polled
  // price. Toggling the chart type never moves it. Core keeps the quote object
  // when a tick changes nothing, so an identical tick doesn't re-render.
  const marketStatsQuote = useLiveQuote(marketStatsAssetId);
  const marketStatsPrice =
    marketStatsQuote && marketStatsQuote.price > 0
      ? marketStatsQuote.price
      : undefined;
  const restingPrice =
    marketStatsPrice ?? stablePrice ?? lastBarClose ?? currentPrice;

  // 24h change at rest: the streamed %, else the polled % (the home list's
  // own fallback), applied to the resting price. Without either, the OHLCV
  // bar about 24h back.
  const percentChange1d = [
    marketStatsQuote?.pricePercentChange1d,
    pricePercentChange1d,
  ].find(
    (value): value is number =>
      value !== undefined && Number.isFinite(value) && 1 + value / 100 > 0,
  );
  const comparePrice24h =
    percentChange1d !== undefined && restingPrice > 0
      ? restingPrice / (1 + percentChange1d / 100)
      : dynamicComparePrice;
  const restingDiff24h =
    comparePrice24h !== null && restingPrice > 0
      ? restingPrice - comparePrice24h
      : null;

  // A selected candle reads against the OHLCV reference price.
  const headerComparePrice = isCrosshairActive
    ? dynamicComparePrice
    : comparePrice24h;

  const displayPrice = crosshairData?.close ?? restingPrice;
  const displayDiff = useMemo(() => {
    if (isCrosshairActive && crosshairData) {
      return dynamicComparePrice === null
        ? priceDiff
        : crosshairData.close - dynamicComparePrice;
    }
    if (restingDiff24h !== null) {
      return restingDiff24h;
    }
    // Fall back to the parent's priceDiff when no 24h reference is known.
    return chartType === ChartType.Candles ? priceDiff : null;
  }, [
    isCrosshairActive,
    crosshairData,
    dynamicComparePrice,
    restingDiff24h,
    chartType,
    priceDiff,
  ]);

  // Line at rest keeps its range change: the 24h reference on 1D, else the
  // range baseline from the parent (spot 7d/30d/1y %, or the first point).
  const rangeComparePrice = comparePrice > 0 ? comparePrice : null;
  const lineRestingComparePrice =
    timeRange === '1D' && comparePrice24h !== null
      ? comparePrice24h
      : rangeComparePrice;
  const lineRestingDiff =
    lineRestingComparePrice !== null && restingPrice > 0
      ? restingPrice - lineRestingComparePrice
      : priceDiff;

  const changePercent = useMemo(() => {
    if (!isCrosshairActive || displayDiff === null || !dynamicComparePrice)
      return undefined;
    const sign = displayDiff >= 0 ? '+' : '';
    const pct = ((displayDiff / dynamicComparePrice) * 100).toFixed(2);
    return `${sign}${pct}%`;
  }, [isCrosshairActive, displayDiff, dynamicComparePrice]);

  const changePercentColor = getChangePercentColor(displayDiff);

  const { styles, theme } = useStyles(styleSheet);
  const { themeAppearance } = useTheme();
  const isLightMode = themeAppearance === AppThemeKey.light;

  const ambientSuccessGreen = isLightMode
    ? LIGHT_MODE_SUCCESS_GREEN
    : theme.colors.success.default;

  // Price diff used for the ambient color of the chart line/candles, time-range
  // selector, back button, and sticky footer. It follows the resting header,
  // so the color always agrees with the change shown. The chart hot-swaps
  // colors via SET_THEME_COLORS postMessage (no WebView rebuild).
  const initialPriceDiff =
    chartType === ChartType.Line ? lineRestingDiff : restingDiff24h;

  const ambientErrorRed = theme.colors.error.default;

  const initialAmbientColor = useMemo(() => {
    if (initialPriceDiff === null) return undefined;
    return initialPriceDiff >= 0 ? ambientSuccessGreen : ambientErrorRed;
  }, [initialPriceDiff, ambientSuccessGreen, ambientErrorRed]);

  const legendMode: LegendMode = 'overlay';

  // Dynamic ambient color for price diff text only - changes during crosshair hover
  const ambientColor = useMemo(() => {
    if (displayDiff === null) return ambientSuccessGreen;
    return displayDiff >= 0 ? ambientSuccessGreen : ambientErrorRed;
  }, [displayDiff, ambientSuccessGreen, ambientErrorRed]);

  /**
   * True when in candlestick mode and the advanced chart cannot display data.
   * Shows the empty state UI while keeping the chart toggle visible so the
   * user can switch to line chart.
   */
  const showCandleEmptyState =
    chartType === ChartType.Candles &&
    !chartLoading &&
    (ohlcvData.length < CHART_DATA_THRESHOLD ||
      hasEmptyData ||
      chartError ||
      chartInitFailed === true);

  /** Line mode: chartType is Line (always available via chart toggle). */
  const isLineMode = chartType === ChartType.Line;

  /** Distributed price data for the line chart (memoised per `realtimePrices`). */
  const distributedRealtimePrices = useMemo(() => {
    if (chartType !== ChartType.Line || realtimePrices.length === 0) return [];
    return distributeDataPoints(realtimePrices);
  }, [chartType, realtimePrices]);

  // ── Line-mode title display values ──────────────────────────────────
  // At rest: the shared resting price, and the change over the selected
  // range. On 1D that is the same 24h change Candle shows. Scrubbing reads the
  // point under the finger against the range's first point, as before.
  const isLineScrubbing =
    lineChartActiveIndex >= 0 &&
    distributedRealtimePrices[lineChartActiveIndex]?.[1] !== undefined;

  const lineTitleComparePrice = isLineScrubbing
    ? comparePrice
    : (lineRestingComparePrice ?? comparePrice);

  const lineTitlePrice = isLineScrubbing
    ? distributedRealtimePrices[lineChartActiveIndex][1]
    : restingPrice;

  const lineTitleDiff = isLineScrubbing
    ? distributedRealtimePrices[lineChartActiveIndex][1] - comparePrice
    : lineRestingDiff;

  const lineTitleDate =
    lineChartActiveIndex >= 0 &&
    distributedRealtimePrices[lineChartActiveIndex]?.[0] !== undefined
      ? toDateFormat(Number(distributedRealtimePrices[lineChartActiveIndex][0]))
      : strings(TIME_RANGE_LABELS[timeRange]);

  const lineAmbientColor = useMemo(() => {
    if (!isLineMode) return undefined;
    return lineTitleDiff >= 0 ? ambientSuccessGreen : ambientErrorRed;
  }, [isLineMode, lineTitleDiff, ambientSuccessGreen, ambientErrorRed]);

  const getLinePriceDiffStyle = useCallback(
    () => (lineAmbientColor ? { color: lineAmbientColor } : undefined),
    [lineAmbientColor],
  );

  useLayoutEffect(() => {
    if (initialPriceDiff !== null && !showCandleEmptyState) {
      onPriceDirectionChange?.(initialPriceDiff >= 0);
    }
  }, [initialPriceDiff, onPriceDirectionChange, showCandleEmptyState]);

  const displayDate = crosshairData
    ? toDateFormat(crosshairData.time)
    : dateLabel;

  const getPriceDiffStyle = () => ({ color: ambientColor });

  const showCandleEmptyStateRef = useRef(showCandleEmptyState);
  useEffect(() => {
    showCandleEmptyStateRef.current = showCandleEmptyState;
  });

  useEffect(() => {
    if (!showCandleEmptyState) {
      return;
    }
    const pendingId = visibilityTraceStartedRef.current;
    if (pendingId === null) {
      return;
    }
    const open = activeVisibilityTraceRef.current;
    if (open?.seriesKey === pendingId) {
      endTrace({
        name: open.traceName,
        id: pendingId,
        data: { fallbackToLegacy: true },
      });
      activeVisibilityTraceRef.current = null;
    }
    visibilityTraceStartedRef.current = null;
  }, [showCandleEmptyState]);

  useEffect(() => {
    if (showCandleEmptyStateRef.current) {
      return;
    }
    if (visibilityTraceStartedRef.current === ohlcvSeriesKey) {
      return;
    }

    const previousSeriesId = visibilityTraceStartedRef.current;
    if (previousSeriesId !== null && previousSeriesId !== ohlcvSeriesKey) {
      const supersededOpen = activeVisibilityTraceRef.current;
      if (supersededOpen?.seriesKey === previousSeriesId) {
        endTrace({
          name: supersededOpen.traceName,
          id: previousSeriesId,
          data: { superseded: true },
        });
        activeVisibilityTraceRef.current = null;
      }
    }
    const { name: visibilityTraceName, op: visibilityTraceOp } =
      getAdvancedChartVisibilityTraceRequest(previousSeriesId, ohlcvSeriesKey);

    visibilityTraceStartedRef.current = ohlcvSeriesKey;
    activeVisibilityTraceRef.current = {
      seriesKey: ohlcvSeriesKey,
      traceName: visibilityTraceName,
    };

    const currentAssetId = assetIdRef.current;
    trace({
      name: visibilityTraceName,
      op: visibilityTraceOp,
      id: ohlcvSeriesKey,
      ...(currentAssetId.length > 0
        ? { data: { assetId: currentAssetId } }
        : {}),
    });
  }, [ohlcvSeriesKey]);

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
      }
    },
    [],
  );

  // Extract preset values to avoid react-compiler false positive on `useSubscriptPriceFormat`
  const chartPresets = advancedChartLineChromePresets.tokenOverview;

  return {
    // Pass-through props the header and chart render directly
    comparePrice,
    currentCurrency,
    currentPrice,
    hasInsufficientCoverage,
    isLoading,
    priceDiff,

    // Theme
    styles,
    theme,
    ambientSuccessGreen,

    // Chart data
    assetId,
    /** Same format as Token Details Opened `chain_id` (hex EVM, CAIP non-EVM). */
    assetChainId: asset.chainId,
    chartError,
    chartLoading,
    ohlcvData,
    ohlcvPagination,
    ohlcvSeriesKey,
    chartWebViewSessionKey,
    distributedRealtimePrices,
    realtimeBar,

    // Display state
    activeIndicators,
    chartHeight,
    chartPresets,
    chartType,
    crosshairData,
    displayInterval,
    hasChartBeenRevealed,
    indicatorsArray,
    maLabel,
    timeRange,

    // Derived booleans
    isCrosshairActive,
    isInitialChartPending,
    isLineMode,
    shouldShowTechnicalIndicators,
    showCandleEmptyState,
    showChartIndicators,

    // Header values
    changePercent,
    changePercentColor,
    displayDate,
    displayDiff,
    displayPrice,
    dynamicComparePrice,
    headerComparePrice,
    lineTitleComparePrice,
    lineTitleDate,
    lineTitleDiff,
    lineTitlePrice,

    // Ambient colours
    ambientColor,
    ambientErrorRed,
    initialAmbientColor,
    lineAmbientColor,
    legendMode,
    getLinePriceDiffStyle,
    getPriceDiffStyle,

    // Handlers
    handleAdvancedChartError,
    handleAdvancedChartInitFailed,
    handleAdvancedChartLayoutSettled,
    handleAdvancedChartSkeletonHidden,
    handleChartInteracted,
    handleChartTradingViewClicked,
    handleChartTypeSelect,
    handleCrosshairMove,
    handleIndicatorToggle,
    handleInlineIntervalSelect,
    handleLineChartInteraction,
    handleLineTimeRangeSelect,
    handleMAPress,
  };
};

export type PriceChartState = ReturnType<typeof usePriceChartState>;
