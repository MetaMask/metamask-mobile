import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { PredictErrorCode } from '../../../errors';
import { refreshFeedsListingWindow } from '../../../events/window';
import { useUpDownEnabled } from '../../../events/window/useUpDownEnabled';
import type { PredictEntityId, PredictVenueId } from '../../../types';

/**
 * Reads the Feeds again when an order was refused because the Market stopped
 * trading, so the surface behind the sheet moves on to the next Up/Down
 * window. It acts once per Event: each debounced quote after an amount edit
 * is refused again, and must not read the Feeds each time. It acts only for a
 * live window (the Feed lists the Event with a `window`) and only while the
 * Up/Down flag is on for the Venue, so a standard Market and a build with the
 * flag off read nothing.
 */
export const useRefreshOnClosedMarket = (
  venueId: PredictVenueId,
  eventId: PredictEntityId | undefined,
  refusedCode: PredictErrorCode | undefined,
): void => {
  const queryClient = useQueryClient();
  const isUpDownEnabled = useUpDownEnabled(venueId);
  const refreshedEventId = useRef<PredictEntityId | undefined>(undefined);

  useEffect(() => {
    if (
      !isUpDownEnabled ||
      refusedCode !== PredictErrorCode.MARKET_NOT_TRADEABLE ||
      eventId === undefined ||
      refreshedEventId.current === eventId
    ) {
      return;
    }
    refreshedEventId.current = eventId;
    refreshFeedsListingWindow(queryClient, venueId, eventId).catch(
      () => undefined,
    );
  }, [isUpDownEnabled, refusedCode, queryClient, venueId, eventId]);
};
