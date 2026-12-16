import {
  getPresentedOriginalMetamaskFeeRate,
  getPerpsFeeDiscount,
  type PerpsFeeDiscountKind,
} from '../utils/feeDiscount';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import Engine from '../../../../core/Engine';
import { DevLogger } from '../../../../core/SDKConnect/utils/DevLogger';
import { selectSelectedAccountGroupEvmInternalAccount } from '../../../../selectors/multichainAccounts/accountTreeController';
import { selectChainId } from '../../../../selectors/networkController';

import { setMeasurement } from '@sentry/react-native';
import performance from 'react-native-performance';
import {
  EstimatePointsDto,
  EstimatedPointsDto,
} from '../../../../core/Engine/controllers/rewards-controller/types';
import {
  PerpsMeasurementName,
  PERFORMANCE_CONFIG,
  PERPS_DISPLAY_PRECISION,
  formatAccountToCaipAccountId,
  type OrderType,
  type PerpsFeeSource,
  type PerpsProviderType,
} from '@metamask/perps-controller';
import { formatPercentage } from '../utils/formatUtils';
import { determineMakerStatus } from '../utils/orderUtils';
import {
  getStreamManagerInstance,
  usePerpsStream,
  type PerpsStreamManager,
} from '../providers/PerpsStreamManager';

// Enhanced cache for points calculation - stores everything needed to calculate locally
let pointsCalculationCache: {
  address: string;
  bonusBips: number | undefined;
  basePointsPerDollar: number; // Derived from first API call
  timestamp: number;
  ttl: number;
} | null = null;

/**
 * Fee calculation result with loading states
 */
export interface OrderFeesResult {
  /** Total fee in USD (protocol + MetaMask); undefined while the rate is unknown */
  totalFee: number | undefined;
  /** Total fee rate as decimal (protocol + MetaMask) - undefined means unavailable/error state */
  totalFeeRate: number | undefined;
  /**
   * Total fee in USD **before** the MetaMask VIP discount is applied.
   * Equals `totalFee` when no discount is in effect. Consumers use this to
   * display a struck-through "original" fee alongside the discounted one.
   */
  undiscountedTotalFee: number | undefined;
  /** Protocol trading fee in USD; undefined while the rate is unknown */
  protocolFee: number | undefined;
  /** MetaMask service fee in USD; undefined while the rate is unknown */
  metamaskFee: number | undefined;
  /** Protocol fee rate as decimal (e.g., 0.00045 for 0.045%) - undefined means unavailable/error state */
  protocolFeeRate: number | undefined;
  /** MetaMask fee rate as decimal (e.g., 0.01 for 1%) - undefined means unavailable/error state */
  metamaskFeeRate: number | undefined;
  /** Loading state for MetaMask fee (future API integration) */
  isLoadingMetamaskFee: boolean;
  /** Error state for fee calculation */
  error: string | null;
  /** Original MetaMask fee rate before any discounts - undefined means unavailable/error state */
  originalMetamaskFeeRate?: number;
  /** Fee discount percentage applied (e.g., 30 for 30% off) */
  feeDiscountPercentage?: number;
  feeDiscountKind?: PerpsFeeDiscountKind;
  /** Estimated points to be earned from this trade */
  estimatedPoints?: number;
  /** Bonus multiplier in basis points (100 = 1%) */
  bonusBips?: number;
  /**
   * Fee source whose rate the MetaMask fee was priced from: the winner of
   * the unified fee resolution this quote was computed with. `subscription`
   * should surface a member badge; `rewards` should surface a VIP badge.
   * Undefined when the quote was not re-priced from a resolution.
   */
  feeSource?: PerpsFeeSource;
  /**
   * Taker-side combined fee rate (protocol + MetaMask) as a decimal (e.g.
   * 0.00143 for 0.143%). Populated only when `includeFeeRateBreakdown` is
   * set. `undefined` otherwise, while loading, or when the taker lookup failed.
   */
  takerFeeRate?: number;
  /**
   * Maker-side combined fee rate (protocol + MetaMask) as a decimal. Same
   * population rule as `takerFeeRate`.
   */
  makerFeeRate?: number;
}

interface UsePerpsOrderFeesParams {
  /** Order placement type */
  orderType: OrderType;
  /** Order amount in USD */
  amount: string;
  /** Symbol for the trade (e.g., 'BTC', 'ETH') */
  symbol?: string;
  /** Optional provider route resolved for this order. */
  providerId?: PerpsProviderType;
  /** Whether this is opening or closing a position */
  isClosing?: boolean;
  /** User's limit price */
  limitPrice?: string;
  /** Order direction */
  direction?: 'long' | 'short';
  /** Real ask price from L2 order book */
  currentAskPrice?: number;
  /** Real bid price from L2 order book */
  currentBidPrice?: number;
  /**
   * When true, also resolves `takerFeeRate` / `makerFeeRate` by requesting
   * the opposite `isMaker` side from the provider in addition to this
   * order's actual resolved side. Off by default so existing callers pay no
   * extra request; the fee display format A/B test opts in
   * only for the `percentage` variant. See `usePerpsFeeDisplayAbTest`.
   */
  includeFeeRateBreakdown?: boolean;
}

/**
 * Hook to calculate order fees (protocol + MetaMask)
 * Protocol-agnostic - each provider determines its own fee structure
 *
 * @param params Order parameters for fee calculation
 * @returns Fee calculation results with loading states
 */
/**
 * Clear all rewards-related caches
 * Useful when switching accounts or when caches need to be refreshed
 */
export function clearRewardsCaches(): void {
  pointsCalculationCache = null;
  DevLogger.log('Rewards: Cleared all caches');
}

export function usePerpsOrderFees({
  orderType,
  amount,
  symbol = 'ETH',
  providerId,
  isClosing = false,
  limitPrice,
  direction,
  currentAskPrice,
  currentBidPrice,
  includeFeeRateBreakdown = false,
}: UsePerpsOrderFeesParams): OrderFeesResult {
  const evmAccount = useSelector(selectSelectedAccountGroupEvmInternalAccount);
  const selectedAddress = evmAccount?.address;
  const currentChainId = useSelector(selectChainId);
  const stream = usePerpsStream();
  // Only the fee-rates channel identifies the subscription: the stream
  // manager itself may be rebuilt without the channel changing. Typed
  // partial: an E2E mock manager may predate this channel.
  const contextFeeRates = (stream as Partial<PerpsStreamManager>).feeRates;

  const isMaker = useMemo(() => {
    if (orderType === 'chase') {
      return true;
    }
    if (!direction) {
      return false;
    }

    return determineMakerStatus({
      orderType,
      limitPrice,
      direction,
      bestAsk: currentAskPrice,
      bestBid: currentBidPrice,
      symbol,
    });
  }, [
    orderType,
    limitPrice,
    direction,
    currentAskPrice,
    currentBidPrice,
    symbol,
  ]);

  // Clear stale cache on component mount to force fresh API call
  useEffect(() => {
    pointsCalculationCache = null;
  }, []);

  /**
   * Estimate points for the trade using RewardsController (non-blocking)
   */
  const estimatePoints = useCallback(
    async (
      address: string,
      tradeAmount: string,
      tradeCoin: string,
      isClose: boolean,
      actualFeeUSD: number,
    ): Promise<EstimatedPointsDto | null> => {
      try {
        const amountNum = Number.parseFloat(tradeAmount || '0');
        if (amountNum <= 0) {
          return null;
        }

        const caipAccountId = formatAccountToCaipAccountId(
          address,
          currentChainId,
        );
        if (!caipAccountId) {
          return null;
        }

        const estimatePointsDto: EstimatePointsDto = {
          activityType: 'PERPS',
          account: caipAccountId,
          activityContext: {
            perpsContext: {
              type: isClose ? 'CLOSE_POSITION' : 'OPEN_POSITION',
              usdFeeValue: actualFeeUSD.toString(),
              coin: tradeCoin, // EstimatePerpsContextDto uses 'coin' field
            },
          },
        };

        DevLogger.log('Rewards: Points estimation request via controller', {
          estimatePointsDto,
          symbol: tradeCoin,
          size: amountNum,
          isClose,
        });

        const { RewardsController } = Engine.context;
        const pointsEstimationStartTime = performance.now();
        const result =
          await RewardsController.estimatePoints(estimatePointsDto);
        const pointsEstimationDuration =
          performance.now() - pointsEstimationStartTime;

        // Measure points estimation API call performance
        setMeasurement(
          PerpsMeasurementName.PerpsRewardsPointsEstimationApiCall,
          pointsEstimationDuration,
          'millisecond',
        );

        DevLogger.log('Rewards: Points estimated via controller', {
          pointsEstimate: result.pointsEstimate,
          bonusBips: result.bonusBips,
          symbol: tradeCoin,
          size: amountNum,
          isClose,
          duration: `${pointsEstimationDuration.toFixed(0)}ms`,
        });

        return result;
      } catch (error) {
        DevLogger.log('Rewards: Error estimating points via controller', {
          error: error instanceof Error ? error.message : String(error),
          symbol: tradeCoin,
          amount: tradeAmount,
        });
        // Non-blocking - return null if fails
        return null;
      }
    },
    [currentChainId],
  );

  // State for fees from provider
  const [protocolFeeRate, setProtocolFeeRate] = useState<number | undefined>(
    undefined,
  );
  const [metamaskFeeRate, setMetamaskFeeRate] = useState<number | undefined>(
    undefined,
  );
  const [originalMetamaskFeeRate, setOriginalMetamaskFeeRate] = useState<
    number | undefined
  >(undefined);
  const [totalFeeRate, setTotalFeeRate] = useState<number | undefined>(
    undefined,
  );
  const [takerFeeRate, setTakerFeeRate] = useState<number | undefined>(
    undefined,
  );
  const [makerFeeRate, setMakerFeeRate] = useState<number | undefined>(
    undefined,
  );
  const [isLoadingFees, setIsLoadingFees] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Whether the current stream context has delivered rates at least once.
  // Drives the error handling: a failed read with no rates leaves the rates
  // undefined, one with rates keeps them current (core's contract).
  const hasQuotedRatesRef = useRef(false);

  // State for rewards data
  const [feeSource, setFeeSource] = useState<PerpsFeeSource>();
  const [feeDiscountPercentage, setFeeDiscountPercentage] = useState<
    number | undefined
  >();
  const [estimatedPoints, setEstimatedPoints] = useState<number | undefined>();
  const [bonusBips, setBonusBips] = useState<number | undefined>();

  /**
   * Handle points estimation with caching
   */
  const handlePointsEstimation = useCallback(
    async (
      userAddress: string,
      actualFeeUSD: number,
    ): Promise<{ points?: number; bonusBips?: number }> => {
      if (Number.parseFloat(amount) <= 0) {
        return {};
      }

      try {
        const now = Date.now();
        const cacheValid =
          pointsCalculationCache?.address === userAddress &&
          now - pointsCalculationCache.timestamp < pointsCalculationCache.ttl &&
          pointsCalculationCache.basePointsPerDollar > 0 &&
          Number.isFinite(pointsCalculationCache.basePointsPerDollar);

        if (cacheValid && pointsCalculationCache) {
          // Calculate points locally using cached data
          const basePoints =
            actualFeeUSD * pointsCalculationCache.basePointsPerDollar;
          const bonusMultiplier =
            1 + (pointsCalculationCache.bonusBips ?? 0) / 10000;
          const estimatedPointsValue = Math.round(basePoints * bonusMultiplier);

          DevLogger.log('Rewards: Calculating points locally with cache', {
            actualFeeUSD,
            basePointsPerDollar: pointsCalculationCache.basePointsPerDollar,
            bonusBips: pointsCalculationCache.bonusBips,
            bonusMultiplier,
            estimatedPoints: estimatedPointsValue,
            cacheAge:
              Math.round((now - pointsCalculationCache.timestamp) / 1000) + 's',
          });

          return {
            points: estimatedPointsValue,
            bonusBips: pointsCalculationCache.bonusBips,
          };
        }

        // Fetch from API and cache the results
        const pointsData = await estimatePoints(
          userAddress,
          amount,
          symbol,
          isClosing,
          actualFeeUSD,
        );

        if (pointsData?.pointsEstimate !== undefined && actualFeeUSD > 0) {
          // Calculate and cache the base points rate
          const bonusMultiplier = 1 + (pointsData.bonusBips ?? 0) / 10000;
          const denominator = actualFeeUSD * bonusMultiplier;
          const basePointsPerDollar =
            denominator > 0 ? pointsData.pointsEstimate / denominator : 0;

          if (Number.isFinite(basePointsPerDollar)) {
            pointsCalculationCache = {
              address: userAddress,
              bonusBips: pointsData.bonusBips,
              basePointsPerDollar,
              timestamp: now,
              ttl: PERFORMANCE_CONFIG.PointsCalculationCacheDurationMs,
            };

            DevLogger.log('Rewards: Cached points calculation parameters', {
              address: userAddress,
              bonusBips: pointsData.bonusBips,
              basePointsPerDollar,
              cacheExpiry: new Date(
                now + PERFORMANCE_CONFIG.PointsCalculationCacheDurationMs,
              ).toISOString(),
            });
          }

          return {
            points: pointsData.pointsEstimate,
            bonusBips: pointsData.bonusBips,
          };
        }

        return {};
      } catch (pointsError) {
        DevLogger.log('Rewards: Points estimation failed', {
          error:
            pointsError instanceof Error
              ? pointsError.message
              : String(pointsError),
          userAddress,
          amount,
        });
        return {};
      }
    },
    [amount, symbol, isClosing, estimatePoints],
  );

  /**
   * Update all fee-related state
   */
  const updateFeeState = useCallback(
    (
      protocolRate: number | undefined,
      originalMetamaskRate: number | undefined,
      adjustedMetamaskRate: number | undefined,
      discountPercentage?: number,
      points?: number,
      bonusBipsValue?: number,
      source?: PerpsFeeSource,
      takerRate?: number,
      makerRate?: number,
    ) => {
      setProtocolFeeRate(protocolRate);
      setOriginalMetamaskFeeRate(originalMetamaskRate);
      setMetamaskFeeRate(adjustedMetamaskRate);
      // Only calculate total if both rates are defined (not undefined = error state)
      setTotalFeeRate(
        protocolRate !== undefined && adjustedMetamaskRate !== undefined
          ? protocolRate + adjustedMetamaskRate
          : undefined,
      );
      setFeeDiscountPercentage(discountPercentage);
      setFeeSource(source);
      setEstimatedPoints(points);
      setBonusBips(bonusBipsValue);
      setTakerFeeRate(takerRate);
      setMakerFeeRate(makerRate);
    },
    [],
  );

  /**
   * Clear all fee-related state
   */
  const clearFeeState = useCallback((errorMessage?: string) => {
    if (errorMessage) {
      setError(errorMessage);
    }
    // A failed quote is an unknown fee, not a free one: the rates stay
    // undefined — the same state a quote that reports no rates produces —
    // so the UI keeps its '--' fallback instead of pricing the order at a
    // misleading $0.00 fee.
    setProtocolFeeRate(undefined);
    setMetamaskFeeRate(undefined);
    setOriginalMetamaskFeeRate(undefined);
    setTotalFeeRate(undefined);
    setFeeDiscountPercentage(undefined);
    setFeeSource(undefined);
    setEstimatedPoints(undefined);
    setBonusBips(undefined);
    setTakerFeeRate(undefined);
    setMakerFeeRate(undefined);
  }, []);

  // Core re-reads the fee rates on the account's own fills, an account
  // switch, a Rewards change or a trading-fee-grant expiry, and keeps the
  // last rates current while a re-read is in flight — so this order's amount
  // changes re-price the quote without restarting from loading, and a
  // failing read never loops the quoted rate away.

  // A quote for another order type, maker side, venue or market is not this
  // one's: drop it before it renders, so the max size never reserves it.
  // Amount changes keep the rate while the new quote loads.
  const pricingContextKey = JSON.stringify([
    orderType,
    isMaker,
    providerId,
    symbol,
  ]);
  const [quotedPricingContextKey, setQuotedPricingContextKey] =
    useState(pricingContextKey);
  if (quotedPricingContextKey !== pricingContextKey) {
    setQuotedPricingContextKey(pricingContextKey);
    clearFeeState();
    hasQuotedRatesRef.current = false;
    setIsLoadingFees(true);
  }

  useEffect(() => {
    let isComponentMounted = true;

    // Any subscription-identity change (amount included) re-quotes: gate the
    // order button until the fresh read lands.
    setIsLoadingFees(true);

    // Both sides arrive as one resolved pair, so the taker/maker breakdown
    // needs no second request: each side's combined rate is its protocol fee
    // plus its MetaMask fee.
    const combinedRate = (side: {
      protocolFeeRate?: number;
      metamaskFeeRate?: number;
    }): number | undefined =>
      side.protocolFeeRate !== undefined && side.metamaskFeeRate !== undefined
        ? side.protocolFeeRate + side.metamaskFeeRate
        : undefined;

    // The context manager may not carry a fee-rates channel (e.g. an E2E
    // mock built before this channel existed): fall back to the real
    // singleton's channel, whose controller guard reports a missing method
    // as a failed read. A manager with neither leaves the rates undefined,
    // so the UI never blocks.
    const feeRatesChannel =
      contextFeeRates ??
      (getStreamManagerInstance() as Partial<PerpsStreamManager>).feeRates;
    if (
      !feeRatesChannel ||
      typeof feeRatesChannel.subscribeToFeeRates !== 'function'
    ) {
      clearFeeState('Fee rates are not available in this environment');
      setIsLoadingFees(false);
      return;
    }

    const unsubscribe = feeRatesChannel.subscribeToFeeRates({
      symbol,
      orderType,
      ...(providerId !== undefined ? { providerId } : {}),
      amount,
      callback: (rates) => {
        if (!isComponentMounted) return;
        if (rates === null) {
          // The stream moved to another provider or account: the quoted
          // rates belong to the previous context.
          clearFeeState();
          hasQuotedRatesRef.current = false;
          setIsLoadingFees(true);
          return;
        }

        // This order's side prices the fee; the opposite side feeds the
        // taker/maker breakdown.
        const thisSide = isMaker ? rates.maker : rates.taker;

        // No rates on this side - set all states to undefined so the UI
        // keeps its '--' fallback instead of a misleading $0
        if (
          thisSide.metamaskFeeRate === undefined ||
          thisSide.protocolFeeRate === undefined
        ) {
          hasQuotedRatesRef.current = false;
          setError(null);
          updateFeeState(
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
          );
          setIsLoadingFees(false);
          return;
        }

        hasQuotedRatesRef.current = true;
        setError(null);
        // calculateFees returns the charged rate and its presentation
        // fields as one resolved quote.
        const source = thisSide.feeSource;
        const resolvedMetamaskRate = thisSide.metamaskFeeRate;
        const originalRate = getPresentedOriginalMetamaskFeeRate(thisSide);
        const discountPercentage =
          thisSide.metamaskFeeDiscountBips !== undefined
            ? thisSide.metamaskFeeDiscountBips / 100
            : undefined;
        const takerRate = includeFeeRateBreakdown
          ? combinedRate(rates.taker)
          : undefined;
        const makerRate = includeFeeRateBreakdown
          ? combinedRate(rates.maker)
          : undefined;

        // Handle points estimation if user has address and valid amount
        if (!selectedAddress || Number.parseFloat(amount) <= 0) {
          updateFeeState(
            thisSide.protocolFeeRate,
            originalRate,
            resolvedMetamaskRate,
            discountPercentage,
            undefined,
            undefined,
            source,
            takerRate,
            makerRate,
          );
          setIsLoadingFees(false);
          return;
        }

        const actualFeeUSD = Number.parseFloat(amount) * resolvedMetamaskRate;
        DevLogger.log('Rewards: Calculating points with resolved fee', {
          metamaskFeeRate: resolvedMetamaskRate,
          feeSource: source,
          metamaskFeeDiscountBips: thisSide.metamaskFeeDiscountBips,
          originalRate,
          discountPercentage,
          adjustedRate: resolvedMetamaskRate,
          amount: Number.parseFloat(amount),
          actualFeeUSD,
        });
        // The quote is settled the moment rates arrive: release the order
        // button now and patch the points estimate in when it returns.
        updateFeeState(
          thisSide.protocolFeeRate,
          originalRate,
          resolvedMetamaskRate,
          discountPercentage,
          undefined,
          undefined,
          source,
          takerRate,
          makerRate,
        );
        setIsLoadingFees(false);
        handlePointsEstimation(selectedAddress, actualFeeUSD)
          .then((pointsResult) => {
            if (!isComponentMounted) return;
            updateFeeState(
              thisSide.protocolFeeRate,
              originalRate,
              resolvedMetamaskRate,
              discountPercentage,
              pointsResult.points,
              pointsResult.bonusBips,
              source,
              takerRate,
              makerRate,
            );
          })
          .catch(() => {
            if (!isComponentMounted) return;
            // Points are presentation-only; the quote itself is settled.
            updateFeeState(
              thisSide.protocolFeeRate,
              originalRate,
              resolvedMetamaskRate,
              discountPercentage,
              undefined,
              undefined,
              source,
              takerRate,
              makerRate,
            );
          });
      },
      onError: (streamError) => {
        if (!isComponentMounted) return;
        if (hasQuotedRatesRef.current) {
          // Core keeps the last rates current while it re-reads; note the
          // failure without blanking the quoted fee.
          setError(streamError.message);
          return;
        }
        // No rates to keep: leave the rates undefined for the UI's '--'
        // fallback.
        // The retries are core's, so nothing restarts here — the next
        // successful read delivers through the same subscription.
        hasQuotedRatesRef.current = false;
        clearFeeState(streamError.message);
        setIsLoadingFees(false);
      },
    });

    return () => {
      isComponentMounted = false;
      unsubscribe();
    };
  }, [
    orderType,
    providerId,
    isMaker,
    amount,
    symbol,
    includeFeeRateBreakdown,
    handlePointsEstimation,
    updateFeeState,
    clearFeeState,
    selectedAddress,
    currentChainId,
    contextFeeRates,
  ]);

  return useMemo(() => {
    const amountNum = Number.parseFloat(amount || '0');

    // An unknown rate (loading or failed quote) leaves its fee unknown.
    const protocolFee =
      protocolFeeRate !== undefined ? amountNum * protocolFeeRate : undefined;
    const metamaskFee =
      metamaskFeeRate !== undefined ? amountNum * metamaskFeeRate : undefined;
    const totalFee =
      totalFeeRate !== undefined ? amountNum * totalFeeRate : undefined;

    const undiscountedTotalFee =
      protocolFeeRate !== undefined && originalMetamaskFeeRate !== undefined
        ? amountNum * (protocolFeeRate + originalMetamaskFeeRate)
        : totalFee;

    return {
      totalFee,
      totalFeeRate,
      undiscountedTotalFee,
      protocolFee,
      metamaskFee,
      protocolFeeRate,
      metamaskFeeRate,
      isLoadingMetamaskFee: isLoadingFees,
      error,
      // Rewards data
      originalMetamaskFeeRate,
      feeDiscountPercentage,
      feeSource,
      feeDiscountKind: getPerpsFeeDiscount({
        feeSource,
        currentFeeRate: metamaskFeeRate,
        originalFeeRate: originalMetamaskFeeRate,
      }).kind,
      estimatedPoints,
      bonusBips,
      takerFeeRate,
      makerFeeRate,
    };
  }, [
    amount,
    protocolFeeRate,
    metamaskFeeRate,
    totalFeeRate,
    isLoadingFees,
    error,
    originalMetamaskFeeRate,
    takerFeeRate,
    makerFeeRate,
    feeDiscountPercentage,
    feeSource,
    estimatedPoints,
    bonusBips,
  ]);
}

/**
 * Format fee rate as percentage
 * @param rate Fee rate as decimal (e.g., 0.00045)
 * @returns Formatted percentage string (e.g., "0.045%"), or the shared `--%`
 * placeholder when the rate is unknown
 */
export function formatFeeRate(rate: number | undefined | null): string {
  return formatPercentage(
    rate === undefined || rate === null ? rate : rate * 100,
    { decimals: PERPS_DISPLAY_PRECISION.FeeRatePercent, sign: 'never' },
  );
}
