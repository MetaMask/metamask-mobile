import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { usePredictEdgeBlocked } from '../../Predict/hooks/usePredictEdgeBlocked';
import { selectPredictEligibility } from '../../Predict/hooks/usePredictEligibility';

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
  const eligibilityStatus = useSelector(selectPredictEligibility)?.status;
  const isIneligible = eligibilityStatus === 'ineligible';

  return useMemo(
    () => ({ isEdgeBlocked, isIneligible }),
    [isEdgeBlocked, isIneligible],
  );
};
