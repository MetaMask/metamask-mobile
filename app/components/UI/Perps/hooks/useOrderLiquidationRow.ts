import { useMemo } from 'react';
import type { PerpsProviderType } from '@metamask/perps-controller';
import {
  selectOrderLiquidationRow,
  type OrderLiquidationRow,
} from '../utils/crossMarginSummary';
import { usePerpsCrossLiquidationEstimate } from './usePerpsCrossLiquidationEstimate';

interface UseOrderLiquidationRowParams {
  isCrossOrder: boolean;
  symbol: string | undefined;
  direction: 'long' | 'short';
  entryPrice: number;
  /** Unsigned order size in base units. */
  positionSize: string;
  leverage: number;
  /**
   * Venue the order goes to. Without it the cross estimate is unavailable
   * instead of being priced against a guessed venue.
   */
  providerId?: PerpsProviderType;
  /** Changes when the account or position behind the cross estimate does. */
  refreshKey?: string;
  hasValidAmount: boolean;
  isolatedPrice: string | undefined;
  /** Delay before the cross estimate request; used while leverage is dragged. */
  debounceMs?: number;
}

/**
 * Liquidation row for an order ticket. Cross orders use
 * `PerpsController.estimateCrossLiquidation`; isolated orders use the
 * controller's isolated price. The view only renders the result.
 */
export const useOrderLiquidationRow = ({
  isCrossOrder,
  symbol,
  direction,
  entryPrice,
  positionSize,
  leverage,
  providerId,
  refreshKey,
  hasValidAmount,
  isolatedPrice,
  debounceMs,
}: UseOrderLiquidationRowParams): OrderLiquidationRow & {
  isCrossEstimateLoading: boolean;
  /**
   * A cross estimate is in flight, including a refresh that still holds the
   * previous estimate (for example after a leverage change).
   */
  isCrossEstimateRecalculating: boolean;
} => {
  const { estimate: crossEstimate, isCalculating } =
    usePerpsCrossLiquidationEstimate({
      enabled: isCrossOrder && hasValidAmount && providerId !== undefined,
      symbol,
      direction,
      size: positionSize,
      entryPrice,
      leverage,
      providerId,
      refreshKey,
      debounceMs,
    });
  const row = useMemo(
    () =>
      selectOrderLiquidationRow({
        isCrossOrder,
        crossEstimate,
        hasValidAmount,
        isolatedPrice,
      }),
    [isCrossOrder, crossEstimate, hasValidAmount, isolatedPrice],
  );
  return {
    ...row,
    isCrossEstimateLoading:
      isCrossOrder && hasValidAmount && isCalculating && !crossEstimate,
    isCrossEstimateRecalculating:
      isCrossOrder && hasValidAmount && isCalculating,
  };
};
