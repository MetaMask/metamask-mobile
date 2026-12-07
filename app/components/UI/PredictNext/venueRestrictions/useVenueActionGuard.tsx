import React, { useCallback, useRef, useState } from 'react';
import type { PredictVenueId } from '../types';
import {
  usePredictBlockedTracking,
  type PredictRestrictedAction,
} from './usePredictBlockedTracking';
import { isVenueBlocked, useVenueRestriction } from './useVenueRestriction';
import { VenueUnavailableSheet } from './VenueUnavailableSheet';

export interface VenueActionGuard {
  /** Whether the Venue's location rules block every Market here. */
  isBlocked: boolean;
  /**
   * Runs `action`, or, when the Venue is blocked here, opens the unavailable
   * sheet in its place and sends one `Predict Blocked`.
   */
  guard: (attemptedAction: PredictRestrictedAction, action: () => void) => void;
  /** The unavailable sheet while it is open. Render it beside the entry. */
  unavailableSheet: React.ReactNode;
}

/**
 * Guards a Buy, Deposit or Account Setup entry for one Venue: the Venue being
 * traded, which may differ from the one picked by country. Only whole-Venue
 * blocks stop the action. Cash Out, Claim and Withdraw are never guarded.
 */
export const useVenueActionGuard = (
  venueId: PredictVenueId,
): VenueActionGuard => {
  const isBlocked = isVenueBlocked(useVenueRestriction(venueId));
  const trackBlocked = usePredictBlockedTracking();
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const isSheetOpenRef = useRef(false);
  const closeSheet = useCallback(() => {
    isSheetOpenRef.current = false;
    setIsSheetOpen(false);
  }, []);

  const guard = useCallback(
    (attemptedAction: PredictRestrictedAction, action: () => void) => {
      if (!isBlocked) {
        action();
        return;
      }
      if (isSheetOpenRef.current) {
        return;
      }
      isSheetOpenRef.current = true;
      trackBlocked(venueId, attemptedAction);
      setIsSheetOpen(true);
    },
    [isBlocked, trackBlocked, venueId],
  );

  return {
    isBlocked,
    guard,
    unavailableSheet: isSheetOpen ? (
      <VenueUnavailableSheet venueId={venueId} onClose={closeSheet} />
    ) : null,
  };
};
