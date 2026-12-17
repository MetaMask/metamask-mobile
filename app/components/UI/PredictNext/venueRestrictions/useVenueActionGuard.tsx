import React, { useCallback, useRef, useState } from 'react';
import { useReportBlockedAction } from '../analytics/useVenueEvents';
import type { PredictAttemptedAction } from '../analytics/venueEvents';
import { PredictError, PredictErrorCode } from '../errors';
import type { PredictVenueId } from '../types';
import { isVenueBlocked, useVenueRestriction } from './useVenueRestriction';
import { useVenueSwitchOffer } from './useVenueSwitchOffer';
import { VenueUnavailableSheet } from './VenueUnavailableSheet';

/** The actions a location rule blocks. Cash Out, Claim and Withdraw never
 * are: a Predict User can always leave a Venue. */
export type PredictRestrictedAction = Extract<
  PredictAttemptedAction,
  'buy' | 'deposit' | 'setup'
>;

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
  const { switchVenue } = useVenueSwitchOffer(venueId);
  const { reportBlocked } = useReportBlockedAction(venueId);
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
      reportBlocked(
        PredictError.from(PredictErrorCode.GEO_BLOCKED),
        attemptedAction,
        { resolutionOffered: switchVenue ? 'switch_venue' : 'none' },
      );
      setIsSheetOpen(true);
    },
    [isBlocked, reportBlocked, switchVenue],
  );

  return {
    isBlocked,
    guard,
    unavailableSheet: isSheetOpen ? (
      <VenueUnavailableSheet venueId={venueId} onClose={closeSheet} />
    ) : null,
  };
};
