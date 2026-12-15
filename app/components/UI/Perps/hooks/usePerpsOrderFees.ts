import {
  getPresentedOriginalMetamaskFeeRate,
  getPerpsFeeDiscount,
  type PerpsFeeDiscountKind,
} from '../utils/feeDiscount';
import { useCallback, useEffect, useMemo, useState } from 'react';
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
  formatAccountToCaipAccountId,
  type OrderType,
  type PerpsFeeSource,
  type PerpsProviderType,
} from '@metamask/perps-controller';
import { usePerpsTrading } from './usePerpsTrading';
import { determineMakerStatus } from '../utils/orderUtils';
import {
  FEE_QUOTE_MAX_ATTEMPTS,
  FEE_QUOTE_RETRY_DELAY_MS,
  waitForRetry,
} from '../utils/feeQuoteRetry';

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
  /** Total fee in USD (protocol + MetaMask) */
  totalFee: number;
  /** Total fee rate as decimal (protocol + MetaMask) - undefined means unavailable/error state */
  totalFeeRate: number | undefined;
  /**
   * Total fee in USD **before** the MetaMask VIP discount is applied.
   * Equals `totalFee` when no discount is in effect. Consumers use this to
   * display a struck-through "original" fee alongside the discounted one.
   */
  undiscountedTotalFee: number;
  /** Protocol trading fee in USD */
  protocolFee: number;
  /** MetaMask service fee in USD */
  metamaskFee: number;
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
  const { calculateFees } = usePerpsTrading();
  const evmAccount = useSelector(selectSelectedAccountGroupEvmInternalAccount);
  const selectedAddress = evmAccount?.address;
  const currentChainId = useSelector(selectChainId);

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
      actualFeeUSD?: number,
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

        // Use provided actual fee or calculate with base rate as fallback
        const estimatedFeeUSD = actualFeeUSD ?? amountNum * 0.001; // 0.1% = 10bps default

        const estimatePointsDto: EstimatePointsDto = {
          activityType: 'PERPS',
          account: caipAccountId,
          activityContext: {
            perpsContext: {
              type: isClose ? 'CLOSE_POSITION' : 'OPEN_POSITION',
              usdFeeValue: estimatedFeeUSD.toString(),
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
    // undefined — the same unavailable state a quote that reports no rates
    // produces — so the UI shows its explicit unavailable display instead
    // of pricing the order at a misleading $0.00 fee.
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

  // Main effect to orchestrate fee calculation
  useEffect(() => {
    let isComponentMounted = true;

    const fetchAllFeeData = async (): Promise<
      { status: 'settled' } | { status: 'failed'; error: unknown }
    > => {
      try {
        setError(null);

        // Step 1: Get core fees from provider
        const coreFeesResult = await calculateFees({
          orderType,
          isMaker,
          amount,
          symbol,
          ...(providerId !== undefined ? { providerId } : {}),
        });

        if (!isComponentMounted) return { status: 'settled' };

        // Step 2: Check if rates are available (not undefined)
        // Undefined means the venue could not quote this account's fee: the
        // unknown fee is kept unavailable, never a zero, and the UI shows
        // its explicit unavailable display.
        if (
          coreFeesResult.metamaskFeeRate === undefined ||
          coreFeesResult.protocolFeeRate === undefined
        ) {
          // Rates unavailable - set all states to undefined for the
          // unavailable display instead of a misleading $0
          updateFeeState(
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
          );
          return { status: 'settled' };
        }

        // calculateFees returns the charged rate and its presentation fields as
        // one resolved quote.
        const source = coreFeesResult.feeSource;
        const resolvedMetamaskRate = coreFeesResult.metamaskFeeRate;
        const originalRate =
          getPresentedOriginalMetamaskFeeRate(coreFeesResult);
        const discountPercentage =
          coreFeesResult.metamaskFeeDiscountBips !== undefined
            ? coreFeesResult.metamaskFeeDiscountBips / 100
            : undefined;

        // Opposite side is always requested as `limit`. Market-like types and
        // chase ignore `isMaker`, so resending them would repeat this side's rate.
        let takerRate: number | undefined;
        let makerRate: number | undefined;
        if (includeFeeRateBreakdown) {
          const thisSideRate =
            coreFeesResult.protocolFeeRate + resolvedMetamaskRate;
          try {
            const otherSideResult = await calculateFees({
              orderType: 'limit',
              isMaker: !isMaker,
              amount,
              symbol,
              ...(providerId !== undefined ? { providerId } : {}),
            });

            if (!isComponentMounted) return { status: 'settled' };

            const otherSideRate =
              otherSideResult.protocolFeeRate !== undefined &&
              otherSideResult.metamaskFeeRate !== undefined
                ? otherSideResult.protocolFeeRate +
                  otherSideResult.metamaskFeeRate
                : undefined;

            takerRate = isMaker ? otherSideRate : thisSideRate;
            makerRate = isMaker ? thisSideRate : otherSideRate;
          } catch (breakdownError) {
            // Keep the resolved side. Leave the other side undefined so a
            // failed lookup cannot display one rate under the other label.
            DevLogger.log(
              'Fee Calculation: taker/maker breakdown failed, keeping only the resolved side',
              {
                error:
                  breakdownError instanceof Error
                    ? breakdownError.message
                    : String(breakdownError),
              },
            );
            takerRate = isMaker ? undefined : thisSideRate;
            makerRate = isMaker ? thisSideRate : undefined;
          }
        }

        // Step 4: Handle points estimation if user has address and valid amount
        let pointsResult: { points?: number; bonusBips?: number } = {};
        if (selectedAddress && Number.parseFloat(amount) > 0) {
          const actualFeeUSD = Number.parseFloat(amount) * resolvedMetamaskRate;
          DevLogger.log('Rewards: Calculating points with resolved fee', {
            metamaskFeeRate: resolvedMetamaskRate,
            feeSource: source,
            metamaskFeeDiscountBips: coreFeesResult.metamaskFeeDiscountBips,
            originalRate,
            discountPercentage,
            adjustedRate: coreFeesResult.metamaskFeeRate,
            amount: Number.parseFloat(amount),
            actualFeeUSD,
          });

          pointsResult = await handlePointsEstimation(
            selectedAddress,
            actualFeeUSD,
          );
        }

        if (!isComponentMounted) return { status: 'settled' };

        // Step 5: Update all state with actual values (all rates are defined)
        updateFeeState(
          coreFeesResult.protocolFeeRate,
          originalRate,
          coreFeesResult.metamaskFeeRate,
          discountPercentage,
          pointsResult.points,
          pointsResult.bonusBips,
          source,
          takerRate,
          makerRate,
        );
        return { status: 'settled' };
      } catch (fetchError) {
        // The quote can fail while the venue's account or signer is still
        // becoming ready. Leave the state as it stands and let the bounded
        // retry below re-quote; only an exhausted budget settles into the
        // explicit unavailable state.
        return { status: 'failed', error: fetchError };
      }
    };

    const runWithRetries = async () => {
      setIsLoadingFees(true);
      let lastError: unknown = null;
      let settled = false;
      for (
        let attempt = 0;
        attempt < FEE_QUOTE_MAX_ATTEMPTS && !settled;
        attempt++
      ) {
        if (!isComponentMounted) return;
        const outcome = await fetchAllFeeData();
        if (!isComponentMounted) return;
        if (outcome.status === 'settled') {
          settled = true;
          break;
        }
        lastError = outcome.error;
        if (attempt + 1 < FEE_QUOTE_MAX_ATTEMPTS) {
          await waitForRetry(FEE_QUOTE_RETRY_DELAY_MS);
        }
      }
      if (!isComponentMounted) return;
      if (!settled) {
        clearFeeState(
          lastError instanceof Error
            ? lastError.message
            : 'Failed to fetch fees',
        );
      }
      setIsLoadingFees(false);
    };

    // The quote loop runs in the background of the render; unmount stops it
    // through the mounted flag above.
    void runWithRetries();

    return () => {
      isComponentMounted = false;
    };
  }, [
    orderType,
    providerId,
    isMaker,
    amount,
    symbol,
    includeFeeRateBreakdown,
    calculateFees,
    handlePointsEstimation,
    updateFeeState,
    clearFeeState,
    selectedAddress,
    currentChainId,
  ]);

  return useMemo(() => {
    const amountNum = Number.parseFloat(amount || '0');

    // Calculate fee amounts based on rates
    // If rates are undefined (unavailable/error state), fees are 0
    const protocolFee =
      protocolFeeRate !== undefined ? amountNum * protocolFeeRate : 0;
    const metamaskFee =
      metamaskFeeRate !== undefined ? amountNum * metamaskFeeRate : 0;
    const totalFee = totalFeeRate !== undefined ? amountNum * totalFeeRate : 0;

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
 * @returns Formatted percentage string (e.g., "0.045%") or "N/A" if invalid
 */
export function formatFeeRate(rate: number | undefined | null): string {
  if (rate === undefined || rate === null || Number.isNaN(rate)) {
    return 'N/A';
  }
  return `${(rate * 100).toFixed(3)}%`;
}
