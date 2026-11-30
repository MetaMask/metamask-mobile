import { useEffect } from 'react';
import {
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query';
import type { GetFeedResult } from '../../queries/marketDataQueries';
import type { PredictEntityId, PredictVenueId } from '../../types';

/** Wait between two Feed reads while a closed window waits for the next one. */
export const WINDOW_ROLLOVER_RETRY_MS = 3000;
/** Most reads for one closed window; after this a refocus or refresh reads. */
export const WINDOW_ROLLOVER_MAX_ATTEMPTS = 10;

const FEED_QUERY_NAME = 'PredictMarketDataService:getFeed';

const isEventInFeed = (data: unknown, eventId: PredictEntityId): boolean =>
  (data as InfiniteData<GetFeedResult> | undefined)?.pages.some((page) =>
    page.events.some((event) => event.id === eventId),
  ) === true;

/**
 * Reads again every mounted Feed of `venueId` that still lists `eventId`.
 * A surface that shows a closed window calls it so the Feed hands over the
 * window that opened at the close.
 */
export const refreshFeedsListingEvent = (
  queryClient: QueryClient,
  venueId: PredictVenueId,
  eventId: PredictEntityId,
): Promise<void> =>
  queryClient.invalidateQueries({
    queryKey: [FEED_QUERY_NAME, venueId],
    predicate: (query) => isEventInFeed(query.state.data, eventId),
  });

/**
 * Rolls a closed window over to the next one with no user action. The next
 * window is the Feed's pointer, not something the card guesses: while
 * `isClosed` is true this reads the Feeds that list the window again, at once
 * and then every `WINDOW_ROLLOVER_RETRY_MS`, because the Feed can lag the
 * close by a few seconds. The owning surface then renders the new Event
 * (and watches its prices) like any Feed update. It stops when the card
 * unmounts, which is when the Feed no longer lists the window.
 */
export const useWindowRollover = (
  venueId: PredictVenueId,
  eventId: PredictEntityId,
  isClosed: boolean,
): void => {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!isClosed) {
      return undefined;
    }

    let attempts = 0;
    const refresh = () => {
      attempts += 1;
      refreshFeedsListingEvent(queryClient, venueId, eventId).catch(
        () => undefined,
      );
    };
    refresh();
    const timer = setInterval(() => {
      if (attempts >= WINDOW_ROLLOVER_MAX_ATTEMPTS) {
        clearInterval(timer);
        return;
      }
      refresh();
    }, WINDOW_ROLLOVER_RETRY_MS);

    return () => clearInterval(timer);
  }, [isClosed, queryClient, venueId, eventId]);
};
