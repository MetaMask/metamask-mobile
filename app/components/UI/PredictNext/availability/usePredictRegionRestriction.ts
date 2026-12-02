import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { usePredictEdgeBlocked } from '../../Predict/hooks/usePredictEdgeBlocked';
import type { RootState } from '../../../../reducers';

/**
 * Null-safe eligibility status read. The homepage renders this hook even when
 * the legacy `PredictController` state is absent (for example in partial
 * test or restored states), so it must not assume the slice exists.
 *
 * @param state - Redux root state.
 * @returns The eligibility status, if known.
 */
const selectPredictEligibilityStatus = (state: RootState): string | undefined =>
  state.engine?.backgroundState?.PredictController?.eligibility?.status;

export interface PredictRegionRestriction {
  /** Polymarket's edge rejected a request (HTTP 451) this session. */
  isEdgeBlocked: boolean;
  /** The geoblock check settled on `ineligible` (blocked or close-only). */
  isIneligible: boolean;
}

/**
 * Whether Predict is region-restricted for this user. Restriction never hides
 * funds by itself: callers still show a balance the user holds, and only hide
 * Predict surfaces that would otherwise be empty or fail. Read-only: unlike
 * `usePredictEligibility`, it never triggers an eligibility refresh.
 *
 * @returns The current region restriction.
 */
export const usePredictRegionRestriction = (): PredictRegionRestriction => {
  const isEdgeBlocked = usePredictEdgeBlocked();
  const eligibilityStatus = useSelector(selectPredictEligibilityStatus);
  const isIneligible = eligibilityStatus === 'ineligible';

  return useMemo(
    () => ({ isEdgeBlocked, isIneligible }),
    [isEdgeBlocked, isIneligible],
  );
};
