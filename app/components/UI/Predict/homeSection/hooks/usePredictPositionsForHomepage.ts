import { useMemo } from 'react';
import { usePredictPositions } from '../../hooks/usePredictPositions';
import { PredictPositionStatus, type PredictPosition } from '../../types';

export interface UsePredictPositionsForHomepageResult {
  positions: PredictPosition[];
  /** Unsliced list, for aggregates that must cover every position. */
  allPositions: PredictPosition[];
  isLoading: boolean;
  error: string | null;
  refetch: () => Promise<unknown>;
}

interface UsePredictPositionsForHomepageOptions {
  maxPositions?: number;
  enabled?: boolean;
}

/**
 * Lightweight wrapper around the Predict team's usePredictPositions hook,
 * adapted for homepage display with optional slicing.
 *
 * Pass `enabled: false` when the Predict feature flag is off so the parent can
 * keep `PredictionsSection` mounted without subscribing to positions queries.
 */
export const usePredictPositionsForHomepage = (
  options: UsePredictPositionsForHomepageOptions = {},
): UsePredictPositionsForHomepageResult => {
  const { maxPositions, enabled = true } = options;

  const { data, isLoading, error, refetch } = usePredictPositions({
    claimable: false,
    enabled,
    livePriceUpdates: true,
  });

  // Open positions only, matching usePredictPortfolio, so the rows, the
  // header P&L and the Balance Breakdown all read the same set.
  const allPositions = useMemo(
    () =>
      (data ?? []).filter(
        (position) => position.status === PredictPositionStatus.OPEN,
      ),
    [data],
  );

  const positions = useMemo(
    () =>
      maxPositions !== undefined
        ? allPositions.slice(0, maxPositions)
        : allPositions,
    [allPositions, maxPositions],
  );

  return {
    positions,
    allPositions,
    isLoading,
    error: error
      ? error instanceof Error
        ? error.message
        : String(error)
      : null,
    refetch,
  };
};

export default usePredictPositionsForHomepage;
