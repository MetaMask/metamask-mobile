import { buildVenueSymbolKey } from '../providers/venueKeys';
import {
  getPresentedOriginalMetamaskFeeRate,
  getPerpsFeeDiscount,
  type PerpsFeeDiscountKind,
} from '../utils/feeDiscount';
import { useMemo, useState, useEffect, useRef } from 'react';
import { useSelector } from 'react-redux';
import {
  calculateFeeNotionalUsd,
  estimateCloseReceive,
  formatAccountToCaipAccountId,
  type MarginMode,
  type Position,
  type FeeCalculationResult,
  type PerpsFeeSource,
} from '@metamask/perps-controller';
import type {
  EstimatePointsDto,
  EstimatedPointsDto,
} from '../../../../core/Engine/controllers/rewards-controller/types';
import Engine from '../../../../core/Engine';
import { selectSelectedAccountGroupEvmInternalAccount } from '../../../../selectors/multichainAccounts/accountTreeController';
import { selectChainId } from '../../../../selectors/networkController';
import { selectPerpsCrossMarginEnabledFlag } from '../selectors/featureFlags';
import {
  selectPerpsNetwork,
  selectPerpsProvider,
} from '../selectors/perpsController';
import { resolveProviderId } from '../utils/perpsPostTradeShare';

/**
 * Aggregated calculations result for closing all positions
 */
export interface CloseAllCalculationsResult {
  /**
   * Margin returned across all positions. With cross margin enabled, cross
   * positions exclude their P&L; otherwise every position includes it.
   * Undefined while any figure is unknown.
   */
  totalMargin: number | undefined;
  /** P&L realized across all positions at the live price (undefined while any is unknown) */
  totalPnl: number | undefined;
  /** Total fees for closing all positions (undefined when unavailable) */
  totalFees: number | undefined;
  /** Total fee before the resolved builder discount, for the crossed out price */
  originalTotalFees: number | undefined;
  /** Amount user will receive after closing all positions (undefined while any is unknown) */
  receiveAmount: number | undefined;
  /** Aggregated estimated points for closing all positions (undefined when unavailable) */
  totalEstimatedPoints: number | undefined;
  /** Average fee discount percentage across all positions (undefined when unavailable) */
  avgFeeDiscountPercentage: number | undefined;
  /**
   * Fee source contributing the largest weighted discount to the summary.
   */
  feeSource: PerpsFeeSource | undefined;
  feeDiscountKind: PerpsFeeDiscountKind | undefined;
  /** Average bonus multiplier in basis points (undefined when unavailable) */
  avgBonusBips: number | undefined;
  /** Average MetaMask fee rate across all positions (undefined when unavailable) */
  avgMetamaskFeeRate: number | undefined;
  /** Average protocol fee rate across all positions (undefined when unavailable) */
  avgProtocolFeeRate: number | undefined;
  /** Average original MetaMask fee rate before discounts (undefined when unavailable) */
  avgOriginalMetamaskFeeRate: number | undefined;
  /** Whether initial calculation is still loading (shows spinner) */
  isLoading: boolean;
  /** Whether there was an error in any calculation */
  hasError: boolean;
  /** Whether rewards should be shown (at least one position has valid rewards) */
  shouldShowRewards: boolean;
  /**
   * `cross` when the flag is on and any position's margin excludes its P&L,
   * so the summary labels P&L separately. Undefined keeps "includes P&L".
   */
  summaryMarginMode?: MarginMode;
}

/**
 * Identity of a position across venues. Quoted results are matched to rows by
 * this key, so a venue switch never reuses the other venue's quote.
 */
const positionResultKey = (
  position: Pick<Position, 'providerId' | 'symbol'>,
): string => `${position.providerId ?? ''}:${position.symbol}`;

interface UsePerpsCloseAllCalculationsParams {
  enabled?: boolean;
  /** Array of positions to close */
  positions: Position[];
  /** Current market prices for fee calculation. Format: { [symbol]: { price: string } } */
  priceData: Record<string, { price: string }>;
}

/**
 * Per-position calculation result
 */
interface PerPositionResult {
  position: Position;
  fees: FeeCalculationResult;
  notionalUsd?: number;
  points: EstimatedPointsDto | null;
}

const EMPTY_RESULTS: PerPositionResult[] = [];

type CompleteFeeResult = PerPositionResult & {
  notionalUsd: number;
  fees: FeeCalculationResult & {
    protocolFeeRate: number;
    metamaskFeeRate: number;
  };
};

function hasCompleteFeeRates(
  result: PerPositionResult,
): result is CompleteFeeResult {
  return (
    result.notionalUsd !== undefined &&
    result.fees.protocolFeeRate !== undefined &&
    result.fees.metamaskFeeRate !== undefined
  );
}

/**
 * Hook to aggregate fee calculations and points estimation across multiple positions
 *
 * This hook:
 * - Calculates resolved fees PER POSITION for accuracy (coin-specific parameters)
 * - Uses BATCH points estimation API for performance (single API call for all positions)
 * - Handles loading states and errors across all calculations
 *
 * @example
 * ```tsx
 * const calculations = usePerpsCloseAllCalculations({
 *   positions,
 * });
 *
 * return (
 *   <View>
 *     <Text>Total Fees: {calculations.totalFees}</Text>
 *     <Text>Estimated Points: {calculations.totalEstimatedPoints}</Text>
 *     <Text>You'll Receive: {calculations.receiveAmount}</Text>
 *   </View>
 * );
 * ```
 */
export function usePerpsCloseAllCalculations({
  positions,
  priceData,
  enabled = true,
}: UsePerpsCloseAllCalculationsParams): CloseAllCalculationsResult {
  // Selectors for account and chain
  const evmAccount = useSelector(selectSelectedAccountGroupEvmInternalAccount);
  const selectedAddress = evmAccount?.address;
  const currentChainId = useSelector(selectChainId);
  const activeProvider = useSelector(selectPerpsProvider);
  const isCrossMarginEnabled = useSelector(selectPerpsCrossMarginEnabledFlag);

  const network = useSelector(selectPerpsNetwork);
  const targets = useMemo(
    () =>
      positions
        .map(({ providerId, symbol, size }) =>
          JSON.stringify([providerId, symbol, size]),
        )
        .sort(),
    [positions],
  );
  const quoteKey = JSON.stringify([
    selectedAddress,
    currentChainId,
    network,
    activeProvider,
    targets,
  ]);
  const snapshot = useRef({ positions, priceData });
  useEffect(() => {
    snapshot.current = { positions, priceData };
  }, [positions, priceData]);
  const [quote, setQuote] = useState<{
    key: string;
    results: PerPositionResult[];
    hasError: boolean;
  }>();

  useEffect(() => {
    let cancelled = false;
    const { positions: legs, priceData: prices } = snapshot.current;
    setQuote(undefined);
    if (!enabled || !legs.length) return;

    async function fetchQuote() {
      if (!selectedAddress || !currentChainId)
        throw new Error('Missing quote account');
      const account = formatAccountToCaipAccountId(
        selectedAddress,
        currentChainId,
      );
      if (!account) throw new Error('Missing quote account');
      // TradingService.closePositions resolves the builder rate against the sum
      // of absolute position values on the venue, not each leg's remaining waiver.
      const batchNotionals = new Map<Position['providerId'], number>();
      for (const leg of legs) {
        batchNotionals.set(
          leg.providerId,
          (batchNotionals.get(leg.providerId) ?? 0) +
            Math.abs(parseFloat(leg.positionValue)),
        );
      }
      const results = await Promise.all(
        legs.map(async (position): Promise<PerPositionResult> => {
          const price =
            prices[buildVenueSymbolKey(position.symbol, position.providerId)]
              ?.price || position.entryPrice;
          const notionalUsd = calculateFeeNotionalUsd({
            size: position.size,
            price,
          });
          const batchValue = batchNotionals.get(position.providerId);
          try {
            const fees = await Engine.context.PerpsController.calculateFees({
              orderType: 'market',
              isMaker: false,
              symbol: position.symbol,
              amount: Number.isFinite(batchValue)
                ? batchValue?.toString()
                : undefined,
              ...(position.providerId
                ? { providerId: position.providerId }
                : {}),
            });
            return { position, notionalUsd, fees, points: null };
          } catch {
            return {
              position,
              fees: {},
              points: null,
            };
          }
        }),
      );
      if (cancelled) return;
      const hasError = results.some(
        ({ fees }) =>
          fees.feeRate === undefined || !Number.isFinite(fees.feeRate),
      );
      setQuote({ key: quoteKey, results, hasError });
      if (hasError) return;
      const perpsContext = results.flatMap(({ fees, position }) => {
        const fee = estimateCloseReceive({
          position,
          providerId: position.providerId ?? resolveProviderId(activeProvider),
          closeSize: Math.abs(Number(position.size)),
          price:
            prices[buildVenueSymbolKey(position.symbol, position.providerId)]
              ?.price || position.entryPrice,
          feeRate: fees.feeRate,
        }).fee;
        return fee === undefined
          ? []
          : [
              {
                type: 'CLOSE_POSITION' as const,
                usdFeeValue: fee.toString(),
                coin: position.symbol,
              },
            ];
      });
      if (perpsContext.length !== results.length) return;
      const request: EstimatePointsDto = {
        activityType: 'PERPS',
        account,
        activityContext: { perpsContext },
      };
      try {
        const points =
          await Engine.context.RewardsController.estimatePoints(request);
        if (!cancelled)
          setQuote({
            key: quoteKey,
            results: results.map((leg) => ({ ...leg, points })),
            hasError,
          });
      } catch {
        // Rewards are optional; the settled execution quote remains usable.
      }
    }
    fetchQuote().catch(() => {
      if (!cancelled) setQuote({ key: quoteKey, results: [], hasError: true });
    });
    return () => {
      cancelled = true;
    };
  }, [quoteKey, enabled, selectedAddress, currentChainId, activeProvider]);

  const currentQuote = enabled && quote?.key === quoteKey ? quote : undefined;
  const perPositionResults = currentQuote?.results ?? EMPTY_RESULTS;
  // Aggregate results from per-position calculations
  const aggregatedResults = useMemo(() => {
    if (perPositionResults.length === 0) {
      return {
        originalTotalFees: undefined,
        totalEstimatedPoints: undefined,
        avgFeeDiscountPercentage: undefined,
        feeDiscountKind: undefined,
        feeSource: undefined,
        avgBonusBips: undefined,
        avgMetamaskFeeRate: undefined,
        avgProtocolFeeRate: undefined,
        avgOriginalMetamaskFeeRate: undefined,
        shouldShowRewards: false,
      };
    }

    // Attribute the summary discount to the source that drives most of
    // avgFeeDiscountPercentage. Uses the same weight and guards as the
    // fee-weighted average below so the badge and the percentage always
    // describe the same positions; `default` and 0-bip wins contribute nothing.
    let subscriptionContribution = 0;
    let rewardsContribution = 0;
    let grantContribution = 0;
    perPositionResults.forEach(({ fees, notionalUsd }) => {
      const weight = notionalUsd;
      if (
        weight === undefined ||
        weight <= 0 ||
        fees.metamaskFeeRate === undefined ||
        fees.protocolFeeRate === undefined
      ) {
        return;
      }
      const discountBips = fees.metamaskFeeDiscountBips;
      if (discountBips === undefined || discountBips <= 0) {
        return;
      }
      if (fees.feeSource === 'subscription') {
        subscriptionContribution += discountBips * weight;
      } else if (fees.feeSource === 'rewards') {
        rewardsContribution += discountBips * weight;
      } else if (fees.feeSource === 'grant') {
        grantContribution += discountBips * weight;
      }
    });
    // Subscription retains the existing tie priority. A rewards/grant tie has
    // no dominant source and uses generic discount presentation.
    const largestContribution = Math.max(
      subscriptionContribution,
      rewardsContribution,
      grantContribution,
    );
    let feeSource: PerpsFeeSource | undefined;
    if (
      subscriptionContribution > 0 &&
      subscriptionContribution === largestContribution
    ) {
      feeSource = 'subscription';
    } else if (
      rewardsContribution > grantContribution &&
      rewardsContribution > 0
    ) {
      feeSource = 'rewards';
    } else if (
      grantContribution > rewardsContribution &&
      grantContribution > 0
    ) {
      feeSource = 'grant';
    }

    // Batch API returns aggregated total for ALL positions (not per-position)
    // All positions share the same batchPoints object, so use first result directly
    // Summing would incorrectly multiply by number of positions (e.g., 300 points × 3 positions = 900)
    const totalEstimatedPoints =
      perPositionResults.length > 0 && perPositionResults[0].points
        ? perPositionResults[0].points.pointsEstimate
        : undefined;
    const completeFeeResults = perPositionResults.filter(hasCompleteFeeRates);
    const hasCompleteFeeSet =
      completeFeeResults.length === perPositionResults.length;
    if (!hasCompleteFeeSet) {
      feeSource = undefined;
    }
    const originalTotalFees = hasCompleteFeeSet
      ? completeFeeResults.reduce((sum, { fees, notionalUsd }) => {
          const originalMetamaskFeeRate =
            getPresentedOriginalMetamaskFeeRate(fees);
          return (
            sum + notionalUsd * (fees.protocolFeeRate + originalMetamaskFeeRate)
          );
        }, 0)
      : undefined;

    // Weight rates by position notional so fully waived builder fees are retained.
    let weightedMetamaskFeeRate = 0;
    let weightedFeeDiscountBips = 0;
    let weightedDiscountWeight = 0;
    let weightedProtocolFeeRate = 0;
    let totalWeight = 0;

    completeFeeResults.forEach((result) => {
      const weight = result.notionalUsd;
      if (weight > 0) {
        weightedMetamaskFeeRate += result.fees.metamaskFeeRate * weight;
        if (result.fees.metamaskFeeDiscountBips !== undefined) {
          weightedFeeDiscountBips +=
            result.fees.metamaskFeeDiscountBips * weight;
          weightedDiscountWeight += weight;
        }
        weightedProtocolFeeRate += result.fees.protocolFeeRate * weight;
        totalWeight += weight;
      }
    });

    const avgMetamaskFeeRate =
      totalWeight > 0 ? weightedMetamaskFeeRate / totalWeight : undefined;
    const avgProtocolFeeRate =
      totalWeight > 0 ? weightedProtocolFeeRate / totalWeight : undefined;

    const originalBuilderTotal = completeFeeResults.reduce(
      (sum, { fees, notionalUsd }) =>
        sum + notionalUsd * getPresentedOriginalMetamaskFeeRate(fees),
      0,
    );
    const currentBuilderTotal = completeFeeResults.reduce(
      (sum, { fees, notionalUsd }) => sum + notionalUsd * fees.metamaskFeeRate,
      0,
    );
    const avgOriginalMetamaskFeeRate =
      hasCompleteFeeSet && totalWeight > 0
        ? originalBuilderTotal / totalWeight
        : undefined;
    const avgFeeDiscountBips =
      weightedDiscountWeight > 0
        ? Math.round(weightedFeeDiscountBips / weightedDiscountWeight)
        : undefined;
    const avgFeeDiscountPercentage = hasCompleteFeeSet
      ? avgFeeDiscountBips !== undefined
        ? avgFeeDiscountBips > 0
          ? avgFeeDiscountBips / 100
          : undefined
        : undefined
      : undefined;

    const feeDiscountKind =
      avgFeeDiscountPercentage === undefined
        ? undefined
        : getPerpsFeeDiscount({
            feeSource,
            currentFeeRate: currentBuilderTotal,
            originalFeeRate: originalBuilderTotal,
          }).kind;

    // Batch API returns average bonusBips already calculated by backend
    // All positions share the same batchPoints object, so use first result directly
    // Return undefined when unavailable to allow UI to show proper loading/fallback state
    const avgBonusBips =
      perPositionResults.length > 0 && perPositionResults[0].points
        ? perPositionResults[0].points.bonusBips
        : undefined;

    // Show rewards if at least one position has valid points
    const shouldShowRewards = perPositionResults.some(
      (result) => result.points !== null && result.points.pointsEstimate > 0,
    );

    return {
      originalTotalFees,
      totalEstimatedPoints,
      avgFeeDiscountPercentage,
      feeDiscountKind,
      feeSource,
      avgBonusBips,
      avgMetamaskFeeRate,
      avgProtocolFeeRate,
      avgOriginalMetamaskFeeRate,
      shouldShowRewards,
    };
  }, [perPositionResults]);

  const hasSummaryCrossMargin =
    isCrossMarginEnabled &&
    positions.some((position) => position.leverage?.type === 'cross');

  // Margin, P&L, fee and receive per position from Core's
  // `estimateCloseReceive`, at the live price and each position's quoted fee
  // rate. A total stays undefined while any position's figure is unknown.
  const closeTotals = useMemo(() => {
    // Keyed by provider and symbol: under aggregation two venues can hold
    // the same symbol at different fee rates.
    const feeRates = new Map(
      perPositionResults.map((result) => [
        positionResultKey(result.position),
        result.fees.feeRate,
      ]),
    );
    const estimates = positions.map((pos) =>
      estimateCloseReceive({
        position: pos,
        providerId: pos.providerId ?? resolveProviderId(activeProvider),
        closeSize: Math.abs(Number.parseFloat(pos.size)),
        price:
          priceData[buildVenueSymbolKey(pos.symbol, pos.providerId)]?.price,
        feeRate: feeRates.get(positionResultKey(pos)),
      }),
    );
    const sum = (values: (number | undefined)[]): number | undefined =>
      values.reduce<number | undefined>(
        (total, value) =>
          total === undefined || value === undefined
            ? undefined
            : total + value,
        0,
      );
    return {
      // Any cross position switches the summary to a separate P&L row, so
      // every position's margin must then exclude its P&L for Margin + P&L -
      // fees to equal Receive. With the flag off, the isolated presentation
      // (margin includes P&L) stays. Margin stays unknown with the P&L so the
      // totals never mix a figure with a placeholder.
      totalMargin: sum(
        estimates.map(({ marginReturned, realizedPnl }) => {
          if (marginReturned === undefined || realizedPnl === undefined) {
            return undefined;
          }
          return hasSummaryCrossMargin
            ? marginReturned
            : marginReturned + realizedPnl;
        }),
      ),
      totalPnl: sum(estimates.map(({ realizedPnl }) => realizedPnl)),
      totalFees: sum(estimates.map(({ fee }) => fee)),
      receiveAmount: sum(estimates.map(({ receive }) => receive)),
    };
  }, [
    positions,
    priceData,
    perPositionResults,
    activeProvider,
    hasSummaryCrossMargin,
  ]);

  return {
    totalMargin: closeTotals.totalMargin,
    totalPnl: closeTotals.totalPnl,
    totalFees: closeTotals.totalFees,
    originalTotalFees: aggregatedResults.originalTotalFees,
    receiveAmount: closeTotals.receiveAmount,
    totalEstimatedPoints: aggregatedResults.totalEstimatedPoints,
    avgFeeDiscountPercentage: aggregatedResults.avgFeeDiscountPercentage,
    feeDiscountKind: aggregatedResults.feeDiscountKind,
    feeSource: aggregatedResults.feeSource,
    avgBonusBips: aggregatedResults.avgBonusBips,
    avgMetamaskFeeRate: aggregatedResults.avgMetamaskFeeRate,
    avgProtocolFeeRate: aggregatedResults.avgProtocolFeeRate,
    avgOriginalMetamaskFeeRate: aggregatedResults.avgOriginalMetamaskFeeRate,
    isLoading: enabled && positions.length > 0 && !currentQuote,
    hasError: currentQuote?.hasError ?? false,
    shouldShowRewards: aggregatedResults.shouldShowRewards,
    summaryMarginMode: hasSummaryCrossMargin ? 'cross' : undefined,
  };
}
