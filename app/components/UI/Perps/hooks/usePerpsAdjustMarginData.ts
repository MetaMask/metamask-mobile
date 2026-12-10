import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import {
  usePerpsLivePositions,
  usePerpsLiveAccount,
  usePerpsLivePrices,
} from './stream';
import { usePerpsMarkets } from './usePerpsMarkets';
import { usePerpsMarginAdjustmentLimits } from './usePerpsMarginAdjustmentLimits';
import { usePerpsNetwork } from './usePerpsNetwork';
import { selectPerpsSelectedAccountAddress } from '../selectors/selectedAccountAddress';
import { formatLiquidationDistance } from '../utils/formatUtils';
import {
  calculateMaxRemovableMargin,
  estimateLiquidationPriceAfterMarginChange,
  MARGIN_ADJUSTMENT_CONFIG,
  type PerpsProviderType,
  type Position,
} from '@metamask/perps-controller';

export interface UsePerpsAdjustMarginDataParams {
  /** Symbol from route params to identify the position */
  symbol: string;
  /** Venue of the route position; the same symbol can be open on two venues. */
  providerId?: PerpsProviderType;
  /** Mode: 'add' or 'remove' */
  mode: 'add' | 'remove';
  /** Current user input amount */
  inputAmount: number;
}

export interface UsePerpsAdjustMarginDataReturn {
  /** Live position data (null if not found) */
  position: Position | null;
  /** Whether position data is still loading */
  isLoading: boolean;
  /** Whether all authoritative position fields are valid for adjustment */
  hasValidPositionData: boolean;
  /** Current margin in position; undefined while unknown */
  currentMargin: number | undefined;
  /** Margin after applying the current input amount; undefined while unknown */
  newMargin: number | undefined;
  /** Position notional value; undefined while unknown */
  positionValue: number | undefined;
  /** Max amount that can be added/removed; undefined while unknown */
  maxAmount: number | undefined;
  /**
   * Largest amount the exchange accepts right now. For remove mode this has no
   * price-move headroom, so a tick after choosing Max does not invalidate it.
   */
  exchangeMaxAmount: number | undefined;
  /** Current liquidation price; undefined while unknown */
  currentLiquidationPrice: number | undefined;
  /** New liquidation price after adjustment; undefined while unknown */
  newLiquidationPrice: number | undefined;
  /**
   * Current liquidation distance from Core `formatLiquidationDistance`, e.g.
   * `"20.00%"`; undefined while either price is unknown.
   */
  currentLiquidationDistance: string | undefined;
  /** New liquidation distance, formatted the same way; undefined while unknown */
  newLiquidationDistance: string | undefined;
  /** Current market price; undefined while unknown */
  currentPrice: number | undefined;
  /** 24h percent change from the price stream; null until available */
  percentChange24h: number | null;
  /** Whether this is add mode */
  isAddMode: boolean;
  /** Position leverage */
  positionLeverage: number;
}

/** Parses a live value; undefined when it is missing or not finite. */
const parseOptionalNumber = (
  value: string | number | null | undefined,
): number | undefined => {
  if (
    value === null ||
    value === undefined ||
    (typeof value === 'string' && value.trim() === '')
  ) {
    return undefined;
  }
  const parsedValue = Number(value);
  return Number.isFinite(parsedValue) ? parsedValue : undefined;
};

const isPositive = (value: number | undefined): value is number =>
  value !== undefined && value > 0;

const parseMaxLeverage = (
  value: string | number | null | undefined,
  fallback: number,
): number =>
  parseOptionalNumber(
    typeof value === 'string' ? value.trim().replace(/x$/i, '') : value,
  ) ?? fallback;

/**
 * Hook for margin adjustment data and calculations
 *
 * This hook encapsulates all business logic for the adjust margin view:
 * - Fetches live position data from WebSocket subscription
 * - Calculates max removable/addable margin
 * - Computes liquidation price changes
 *
 * @param params - Configuration with coin, mode, and input amount
 * @returns Computed values ready for display
 */
export function usePerpsAdjustMarginData(
  params: UsePerpsAdjustMarginDataParams,
): UsePerpsAdjustMarginDataReturn {
  const { symbol, providerId, mode, inputAmount } = params;
  const isAddMode = mode === 'add';

  // Live data subscriptions
  const { positions, isInitialLoading } = usePerpsLivePositions();
  // Full catalog: the grouped list keeps one row per symbol, tagged with the
  // default venue, so a position on the other venue would match nothing.
  const { markets } = usePerpsMarkets({ fullCatalog: true });

  // Find live position for this symbol
  const position = useMemo(
    () =>
      positions?.find(
        (p) =>
          p.symbol === symbol &&
          (!p.providerId || !providerId || p.providerId === providerId),
      ) || null,
    [positions, symbol, providerId],
  );

  const { account } = usePerpsLiveAccount({ providerId: position?.providerId });
  const livePrices = usePerpsLivePrices({
    providerId: position?.providerId,
    symbols: symbol ? [symbol] : [],
    throttleMs: 1000,
  });

  // Get market info for max leverage fallback
  // Prefer the position venue's own row. An untagged row (or any row, when
  // the position has no venue) is only a fallback, so it cannot win over the
  // venue's listing just by coming first.
  const marketInfo = useMemo(() => {
    if (!symbol) return null;
    const venueId = position?.providerId;
    const venueMarket = venueId
      ? markets.find((m) => m.symbol === symbol && m.providerId === venueId)
      : undefined;
    return (
      venueMarket ??
      markets.find((m) => m.symbol === symbol && (!m.providerId || !venueId)) ??
      null
    );
  }, [symbol, markets, position?.providerId]);
  const parsedMaxLeverage = parseMaxLeverage(
    marketInfo?.maxLeverage,
    MARGIN_ADJUSTMENT_CONFIG.FallbackMaxLeverage,
  );
  const maxLeverage =
    parsedMaxLeverage > 0
      ? parsedMaxLeverage
      : MARGIN_ADJUSTMENT_CONFIG.FallbackMaxLeverage;

  // Parse the live position once so every derived calculation uses one snapshot.
  const {
    currentMargin,
    positionValue,
    currentLiquidationPrice,
    positionSize,
    isLong,
    parsedPositionLeverage,
    hasValidPositionData,
  } = useMemo(() => {
    const signedPositionSize = parseOptionalNumber(position?.size);
    const currentMarginValue = parseOptionalNumber(
      position?.allocatedMargin ?? position?.marginUsed,
    );
    const positionValueValue = parseOptionalNumber(position?.positionValue);
    const entryPriceValue = parseOptionalNumber(position?.entryPrice);
    const leverageValue = parseOptionalNumber(position?.leverage?.value);
    return {
      currentMargin: currentMarginValue,
      positionValue: positionValueValue,
      currentLiquidationPrice: parseOptionalNumber(position?.liquidationPrice),
      positionSize:
        signedPositionSize === undefined
          ? undefined
          : Math.abs(signedPositionSize),
      isLong: isPositive(signedPositionSize),
      parsedPositionLeverage: leverageValue,
      hasValidPositionData:
        Boolean(position) &&
        isPositive(currentMarginValue) &&
        isPositive(positionValueValue) &&
        signedPositionSize !== undefined &&
        signedPositionSize !== 0 &&
        isPositive(entryPriceValue) &&
        isPositive(leverageValue),
    };
  }, [position]);

  const currentPrice = useMemo(
    () => parseOptionalNumber(livePrices?.[symbol]?.price),
    [livePrices, symbol],
  );

  // Liquidation triggers on the venue mark. Mid until the mark is known.
  const markPrice = parseOptionalNumber(livePrices?.[symbol]?.markPrice);
  const liquidationReferencePrice =
    markPrice !== undefined && markPrice > 0 ? markPrice : currentPrice;

  const percentChange24h = useMemo(() => {
    const rawPercentChange = Number.parseFloat(
      livePrices?.[symbol]?.percentChange24h ?? '',
    );
    return Number.isFinite(rawPercentChange) ? rawPercentChange : null;
  }, [livePrices, symbol]);

  const spendableBalance = useMemo(
    () => parseOptionalNumber(account?.spendableBalance),
    [account],
  );

  const perpsNetwork = usePerpsNetwork();
  const accountAddress = useSelector(selectPerpsSelectedAccountAddress);
  const limits = usePerpsMarginAdjustmentLimits({
    symbol,
    providerId: position?.providerId,
    contextKey: `${accountAddress ?? ''}|${perpsNetwork}`,
    positionKey: position
      ? [
          position.size,
          position.entryPrice,
          position.leverage?.value,
          (
            Number.parseFloat(position.marginUsed) -
            Number.parseFloat(position.unrealizedPnl)
          ).toFixed(2),
        ].join('|')
      : '',
    enabled: hasValidPositionData,
  });

  const positionLeverage = isPositive(parsedPositionLeverage)
    ? parsedPositionLeverage
    : maxLeverage;

  // The venue's limits. A provider that reports none (Lighter) uses the
  // streamed balance and Core's removable margin. The exchange max has no
  // price-move headroom so it can validate an amount chosen before a tick.
  const { maxAmount, exchangeMaxAmount } = useMemo(() => {
    const removable = (priceMoveBufferRatio?: number) =>
      hasValidPositionData &&
      currentMargin !== undefined &&
      positionSize !== undefined &&
      positionValue !== undefined
        ? calculateMaxRemovableMargin({
            currentMargin,
            positionSize,
            currentPrice,
            positionLeverage,
            notionalValue: positionValue,
            priceMoveBufferRatio,
          })
        : undefined;

    if (limits?.status === 'available') {
      const limit = parseOptionalNumber(
        isAddMode ? limits.maxAdd : limits.maxRemove,
      );
      const exchangeRemovable = removable(0);
      return {
        maxAmount: limit,
        exchangeMaxAmount:
          isAddMode || !limit || exchangeRemovable === undefined
            ? limit
            : Math.max(limit, exchangeRemovable),
      };
    }
    if (limits?.reason !== 'provider') {
      return { maxAmount: undefined, exchangeMaxAmount: undefined };
    }
    if (isAddMode) {
      const addable =
        spendableBalance === undefined
          ? undefined
          : Math.max(0, spendableBalance);
      return { maxAmount: addable, exchangeMaxAmount: addable };
    }
    return { maxAmount: removable(), exchangeMaxAmount: removable(0) };
  }, [
    limits,
    isAddMode,
    spendableBalance,
    hasValidPositionData,
    currentMargin,
    positionSize,
    currentPrice,
    positionLeverage,
    positionValue,
  ]);

  // Calculate new margin after adjustment
  const newMargin = useMemo(() => {
    if (currentMargin === undefined) {
      return undefined;
    }
    if (isAddMode) {
      return currentMargin + inputAmount;
    }
    return Math.max(0, currentMargin - inputAmount);
  }, [isAddMode, currentMargin, inputAmount]);

  // Estimate new liquidation price using anchored + delta approach.
  // Starts from Hyperliquid's actual liquidation price and applies margin delta.
  // To avoid flicker on submit, the view resets inputAmount to 0 immediately,
  // which makes newMargin === currentMargin, returning currentLiquidationPrice.
  const newLiquidationPrice = useMemo(() => {
    if (
      currentLiquidationPrice === undefined ||
      currentMargin === undefined ||
      !isPositive(newMargin) ||
      !isPositive(positionSize)
    ) {
      return currentLiquidationPrice;
    }

    return estimateLiquidationPriceAfterMarginChange({
      isLong,
      currentMargin,
      newMargin,
      positionSize,
      currentLiquidationPrice,
      maxLeverage,
    });
  }, [
    isLong,
    currentMargin,
    newMargin,
    positionSize,
    currentLiquidationPrice,
    maxLeverage,
  ]);

  // Core liquidation distance; undefined while either price is unknown, never
  // 0 ("at liquidation").
  const currentLiquidationDistance = useMemo(
    () =>
      formatLiquidationDistance(
        liquidationReferencePrice,
        currentLiquidationPrice,
      ),
    [liquidationReferencePrice, currentLiquidationPrice],
  );

  const newLiquidationDistance = useMemo(
    () =>
      formatLiquidationDistance(liquidationReferencePrice, newLiquidationPrice),
    [liquidationReferencePrice, newLiquidationPrice],
  );

  return {
    position,
    isLoading: isInitialLoading,
    hasValidPositionData,
    currentMargin,
    newMargin,
    positionValue,
    maxAmount,
    exchangeMaxAmount,
    currentLiquidationPrice,
    newLiquidationPrice,
    currentLiquidationDistance,
    newLiquidationDistance,
    currentPrice,
    percentChange24h,
    isAddMode,
    positionLeverage,
  };
}
