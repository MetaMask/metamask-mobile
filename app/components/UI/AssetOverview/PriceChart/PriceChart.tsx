/* eslint-disable react/no-unstable-nested-components */
import { TokenPrice } from '../../../hooks/useTokenHistoricalPrices';
import React, {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Dimensions,
  GestureResponderEvent,
  PanResponder,
  View,
} from 'react-native';
import { Circle, G, Path, Line as SvgLine } from 'react-native-svg';
import { AreaChart } from 'react-native-svg-charts';

import { useStyles } from '../../../../component-library/hooks';
import { useTheme, LIGHT_MODE_SUCCESS_GREEN } from '../../../../util/theme';
import { AppThemeKey } from '../../../../util/theme/models';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import { useAnalytics } from '../../../hooks/useAnalytics/useAnalytics';
import {
  CHART_DATA_THRESHOLD,
  TOKEN_OVERVIEW_CHART_HEIGHT,
} from '../Price/tokenOverviewChart.constants';
import styleSheet from './PriceChart.styles';
import PriceChartContext from './PriceChart.context';
import NoDataOverlay from '../NoDataOverlay/NoDataOverlay';
import ChartLineSkeleton from '../../Charts/ChartLineSkeleton';
import PriceAxis, {
  generatePriceTicks,
  getPriceAxisWidth,
  type PriceAxisLevel,
} from '../../Charts/PriceAxis';
import { formatPriceWithSubscriptNotation } from '../../../../util/number/subscriptNotation';

interface LineProps {
  line: string;
  lineStrokeActive: boolean;
}

interface TooltipProps {
  x: (value: number) => number;
  y: (value: number) => number;
  ticks: number[];
  width?: number;
  height?: number;
}

/** Design: 16×16 logical px circle (TradingView-style last-point marker). */
const END_DOT_DIAMETER = 16;

/** Below this, the header formatter switches to subscript (`$0.0₅345`). */
const SUBSCRIPT_THRESHOLD = 0.0001;

/** Digits the header keeps after `0.0ₙ` on a sub-cent price. */
const DEFAULT_SUBSCRIPT_DIGITS = 4;

/**
 * Same format as the header price, with at least enough decimals to tell
 * neighboring ticks apart (a zoomed stablecoin needs `$0.995`, not `$1.00`),
 * and no trailing zeros so round levels stay short (`$1,710`, `$0.99`).
 */
const formatAxisPrice = (
  value: number,
  currency: string,
  fractionDigits: number,
): string => {
  if (value < SUBSCRIPT_THRESHOLD) {
    // The subscript path ignores `maximumFractionDigits`, so size its tail
    // from the tick step instead: digits past the leading zeros.
    const leadingZeros = -Math.floor(Math.log10(value)) - 1;
    const label = formatPriceWithSubscriptNotation(value, currency, {
      maxDigitsAfterSubscript: Math.max(
        DEFAULT_SUBSCRIPT_DIGITS,
        fractionDigits - leadingZeros,
      ),
    });
    // Trim zeros after the subscript digits only, never the `0.0ₙ` itself.
    return label.replace(/([₀-₉]\d*?)0+(?!\d)/, '$1');
  }
  const label = formatPriceWithSubscriptNotation(value, currency, {
    maximumFractionDigits: Math.max(value >= 1 ? 2 : 4, fractionDigits),
  });
  return label.replace(/\.(\d*?)0+(?!\d)/, (_, kept: string) =>
    kept ? `.${kept}` : '',
  );
};

/**
 * Binary-search for the data point whose timestamp is closest to `target`.
 * Assumes `sortedPrices` is sorted ascending by timestamp.
 */
export function findNearestIndex(
  sortedPrices: TokenPrice[],
  target: number,
): number {
  if (sortedPrices.length === 0) return -1;
  let lo = 0;
  let hi = sortedPrices.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (Number(sortedPrices[mid][0]) < target) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  if (lo > 0) {
    const diffLo = Math.abs(Number(sortedPrices[lo][0]) - target);
    const diffPrev = Math.abs(Number(sortedPrices[lo - 1][0]) - target);
    if (diffPrev < diffLo) return lo - 1;
  }
  return lo;
}

interface ChartPanHandlers {
  updatePosition: (pixelX: number) => void;
  setIsChartBeingTouched: (isTouched: boolean) => void;
}

interface ChartPanResponder {
  panResponder: ReturnType<typeof PanResponder.create>;
  setHandlers: (next: ChartPanHandlers) => void;
}

const createChartPanResponder = (): ChartPanResponder => {
  const handlers: ChartPanHandlers = {
    updatePosition: () => undefined,
    setIsChartBeingTouched: () => undefined,
  };
  const prevTouch = { x: 0, y: 0 };
  const panResponder = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onStartShouldSetPanResponderCapture: () => true,
    onMoveShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponderCapture: () => true,
    onPanResponderTerminationRequest: () => true,
    onPanResponderGrant: (evt: GestureResponderEvent) => {
      prevTouch.x = evt.nativeEvent.locationX;
      prevTouch.y = evt.nativeEvent.locationY;
      handlers.updatePosition(evt.nativeEvent.locationX);
    },
    onPanResponderMove: (evt: GestureResponderEvent) => {
      const deltaX = evt.nativeEvent.locationX - prevTouch.x;
      const deltaY = evt.nativeEvent.locationY - prevTouch.y;
      const isHorizontalSwipe = Math.abs(deltaX) > Math.abs(deltaY);

      handlers.setIsChartBeingTouched(isHorizontalSwipe);
      handlers.updatePosition(
        isHorizontalSwipe ? evt.nativeEvent.locationX : -1,
      );

      prevTouch.x = evt.nativeEvent.locationX;
      prevTouch.y = evt.nativeEvent.locationY;
    },
    onPanResponderRelease: () => {
      handlers.setIsChartBeingTouched(false);
      handlers.updatePosition(-1);
    },
  });

  return {
    panResponder,
    setHandlers: (next: ChartPanHandlers) => {
      handlers.updatePosition = next.updatePosition;
      handlers.setIsChartBeingTouched = next.setIsChartBeingTouched;
    },
  };
};

interface PriceChartProps {
  prices: TokenPrice[];
  priceDiff: number;
  isLoading: boolean;
  onChartIndexChange: (index: number) => void;
  /** ISO 4217 code the header price uses. The y-axis labels match it. */
  currentCurrency: string;
  /** Match token overview AdvancedChart height. */
  chartHeight?: number;
  /** Override line color (A/B test). */
  chartColorOverride?: string;
  /**
   * When true, the historical-prices API returned data covering less than
   * 50% of the requested time period. The chart shows a "no data" overlay
   * instead of rendering a misleading partial chart.
   */
  hasInsufficientCoverage?: boolean;
  /**
   * Duration of the selected time range in milliseconds (e.g. 86 400 000
   * for "1D"). When provided the chart uses a time-based x-axis so partial
   * data is rendered at the correct position within the full window.  When
   * omitted (e.g. "ALL") the chart falls back to index-based x-axis.
   */
  timePeriodMs?: number;
}

const PriceChart = ({
  prices,
  priceDiff,
  isLoading,
  onChartIndexChange,
  currentCurrency,
  chartHeight = TOKEN_OVERVIEW_CHART_HEIGHT,
  chartColorOverride,
  hasInsufficientCoverage = false,
  timePeriodMs,
}: PriceChartProps) => {
  const { trackEvent, createEventBuilder } = useAnalytics();
  const emptyDisplayTrackedRef = useRef(false);
  const { setIsChartBeingTouched } = useContext(PriceChartContext);

  const [positionX, setPositionX] = useState(-1); // The currently selected X coordinate position
  /** Laid-out width of the chart row — used for touch mapping and skeleton (not screen width). */
  const [chartRowWidth, setChartRowWidth] = useState(0);
  const { styles, theme } = useStyles(styleSheet, { chartHeight });
  const { themeAppearance } = useTheme();
  const chartColor =
    chartColorOverride ??
    (themeAppearance === AppThemeKey.light
      ? LIGHT_MODE_SUCCESS_GREEN
      : theme.colors.success.default);

  useEffect(() => {
    setPositionX(-1);
  }, [prices]);

  const apx = (size = 0) => {
    const width = Dimensions.get('window').width;
    return (width / 750) * size;
  };

  // Memoize so scrub/gesture re-renders (positionX) do not re-map the series
  // or invalidate the downstream stablecoin y-axis useMemo via a new array identity.
  const priceList = useMemo(
    () => prices.map((p: TokenPrice) => p[1]),
    [prices],
  );

  const endDotRadius = END_DOT_DIAMETER / 2;
  const endDotInsetRight = endDotRadius + 8;

  const isTimeBased = timePeriodMs != null && timePeriodMs > 0;

  // Stable x-domain for the time-based axis. Recalculated when the data or
  // time-period changes so the "now" anchor matches the fetch moment.
  const { chartXMin, chartXMax } = useMemo(() => {
    if (!isTimeBased || prices.length === 0) {
      return { chartXMin: undefined, chartXMax: undefined };
    }
    const now = Date.now();
    return { chartXMin: now - timePeriodMs, chartXMax: now };
  }, [isTimeBased, timePeriodMs, prices]);

  // Detect if this is a stablecoin and calculate appropriate Y-axis range
  const { isStablecoin, yMin, yMax } = useMemo(() => {
    if (priceList.length === 0) {
      return { isStablecoin: false, yMin: undefined, yMax: undefined };
    }

    // Use median for better outlier resistance
    const sortedPrices = [...priceList].sort((a, b) => a - b);
    const medianPrice = sortedPrices[Math.floor(sortedPrices.length / 2)];
    const minPrice = sortedPrices[0];
    const maxPrice = sortedPrices[sortedPrices.length - 1];

    // Detect stablecoin: median price between $0.90 and $1.10
    const isStablecoinPrice = medianPrice >= 0.9 && medianPrice <= 1.1;

    if (!isStablecoinPrice) {
      return { isStablecoin: false, yMin: undefined, yMax: undefined };
    }

    // For stablecoins, create an intelligently zoomed view
    const priceRange = maxPrice - minPrice;

    // Ensure minimum range of 2% of median price for meaningful visualization
    // This prevents over-zooming on very stable prices (e.g., all $1.000)
    const minRange = medianPrice * 0.02; // 2% range minimum

    // Use larger of actual range or minimum range
    const effectiveRange = Math.max(priceRange, minRange);

    // Add 20% padding to the effective range for visual breathing room
    const padding = effectiveRange * 0.2;

    // Center the range around the median for balanced visualization
    const halfRange = effectiveRange / 2;

    return {
      isStablecoin: true,
      yMin: Math.max(0, medianPrice - halfRange - padding),
      yMax: medianPrice + halfRange + padding,
    };
  }, [priceList]);

  const chartHasData =
    priceList.length >= CHART_DATA_THRESHOLD && !hasInsufficientCoverage;
  const hasInsufficientData =
    (priceList.length > 0 && priceList.length < CHART_DATA_THRESHOLD) ||
    hasInsufficientCoverage;

  // Ticks follow the chart's y domain, so a stablecoin uses its zoomed range.
  // Recomputed whenever the live price moves the series.
  const axisLevels = useMemo((): PriceAxisLevel[] => {
    if (!chartHasData) return [];
    let domainMin = Number.POSITIVE_INFINITY;
    let domainMax = Number.NEGATIVE_INFINITY;
    for (const price of priceList) {
      domainMin = Math.min(domainMin, price);
      domainMax = Math.max(domainMax, price);
    }
    if (isStablecoin && yMin !== undefined && yMax !== undefined) {
      domainMin = yMin;
      domainMax = yMax;
    }
    const { values, fractionDigits } = generatePriceTicks(domainMin, domainMax);
    return values
      .filter((value) => value > 0)
      .map((value) => ({
        value,
        label: formatAxisPrice(value, currentCurrency, fractionDigits),
      }));
  }, [chartHasData, priceList, isStablecoin, yMin, yMax, currentCurrency]);

  // The plot ends before the label column, so the line, end dot, and scrub
  // mapping all stop at the same x.
  const plotInsetRight = endDotInsetRight + getPriceAxisWidth(axisLevels);

  useEffect(() => {
    if (chartHasData || isLoading) {
      emptyDisplayTrackedRef.current = false;
      return;
    }
    if (emptyDisplayTrackedRef.current) {
      return;
    }
    emptyDisplayTrackedRef.current = true;
    trackEvent(
      createEventBuilder(MetaMetricsEvents.CHART_EMPTY_DISPLAYED).build(),
    );
  }, [chartHasData, isLoading, trackEvent, createEventBuilder]);

  const updatePosition = useCallback(
    (pixelX: number) => {
      const reportIndex = (index: number): void => {
        setPositionX(index);
        onChartIndexChange(index);
      };
      if (pixelX === -1) {
        reportIndex(-1);
        return;
      }
      const chartWidth =
        chartRowWidth > 0 ? chartRowWidth : Dimensions.get('window').width;

      const plotWidth = chartWidth - plotInsetRight;

      if (isTimeBased && chartXMin != null && chartXMax != null) {
        const clamped = Math.max(0, Math.min(pixelX, plotWidth));
        const fraction = plotWidth > 0 ? clamped / plotWidth : 0;
        const targetTs = chartXMin + fraction * (chartXMax - chartXMin);
        reportIndex(findNearestIndex(prices, targetTs));
      } else {
        const xDistance = plotWidth / priceList.length;
        const clamped = Math.max(0, Math.min(pixelX, plotWidth));
        let value = Number((clamped / xDistance).toFixed(0));
        if (value >= priceList.length - 1) {
          value = priceList.length - 1;
        }
        reportIndex(value);
      }
    },
    [
      chartRowWidth,
      chartXMax,
      chartXMin,
      plotInsetRight,
      isTimeBased,
      onChartIndexChange,
      priceList,
      prices,
    ],
  );

  const [chartPan] = useState(() => createChartPanResponder());
  useEffect(() => {
    chartPan.setHandlers({
      updatePosition,
      setIsChartBeingTouched,
    });
  }, [chartPan, setIsChartBeingTouched, updatePosition]);

  const Line = (props: Partial<LineProps>) => {
    const { line, lineStrokeActive } = props as LineProps;
    return (
      <Path
        key="line"
        d={line}
        stroke={lineStrokeActive ? chartColor : theme.colors.text.alternative}
        strokeWidth={apx(4)}
        fill="none"
        opacity={lineStrokeActive ? 1 : 0.85}
      />
    );
  };

  const Tooltip = ({ x, y, height: svgHeight }: Partial<TooltipProps>) => {
    if (positionX < 0) {
      return null;
    }
    const lineHeight =
      typeof svgHeight === 'number' && svgHeight > 0 ? svgHeight : chartHeight;
    const xPos = isTimeBased
      ? x?.(Number(prices[positionX]?.[0]))
      : x?.(positionX);
    return (
      <G x={xPos} key="tooltip">
        <G>
          <SvgLine
            y1={1}
            y2={lineHeight}
            stroke={styles.tooltipLine.color}
            strokeWidth={1}
          />
          <Circle
            cy={y?.(priceList[positionX])}
            r={apx(20 / 2)}
            stroke={styles.tooltipLine.color}
            strokeWidth={apx(1)}
            fill={chartColor}
          />
        </G>
      </G>
    );
  };

  /** Last-point marker — TradingView-style line end dot. Requires right contentInset or SVG clips half the circle. */
  const EndDot = ({ x, y }: Partial<TooltipProps>) => {
    if (!chartHasData || x === undefined || y === undefined) {
      return null;
    }
    const lastIdx = priceList.length - 1;
    const lastY = priceList[lastIdx];
    const cx = isTimeBased ? x(Number(prices[lastIdx]?.[0])) : x(lastIdx);
    const cy = y(lastY);
    if (
      typeof cx !== 'number' ||
      typeof cy !== 'number' ||
      Number.isNaN(cx) ||
      Number.isNaN(cy)
    ) {
      return null;
    }
    return (
      <Circle
        key="end-dot"
        testID="price-chart-end-dot"
        cx={cx}
        cy={cy}
        r={endDotRadius}
        fill={chartColor}
        stroke={theme.colors.background.default}
        strokeWidth={Math.max(1.5, apx(2))}
      />
    );
  };

  /**
   * Loading overlay stays in the tree (not an early return) to work around an
   * Android bug where charts wouldn't render until screen interaction.
   * @see https://github.com/MetaMask/metamask-mobile/issues/20854
   */
  return (
    <View
      style={styles.chart}
      testID="price-chart-container"
      onLayout={(e) => {
        const w = e.nativeEvent.layout.width;
        if (w > 0) {
          setChartRowWidth(w);
        }
      }}
    >
      <View
        style={styles.chartAreaWrapper}
        testID={chartHasData ? 'price-chart-area' : undefined}
        {...(chartHasData ? chartPan.panResponder.panHandlers : {})}
      >
        {chartHasData ? (
          <AreaChart
            style={styles.chartArea}
            data={prices}
            yAccessor={({ item }: { item: TokenPrice; index: number }) =>
              item[1]
            }
            xAccessor={
              isTimeBased
                ? ({ item }: { item: TokenPrice; index: number }) =>
                    Number(item[0])
                : ({ index }: { item: TokenPrice; index: number }) => index
            }
            contentInset={{
              top: apx(40),
              bottom: apx(40),
              right: plotInsetRight,
            }}
            svg={!isLoading ? { fill: 'none' } : undefined}
            yMin={isStablecoin ? yMin : undefined}
            yMax={isStablecoin ? yMax : undefined}
            xMin={isTimeBased ? chartXMin : undefined}
            xMax={isTimeBased ? chartXMax : undefined}
          >
            {!isLoading && <PriceAxis levels={axisLevels} />}
            {!isLoading && <Line lineStrokeActive />}
            {!isLoading && <Tooltip />}
            {!isLoading && <EndDot />}
          </AreaChart>
        ) : null}
        {isLoading && (
          <View
            style={styles.loadingOverlayContainer}
            testID="price-chart-loading"
          >
            <ChartLineSkeleton height={chartHeight} />
          </View>
        )}
        {!isLoading && !chartHasData && (
          <View style={styles.noDataOverlayContainer} pointerEvents="box-none">
            <NoDataOverlay
              chartHeight={chartHeight}
              chartPlaceholderFill={theme.colors.border.muted}
              hasInsufficientData={hasInsufficientData}
            />
          </View>
        )}
      </View>
    </View>
  );
};

export default PriceChart;
