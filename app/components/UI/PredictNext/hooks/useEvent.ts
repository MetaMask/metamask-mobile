import { keepPreviousData } from '@tanstack/react-query';
import { useQuery } from '@metamask/react-data-query';
import {
  marketDataQueries,
  type GetEventResult,
} from '../queries/marketDataQueries';
import type { PredictEntityId, PredictVenueId } from '../types';

interface UseEventOptions {
  /**
   * Keep the previous Event while a new `eventId` loads on the same screen,
   * instead of going back to the loading state.
   */
  keepPreviousEvent?: boolean;
}

/** Reads one Event from a Venue. */
export const useEvent = (
  venueId: PredictVenueId,
  eventId: PredictEntityId,
  { keepPreviousEvent = false }: UseEventOptions = {},
) =>
  useQuery<GetEventResult>({
    queryKey: marketDataQueries.getEvent(venueId, eventId).queryKey,
    ...(keepPreviousEvent ? { placeholderData: keepPreviousData } : {}),
  });
