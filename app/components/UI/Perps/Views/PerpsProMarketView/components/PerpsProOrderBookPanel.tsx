import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  Button,
  ButtonSize,
  ButtonVariant,
  ButtonIcon,
  ButtonIconSize,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Skeleton,
  Text,
  TextColor,
  TextVariant,
  FontWeight,
} from '@metamask/design-system-react-native';
import {
  calculateOrderBookAggregationParams,
  getPerpsDisplaySymbol,
  getPerpsOrderBookPriceFormat,
  groupOrderBook,
  type PerpsOrderBookPriceFormat,
  type PerpsProviderType,
} from '@metamask/perps-controller';
import { AnimationDuration } from '@metamask/design-tokens';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Animated as NativeAnimated,
  Easing,
  Pressable,
  View,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { strings } from '../../../../../../../locales/i18n';
import { useHaptics } from '../../../../../../util/haptics';
import { useTheme } from '../../../../../../util/theme';
import { PerpsProMarketViewSelectorsIDs } from '../../../Perps.testIds';
import { useNetworkTier } from '../../../../../../hooks/useNetworkTier';
import { getHardwareTier } from '../../../../../../util/deviceCapability';
import {
  usePerpsLiveOrderBook,
  type OrderBookLevel,
} from '../../../hooks/stream/usePerpsLiveOrderBook';
import { usePerpsOrderBookGrouping } from '../../../hooks/usePerpsOrderBookGrouping';
import type { PerpsMarketDetailSectionState } from '../../../hooks/usePerpsMarketDetailSession';
import { usePerpsOrderBookPreferences } from '../../../hooks/usePerpsOrderBookPreferences';
import {
  usePerpsProOrderBookPosition,
  type PerpsProOrderBookPosition,
} from '../../../hooks/usePerpsProOrderBookPosition';
import {
  formatPerpsFiat,
  formatPerpsOrderBookPrice,
  PRICE_RANGES_UNIVERSAL,
} from '../../../utils/formatUtils';
import {
  calculateGroupingOptions,
  selectDefaultGrouping,
  formatColumnValue,
  formatSpreadPercent,
  getDepthRatio,
  getDepthWidth,
  getOrderBookPriceValue,
  getProOrderBookCadence,
  isSameOrderBookLevel,
  FAST_ORDER_BOOK_LEVELS,
  ORDER_BOOK_AGGREGATED_LEVELS,
  type OrderBookListCurrency,
  type OrderBookListMetric,
} from '../../../utils/orderBookGrouping';
import {
  getPerpsOrderBookSizeOnClickPreference,
  setPerpsOrderBookSizeOnClickPreference,
} from '../../../utils/perpsOrderBookSizeOnClickStorage';
import { isServerAggregatedOrderBookRoute } from '../../../services/aggregatedOrderBookConnection';
import PerpsProOrderBookConfigSheet from './PerpsProOrderBookConfigSheet';
import styles from './PerpsProOrderBookPanel.styles';

const DEPTH_BAR_OPACITY = 0.15;

/**
 * Rows rendered per side of the ladder, for every venue. Hyperliquid's fast
 * aggregated stream already caps its book at this depth, so the ladder
 * (asks + spread + bids) is about as tall as the order form beside it. Other
 * venues (Lighter) serve whatever `levels` is asked for, so the depth is capped
 * here too; without it their 20-level book stretches the column far past the
 * form and pushes the tabs below it down the page (TAT-4990).
 */
const PRO_ORDER_BOOK_LADDER_LEVELS = FAST_ORDER_BOOK_LEVELS;

type OrderBookViewMode = 'default' | 'buy' | 'sell';

export interface PerpsProOrderBookPanelProps {
  /** Market symbol (e.g. 'BTC', 'xyz:TSLA'). */
  symbol: string;
  /** Venue whose book to show. Omit to follow the default venue. */
  providerId?: PerpsProviderType;
  /**
   * Fallback mid/market price used to derive grouping options before the raw
   * order book produces its own mid.
   */
  marketPrice?: number;
  /** Asset base-size decimal precision (Hyperliquid `szDecimals`). */
  szDecimals?: number;
  /** Whether the selected provider/network context has reinitialized. */
  isMarketContextReady?: boolean;
  /** Changes whenever the active stream generation changes. */
  marketContextKey?: string;
  /**
   * Called when a ladder row is tapped (limit-price prefills). `size` is the
   * row's base size, passed only when "Set order book size on click" is on.
   */
  onSelectPrice?: (price: string, size?: string) => void;
  /** Hides the order-book column so the order form can go full width. */
  onCollapse?: () => void;
  onResolvedStateChange?: (
    symbol: string,
    state: PerpsMarketDetailSectionState,
  ) => void;
}

/**
 * The row cannot be two equal halves. The order-book column is a fixed 132px
 * (`PRO_ORDER_BOOK_COLUMN_WIDTH`), so equal halves give each side 62px, and a
 * sub-cent price needs more than that: kPEPE renders "$0.002645" — nine
 * characters at the 1e-6 grouping step — and got ellipsised to "$0.0026…",
 * which makes every ladder row read the same (TAT-3713).
 *
 * The value side is the one with room to give: `formatColumnValue` compacts
 * anything at or above 1,000 to K/M/B/T, so it never exceeds ~7 characters.
 * Sizing it to its content and letting the price take the remainder keeps both
 * whole. Each side still keeps single-line text, so the extreme case degrades
 * to a truncated price rather than a row that wraps or overflows.
 */
const PRICE_COLUMN_CLASS = 'relative z-10 flex-1';
const PRICE_COLUMN_CLASS_MIRRORED = 'relative z-10 flex-1 text-right';
const VALUE_COLUMN_CLASS = 'relative z-10 shrink-0 text-right';
const VALUE_COLUMN_CLASS_MIRRORED = 'relative z-10 shrink-0';

interface OrderBookRowProps {
  level: OrderBookLevel;
  side: 'bid' | 'ask';
  currency: OrderBookListCurrency;
  metric: OrderBookListMetric;
  /** Denominator the depth bar is scaled against, matching `metric`. */
  depthMax: number;
  depthBarColor: string;
  szDecimals?: number;
  priceFormat: PerpsOrderBookPriceFormat | null;
  onSelectPrice?: (price: string, size: string) => void;
  /** Side the order-book column is pinned to; mirrors the row when 'left'. */
  layout: PerpsProOrderBookPosition;
  /** Whether depth bar changes animate (off on low-end, slow-network devices). */
  animateDepth: boolean;
  testID: string;
}

const OrderBookRow = ({
  level,
  side,
  currency,
  metric,
  depthMax,
  depthBarColor,
  szDecimals,
  priceFormat,
  onSelectPrice,
  layout,
  animateDepth,
  testID,
}: OrderBookRowProps) => {
  const isMirrored = layout === 'left';
  const depthWidth = getDepthWidth(level, depthMax, metric);
  const isBid = side === 'bid';
  const sideColor = isBid ? TextColor.SuccessDefault : TextColor.ErrorDefault;

  // Ladder rows are reused positionally across live ticks (see key comment
  // below), so this same instance's width target changes as new data
  // arrives — animate that change instead of snapping the bar. The native
  // driver scales the bar on the UI thread; a JS-driven animation committed
  // the whole shadow tree on every frame, and a live book keeps several bars
  // animating at once. The lazy initializer creates the value once per row.
  const [depthScale] = useState(
    () => new NativeAnimated.Value(depthWidth / 100),
  );
  useEffect(() => {
    const animation = NativeAnimated.timing(depthScale, {
      toValue: depthWidth / 100,
      duration: animateDepth ? AnimationDuration.Fast : 0,
      easing: Easing.inOut(Easing.quad),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [animateDepth, depthWidth, depthScale]);

  const priceLabel = formatPerpsOrderBookPrice(level.price, priceFormat);

  const priceCell = (
    <Text
      key="price"
      variant={TextVariant.BodyXs}
      fontWeight={FontWeight.Medium}
      color={sideColor}
      numberOfLines={1}
      className={isMirrored ? PRICE_COLUMN_CLASS_MIRRORED : PRICE_COLUMN_CLASS}
      testID={`${testID}-price`}
    >
      {priceLabel}
    </Text>
  );
  const valueCell = (
    <Text
      key="value"
      variant={TextVariant.BodyXs}
      fontWeight={FontWeight.Medium}
      color={sideColor}
      numberOfLines={1}
      className={isMirrored ? VALUE_COLUMN_CLASS_MIRRORED : VALUE_COLUMN_CLASS}
      testID={`${testID}-value`}
    >
      {formatColumnValue(level, currency, metric, szDecimals)}
    </Text>
  );
  const cells = isMirrored ? [valueCell, priceCell] : [priceCell, valueCell];

  const content = (
    <>
      <NativeAnimated.View
        pointerEvents="none"
        testID={`${testID}-depth-bar`}
        style={[
          styles.depthBar,
          isMirrored ? styles.depthBarFromLeft : styles.depthBarFromRight,
          {
            backgroundColor: depthBarColor,
            opacity: DEPTH_BAR_OPACITY,
            transform: [{ scaleX: depthScale }],
          },
        ]}
      />
      {cells}
    </>
  );

  if (onSelectPrice) {
    return (
      <Pressable
        onPress={() => onSelectPrice(level.price, level.size)}
        accessibilityRole="button"
        accessibilityLabel={strings('perps.order_book.use_price', {
          price: priceLabel,
        })}
        testID={testID}
        style={styles.interactiveRow}
      >
        <Box
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Center}
          className="relative h-full gap-2"
        >
          {content}
        </Box>
      </Pressable>
    );
  }

  return (
    <Box
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Center}
      className="relative h-8 gap-2"
      testID={testID}
    >
      {content}
    </Box>
  );
};

const areOrderBookRowPropsEqual = (
  previous: OrderBookRowProps,
  next: OrderBookRowProps,
): boolean => {
  const { level: previousLevel, ...previousRest } = previous;
  const { level: nextLevel, ...nextRest } = next;
  return (
    isSameOrderBookLevel(previousLevel, nextLevel) &&
    (Object.keys(nextRest) as (keyof typeof nextRest)[]).every(
      (key) => previousRest[key] === nextRest[key],
    )
  );
};

const MemoizedOrderBookRow = React.memo(
  OrderBookRow,
  areOrderBookRowPropsEqual,
);

/**
 * Buy/sell depth-ratio bars. Widths animate on change instead of snapping,
 * since the ratio recomputes on every live order-book tick.
 */
const DepthRatioBars = ({
  buyPercent,
  sellPercent,
  buyColor,
  sellColor,
  animate,
}: {
  buyPercent: number;
  sellPercent: number;
  buyColor: string;
  sellColor: string;
  /** Whether changes animate; same policy as the ladder depth bars. */
  animate: boolean;
}) => {
  const buyPercentSv = useSharedValue(buyPercent);
  const sellPercentSv = useSharedValue(sellPercent);

  useEffect(() => {
    const duration = animate ? AnimationDuration.Fast : 0;
    buyPercentSv.value = withTiming(buyPercent, { duration });
    sellPercentSv.value = withTiming(sellPercent, { duration });
  }, [animate, buyPercent, sellPercent, buyPercentSv, sellPercentSv]);

  const buyBarStyle = useAnimatedStyle(() => ({
    width: `${buyPercentSv.value}%`,
  }));
  const sellBarStyle = useAnimatedStyle(() => ({
    width: `${sellPercentSv.value}%`,
  }));

  return (
    <>
      <Animated.View
        style={[styles.ratioBar, buyBarStyle, { backgroundColor: buyColor }]}
      />
      <Animated.View
        style={[styles.ratioBar, sellBarStyle, { backgroundColor: sellColor }]}
      />
    </>
  );
};

/**
 * View-toggle glyph: four left-aligned descending bars. Colors reflect the
 * active view (green = buy, red = sell), matching Extension's order-book
 * view toggle.
 */
const OrderBookViewIcon = ({
  mode,
  buyColor,
  sellColor,
}: {
  mode: OrderBookViewMode;
  buyColor: string;
  sellColor: string;
}) => {
  const colors: [string, string, string, string] =
    mode === 'buy'
      ? [buyColor, buyColor, buyColor, buyColor]
      : mode === 'sell'
        ? [sellColor, sellColor, sellColor, sellColor]
        : [buyColor, buyColor, sellColor, sellColor];
  const widths = [18, 14, 10, 6] as const;

  return (
    <Box flexDirection={BoxFlexDirection.Column} className="gap-0.5">
      {widths.map((width, index) => (
        <View
          key={width}
          style={[
            styles.viewToggleBar,
            {
              width,
              backgroundColor: colors[index],
            },
          ]}
        />
      ))}
    </Box>
  );
};

/**
 * Skeleton ladder matching loaded layout: 5 ask rows + spread + 5 bid rows +
 * depth-ratio footer (Hyperliquid fast book ≤5 levels/side). Keeps header /
 * column chrome mounted so height stays stable while data loads.
 */
const OrderBookLadderSkeleton = ({ testID }: { testID: string }) => {
  const rowIndexes = useMemo(
    () => Array.from({ length: FAST_ORDER_BOOK_LEVELS }, (_, index) => index),
    [],
  );

  return (
    <Box
      flexDirection={BoxFlexDirection.Column}
      testID={`${testID}-skeleton`}
      accessibilityState={{ busy: true }}
    >
      {rowIndexes.map((index) => (
        <Box
          // eslint-disable-next-line react/no-array-index-key
          key={`ask-skeleton-${index}`}
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Center}
          justifyContent={BoxJustifyContent.Between}
          style={styles.interactiveRow}
        >
          <Skeleton height={12} width="42%" />
          <Skeleton height={12} width="32%" />
        </Box>
      ))}

      {/* Spread row: value only, right-aligned (no label). */}
      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        justifyContent={BoxJustifyContent.End}
        className="h-8"
      >
        <Skeleton height={12} width="48%" />
      </Box>

      {rowIndexes.map((index) => (
        <Box
          // eslint-disable-next-line react/no-array-index-key
          key={`bid-skeleton-${index}`}
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Center}
          justifyContent={BoxJustifyContent.Between}
          style={styles.interactiveRow}
        >
          <Skeleton height={12} width="42%" />
          <Skeleton height={12} width="32%" />
        </Box>
      ))}

      <Box flexDirection={BoxFlexDirection.Column} className="gap-1 pb-1 pt-2">
        <Skeleton height={4} width="100%" className="rounded-full" />
        <Box
          flexDirection={BoxFlexDirection.Row}
          justifyContent={BoxJustifyContent.Between}
          className="w-full"
        >
          <Skeleton height={12} width={52} />
          <Skeleton height={12} width={52} />
        </Box>
      </Box>
    </Box>
  );
};

/**
 * Pro-mode order book column — live bid/ask ladder with depth bars.
 *
 * Mirrors Extension's `PerpsOrderBook`: raw book on the shared controller
 * socket (mid / spread) + server-aggregated book on a dedicated
 * `AggregatedOrderBookConnection` (ladder rows).
 */
const PerpsProOrderBookPanel = ({
  symbol,
  providerId,
  marketPrice,
  szDecimals,
  isMarketContextReady = true,
  marketContextKey = '',
  onSelectPrice,
  onCollapse,
  onResolvedStateChange,
}: PerpsProOrderBookPanelProps) => {
  const testID = PerpsProMarketViewSelectorsIDs.ORDER_BOOK_PANEL;
  const displaySymbol = getPerpsDisplaySymbol(symbol);
  const { colors } = useTheme();
  const { playSelection } = useHaptics();
  const buyColor = colors.success.default;
  const sellColor = colors.error.default;

  const { preferences: orderBookPreferences, setOrderBookPreferences } =
    usePerpsOrderBookPreferences();
  const currency = orderBookPreferences.currency;
  const metric = orderBookPreferences.metric;
  const [viewMode, setViewMode] = useState<OrderBookViewMode>('default');
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [isSizeOnClickEnabled, setIsSizeOnClickEnabled] = useState(
    getPerpsOrderBookSizeOnClickPreference,
  );

  const handleCollapse = useCallback(() => {
    if (!onCollapse) {
      return;
    }
    playSelection().catch(() => undefined);
    onCollapse();
  }, [onCollapse, playSelection]);

  const handleOpenConfig = useCallback(() => {
    playSelection().catch(() => undefined);
    setIsConfigOpen(true);
  }, [playSelection]);

  const { savedGrouping, saveGrouping } = usePerpsOrderBookGrouping(
    symbol,
    providerId,
  );
  const { orderBookPosition, setOrderBookPosition } =
    usePerpsProOrderBookPosition();
  const [selectedGrouping, setSelectedGrouping] = useState<number | null>(
    savedGrouping ?? null,
  );

  // Local grouping must follow the active market. Without this, a prior
  // market's selection can stick when its value still appears in the new
  // options list and override that asset's saved/default grouping.
  useEffect(() => {
    setSelectedGrouping(savedGrouping ?? null);
  }, [symbol, savedGrouping]);

  const handleCycleViewMode = useCallback(() => {
    setViewMode((current) => {
      if (current === 'default') {
        return 'buy';
      }
      if (current === 'buy') {
        return 'sell';
      }
      return 'default';
    });
  }, []);

  const showBids = viewMode !== 'sell';
  const showAsks = viewMode !== 'buy';

  let viewModeAccessibilityValue = strings('perps.order_book.view_mode_both');
  if (viewMode === 'buy') {
    viewModeAccessibilityValue = strings('perps.order_book.view_mode_bids');
  } else if (viewMode === 'sell') {
    viewModeAccessibilityValue = strings('perps.order_book.view_mode_asks');
  }

  // UX matrix (app/util/deviceCapability/README.md): the tiers are read
  // separately, and a `null` tier keeps the product default.
  const networkTier = useNetworkTier();
  const bookCadence = getProOrderBookCadence({
    hardwareTier: getHardwareTier(),
    networkTier,
  });
  // RN Animated ignores the system Reduce Motion setting, so snap the depth
  // bars ourselves when it is on.
  const reduceMotion = useReducedMotion();
  const animateDepth = bookCadence.animateDepth && !reduceMotion;

  // Raw, full-precision book — mid price + spread (shared controller socket).
  const { orderBook: rawOrderBook, dataSymbol: rawOrderBookSymbol } =
    usePerpsLiveOrderBook({
      symbol,
      providerId,
      enabled: Boolean(symbol) && isMarketContextReady,
      resetKey: marketContextKey,
      // Leave nSigFigs at default 5 / no mantissa so this stays full-precision
      // relative to the aggregated channel's coarser grouping.
      levels: ORDER_BOOK_AGGREGATED_LEVELS,
      throttleMs: bookCadence.throttleMs,
    });

  const midPriceValue = useMemo<number | null>(() => {
    const orderBookMid = Number.parseFloat(
      rawOrderBookSymbol === symbol ? (rawOrderBook?.midPrice ?? '') : '',
    );
    if (Number.isFinite(orderBookMid) && orderBookMid > 0) {
      return orderBookMid;
    }
    if (typeof marketPrice === 'number' && marketPrice > 0) {
      return marketPrice;
    }
    return null;
  }, [marketPrice, rawOrderBook?.midPrice, rawOrderBookSymbol, symbol]);

  // No mid price, no ladder: a ladder derived from 0 is the wrong scale.
  const groupingOptions = useMemo(
    () =>
      midPriceValue === null ? [] : calculateGroupingOptions(midPriceValue),
    [midPriceValue],
  );

  const currentGrouping = useMemo(() => {
    if (
      selectedGrouping !== null &&
      groupingOptions.includes(selectedGrouping)
    ) {
      return selectedGrouping;
    }
    if (
      savedGrouping !== undefined &&
      groupingOptions.includes(savedGrouping)
    ) {
      return savedGrouping;
    }
    return groupingOptions.length
      ? selectDefaultGrouping(groupingOptions)
      : null;
  }, [selectedGrouping, groupingOptions, savedGrouping]);

  const aggregationParams = useMemo(() => {
    if (!currentGrouping || !midPriceValue) {
      return { nSigFigs: 5 as const };
    }
    return calculateOrderBookAggregationParams(currentGrouping, midPriceValue);
  }, [currentGrouping, midPriceValue]);

  // One shared price format for the whole ladder, derived from the grouping
  // step — see Core's `getPerpsOrderBookPriceFormat` for why per-row magnitude
  // formatting is not usable here.
  const computedPriceFormat = useMemo(
    () =>
      getPerpsOrderBookPriceFormat(currentGrouping, {
        midPrice: midPriceValue,
        szDecimals,
      }),
    [currentGrouping, midPriceValue, szDecimals],
  );
  // Ladder rows compare props by identity. The mid price moves on most ticks
  // while the format's figures stay the same, so keep one object until they
  // change; a new object every tick re-rendered every row.
  const priceDivisor = computedPriceFormat?.divisor;
  const priceSuffix = computedPriceFormat?.suffix;
  const priceDecimals = computedPriceFormat?.decimals;
  const priceFormat = useMemo<PerpsOrderBookPriceFormat | null>(
    () =>
      priceDivisor === undefined ||
      priceSuffix === undefined ||
      priceDecimals === undefined
        ? null
        : {
            divisor: priceDivisor,
            suffix: priceSuffix,
            decimals: priceDecimals,
          },
    [priceDivisor, priceSuffix, priceDecimals],
  );

  const handleSelectPrice = useCallback(
    (price: string, size: string) => {
      if (!onSelectPrice) {
        return;
      }
      playSelection().catch(() => undefined);
      // Fill the price the tapped row displayed rather than the venue's raw
      // level: the ladder renders every price at `priceFormat`'s precision, so
      // a level with more decimals than that would fill a decimal the market
      // price never shows.
      const selectedPrice = getOrderBookPriceValue(price, priceFormat);
      if (isSizeOnClickEnabled) {
        onSelectPrice(selectedPrice, size);
        return;
      }
      onSelectPrice(selectedPrice);
    },
    [isSizeOnClickEnabled, onSelectPrice, playSelection, priceFormat],
  );
  const rowSelectPrice = onSelectPrice ? handleSelectPrice : undefined;

  // Server-aggregated book on its own dedicated socket (does not disturb raw).
  const {
    orderBook: aggregatedOrderBook,
    dataSymbol: aggregatedOrderBookSymbol,
    isLoading: isInitialLoading,
    connectionStatus,
    reconnect,
  } = usePerpsLiveOrderBook({
    symbol,
    providerId,
    channel: 'orderBookAggregated',
    enabled: Boolean(symbol) && isMarketContextReady,
    resetKey: marketContextKey,
    levels: PRO_ORDER_BOOK_LADDER_LEVELS,
    nSigFigs: aggregationParams.nSigFigs,
    mantissa: aggregationParams.mantissa,
    throttleMs: bookCadence.throttleMs,
  });

  const grouped = useMemo(
    () =>
      aggregatedOrderBook
        ? groupOrderBook(
            aggregatedOrderBook,
            isServerAggregatedOrderBookRoute(providerId)
              ? null
              : currentGrouping,
            PRO_ORDER_BOOK_LADDER_LEVELS,
          )
        : null,
    [aggregatedOrderBook, providerId, currentGrouping],
  );

  const readinessBaselineRef = useRef({
    contextKey: marketContextKey,
    updatedAt: null as number | null,
  });
  useEffect(() => {
    if (readinessBaselineRef.current.contextKey === marketContextKey) {
      return;
    }
    readinessBaselineRef.current = {
      contextKey: marketContextKey,
      updatedAt: aggregatedOrderBook?.lastUpdated ?? null,
    };
  }, [aggregatedOrderBook?.lastUpdated, marketContextKey]);

  // Asks render above the spread, farthest-to-closest top to bottom (highest
  // ask first) — the standard order-book convention, with the ask nearest
  // the spread sitting right above it.
  const reversedAsks = useMemo(
    () => (grouped ? [...grouped.asks].reverse() : []),
    [grouped],
  );

  const depthRatio = useMemo(
    () => (grouped ? getDepthRatio(grouped.bids, grouped.asks) : null),
    [grouped],
  );

  // Listing by Size measures each level against the largest single level;
  // listing by Total measures it against the deepest cumulative total.
  const depthMax =
    metric === 'size' ? (grouped?.maxSize ?? 0) : (grouped?.maxTotal ?? 0);

  const spreadDisplay = useMemo(() => {
    if (!rawOrderBook || rawOrderBookSymbol !== symbol) {
      return null;
    }
    const spread = Number.parseFloat(rawOrderBook.spread);
    const spreadPercent = Number.parseFloat(rawOrderBook.spreadPercentage);
    if (!Number.isFinite(spread) || !Number.isFinite(spreadPercent)) {
      return null;
    }
    return `${formatPerpsFiat(spread, {
      ranges: PRICE_RANGES_UNIVERSAL,
    })} (${formatSpreadPercent(spreadPercent)})`;
  }, [rawOrderBook, rawOrderBookSymbol, symbol]);

  const handleApplyConfig = useCallback(
    (next: {
      currency: OrderBookListCurrency;
      metric: OrderBookListMetric;
      grouping: number;
      layout: PerpsProOrderBookPosition;
      sizeOnClick: boolean;
    }) => {
      setOrderBookPreferences({
        currency: next.currency,
        metric: next.metric,
      });
      setSelectedGrouping(next.grouping);
      saveGrouping(next.grouping);
      setOrderBookPosition(next.layout);
      setIsSizeOnClickEnabled(next.sizeOnClick);
      setPerpsOrderBookSizeOnClickPreference(next.sizeOnClick);
    },
    [saveGrouping, setOrderBookPosition, setOrderBookPreferences],
  );

  const isOrderBookForCurrentSymbol = aggregatedOrderBookSymbol === symbol;
  const hasFreshContextDelivery =
    readinessBaselineRef.current.contextKey === marketContextKey &&
    (readinessBaselineRef.current.updatedAt === null ||
      readinessBaselineRef.current.updatedAt !==
        aggregatedOrderBook?.lastUpdated);
  const hasLadder = Boolean(
    isMarketContextReady &&
      isOrderBookForCurrentSymbol &&
      hasFreshContextDelivery &&
      grouped &&
      (grouped.bids.length > 0 || grouped.asks.length > 0),
  );
  const hasConnectionError =
    isOrderBookForCurrentSymbol && connectionStatus === 'error';
  // Skeleton only when we have no ladder yet (initial connect / reconnect).
  // Avoids collapsing the column into a short "Loading..." message.
  const showSkeleton =
    !hasConnectionError &&
    !hasLadder &&
    (!isMarketContextReady ||
      !isOrderBookForCurrentSymbol ||
      !hasFreshContextDelivery ||
      isInitialLoading ||
      connectionStatus === 'connecting');
  const showEmptyPlaceholder =
    !showSkeleton && (hasConnectionError || !hasLadder);

  useEffect(() => {
    onResolvedStateChange?.(symbol, 'loading');
  }, [marketContextKey, onResolvedStateChange, symbol]);
  useEffect(() => {
    if (!isMarketContextReady) {
      onResolvedStateChange?.(symbol, 'loading');
      return;
    }
    if (!isOrderBookForCurrentSymbol) {
      onResolvedStateChange?.(symbol, 'loading');
      return;
    }
    let state: PerpsMarketDetailSectionState = 'loading';
    if (hasConnectionError) {
      state = 'error';
    } else if (hasLadder) {
      state = 'content';
    } else if (!showSkeleton) {
      state = 'empty';
    }
    onResolvedStateChange?.(symbol, state);
  }, [
    hasConnectionError,
    hasLadder,
    isMarketContextReady,
    isOrderBookForCurrentSymbol,
    onResolvedStateChange,
    showSkeleton,
    symbol,
  ]);

  let placeholderMessage = strings('perps.order_book.no_data');
  if (hasConnectionError) {
    placeholderMessage = strings('perps.order_book.connection_error');
  }

  // Use "$" instead of "USD" so "Total ($)" fits the fixed 132px Pro order-book
  // column without ellipsizing to "Total (U…" (TAT-3774). Settings still say USD.
  const unitLabel = currency === 'usd' ? '$' : displaySymbol;
  const metricLabel =
    metric === 'total'
      ? strings('perps.order_book.total')
      : strings('perps.order_book.size');

  const isLadderMirrored = orderBookPosition === 'left';
  const priceHeader = (
    <Text
      key="price"
      variant={TextVariant.BodyXs}
      fontWeight={FontWeight.Medium}
      color={TextColor.TextAlternative}
      numberOfLines={1}
      className={isLadderMirrored ? 'flex-1 text-right' : 'flex-1'}
      testID={`${testID}-column-header-price`}
    >
      {strings('perps.order_book.price')}
    </Text>
  );
  const valueHeader = (
    <Text
      key="value"
      variant={TextVariant.BodyXs}
      fontWeight={FontWeight.Medium}
      color={TextColor.TextAlternative}
      numberOfLines={1}
      className={isLadderMirrored ? 'shrink-0' : 'shrink-0 text-right'}
      testID={`${testID}-column-header-value`}
    >
      {`${metricLabel} (${unitLabel})`}
    </Text>
  );
  const columnHeaders = isLadderMirrored
    ? [valueHeader, priceHeader]
    : [priceHeader, valueHeader];

  return (
    <Box
      testID={testID}
      flexDirection={BoxFlexDirection.Column}
      collapsable={false}
      className="w-full py-2"
    >
      {/* Header: collapse stays on the leading edge while settings stays flush
          with the ladder's trailing edge. */}
      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        justifyContent={BoxJustifyContent.Between}
        className="pb-1"
        testID={`${testID}-header`}
        accessible={false}
      >
        {/* Buy/sell-only view-toggle hidden for now (2026-07-30): the ladder
            only ever shows ~5 rows/side today, so filtering to one side adds
            little value. Logic (viewMode/handleCycleViewMode/showBids/
            showAsks) is kept as-is so the button can be restored later by
            un-gating this block. */}
        {false && (
          <Pressable
            onPress={handleCycleViewMode}
            accessibilityRole="button"
            accessibilityLabel={strings('perps.order_book.view_toggle')}
            accessibilityValue={{ text: viewModeAccessibilityValue }}
            testID={`${testID}-view-toggle`}
            hitSlop={8}
            style={styles.viewToggleButton}
          >
            <OrderBookViewIcon
              mode={viewMode}
              buyColor={buyColor}
              sellColor={sellColor}
            />
          </Pressable>
        )}
        <Box testID={`${testID}-header-leading`} accessible={false}>
          {onCollapse ? (
            <ButtonIcon
              iconName={IconName.Collapse}
              accessibilityLabel={strings('perps.order_book.collapse')}
              size={ButtonIconSize.Md}
              onPress={handleCollapse}
              testID={PerpsProMarketViewSelectorsIDs.ORDER_BOOK_COLLAPSE_BUTTON}
            />
          ) : null}
        </Box>
        <Box
          className="-mr-1"
          testID={`${testID}-header-trailing`}
          accessible={false}
        >
          <ButtonIcon
            iconName={IconName.Setting}
            accessibilityLabel={strings('perps.order_book.config_title')}
            size={ButtonIconSize.Md}
            onPress={handleOpenConfig}
            testID={`${testID}-grouping-trigger`}
          />
        </Box>
      </Box>

      {/* Column headers, mirrored with the ladder rows below. */}
      <Box
        flexDirection={BoxFlexDirection.Row}
        className="gap-2 pb-1"
        testID={`${testID}-column-headers`}
      >
        {columnHeaders}
      </Box>

      {/* Ladder */}
      {showSkeleton ? (
        <OrderBookLadderSkeleton testID={testID} />
      ) : showEmptyPlaceholder || !grouped ? (
        <Box
          flexDirection={BoxFlexDirection.Column}
          alignItems={BoxAlignItems.Center}
          justifyContent={BoxJustifyContent.Center}
          className="gap-3 px-2 py-8"
          testID={hasConnectionError ? `${testID}-connection-error` : undefined}
        >
          <Text
            variant={TextVariant.BodySm}
            color={TextColor.TextAlternative}
            className="text-center"
          >
            {placeholderMessage}
          </Text>
          {hasConnectionError && (
            <Button
              variant={ButtonVariant.Secondary}
              size={ButtonSize.Sm}
              onPress={reconnect}
              testID={`${testID}-reconnect`}
            >
              {strings('perps.order_book.reconnect')}
            </Button>
          )}
        </Box>
      ) : (
        <Box flexDirection={BoxFlexDirection.Column}>
          {showAsks && (
            <Box flexDirection={BoxFlexDirection.Column}>
              {reversedAsks.map((level, index) => (
                <MemoizedOrderBookRow
                  // Key by ladder rank, not price — positional slots reused
                  // across live ticks avoid remounts (same as Extension).
                  // eslint-disable-next-line react/no-array-index-key
                  key={`ask-${index}`}
                  level={level}
                  side="ask"
                  currency={currency}
                  metric={metric}
                  depthMax={depthMax}
                  depthBarColor={sellColor}
                  szDecimals={szDecimals}
                  priceFormat={priceFormat}
                  onSelectPrice={rowSelectPrice}
                  layout={orderBookPosition}
                  animateDepth={animateDepth}
                  testID={`${testID}-ask-row-${index}`}
                />
              ))}
            </Box>
          )}

          {/* Figma drops the "Spread" label and right-aligns the value on its
              own, giving the figures the full column width. The row still
              carries the label for screen readers, which would otherwise get
              a bare amount with no indication of what it measures. */}
          <Box
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Center}
            className="h-8"
            testID={`${testID}-spread`}
          >
            {spreadDisplay ? (
              <Text
                variant={TextVariant.BodyXs}
                fontWeight={FontWeight.Medium}
                color={TextColor.TextDefault}
                numberOfLines={1}
                className="flex-1 text-right"
                accessibilityLabel={strings('perps.order_book.spread_value', {
                  value: spreadDisplay,
                })}
              >
                {spreadDisplay}
              </Text>
            ) : null}
          </Box>

          {showBids && (
            <Box flexDirection={BoxFlexDirection.Column}>
              {grouped.bids.map((level, index) => (
                <MemoizedOrderBookRow
                  // eslint-disable-next-line react/no-array-index-key
                  key={`bid-${index}`}
                  level={level}
                  side="bid"
                  currency={currency}
                  metric={metric}
                  depthMax={depthMax}
                  depthBarColor={buyColor}
                  szDecimals={szDecimals}
                  priceFormat={priceFormat}
                  onSelectPrice={rowSelectPrice}
                  layout={orderBookPosition}
                  animateDepth={animateDepth}
                  testID={`${testID}-bid-row-${index}`}
                />
              ))}
            </Box>
          )}
        </Box>
      )}

      {/* Buy/Sell depth ratio */}
      {depthRatio ? (
        <Box
          flexDirection={BoxFlexDirection.Column}
          className="gap-1 pb-1 pt-2"
          testID={`${testID}-ratio`}
        >
          <Box
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Center}
            className="w-full gap-1"
            accessibilityLabel={strings('perps.order_book.depth_ratio', {
              buy: String(depthRatio.buyPercent),
              sell: String(depthRatio.sellPercent),
            })}
          >
            <DepthRatioBars
              buyPercent={depthRatio.buyPercent}
              sellPercent={depthRatio.sellPercent}
              buyColor={buyColor}
              sellColor={sellColor}
              animate={animateDepth}
            />
          </Box>
          {/* Figma renders the buy/sell sides as "+ 80%" / "− 20%" rather than
              spelled-out labels, to reduce clutter in the narrow column. The
              sign glyph carries no meaning to a screen reader, so each side
              keeps the spelled-out label as its accessibility label. */}
          <Box
            flexDirection={BoxFlexDirection.Row}
            justifyContent={BoxJustifyContent.Between}
            className="w-full"
          >
            <Box
              flexDirection={BoxFlexDirection.Row}
              alignItems={BoxAlignItems.Center}
              className="gap-0.5"
              accessible
              accessibilityLabel={strings('perps.order_book.buy_percent', {
                percent: String(depthRatio.buyPercent),
              })}
              testID={`${testID}-buy-percent`}
            >
              <Icon
                name={IconName.Add}
                size={IconSize.Xs}
                color={IconColor.SuccessDefault}
              />
              <Text
                variant={TextVariant.BodyXs}
                fontWeight={FontWeight.Medium}
                color={TextColor.SuccessDefault}
              >
                {`${depthRatio.buyPercent}%`}
              </Text>
            </Box>
            <Box
              flexDirection={BoxFlexDirection.Row}
              alignItems={BoxAlignItems.Center}
              className="gap-0.5"
              accessible
              accessibilityLabel={strings('perps.order_book.sell_percent', {
                percent: String(depthRatio.sellPercent),
              })}
              testID={`${testID}-sell-percent`}
            >
              <Icon
                name={IconName.Minus}
                size={IconSize.Xs}
                color={IconColor.ErrorDefault}
              />
              <Text
                variant={TextVariant.BodyXs}
                fontWeight={FontWeight.Medium}
                color={TextColor.ErrorDefault}
              >
                {`${depthRatio.sellPercent}%`}
              </Text>
            </Box>
          </Box>
        </Box>
      ) : null}

      <PerpsProOrderBookConfigSheet
        isVisible={isConfigOpen}
        baseSymbol={displaySymbol}
        currency={currency}
        metric={metric}
        grouping={currentGrouping}
        groupingOptions={groupingOptions}
        layout={orderBookPosition}
        sizeOnClick={isSizeOnClickEnabled}
        onApply={handleApplyConfig}
        onClose={() => setIsConfigOpen(false)}
        testID={`${testID}-config-sheet`}
      />
    </Box>
  );
};

export default PerpsProOrderBookPanel;
