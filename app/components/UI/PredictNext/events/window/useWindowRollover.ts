import { useEffect, useRef, useState } from 'react';
import {
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query';
import type { GetFeedResult } from '../../queries/marketDataQueries';
import type { PredictEntityId, PredictVenueId } from '../../types';
import { getEventLiveWindow } from './getEventLiveWindow';
import { useAppActive } from './liveWindowVisibility';

/** Wait between two Feed reads while a closed window waits for the next one. */
export const WINDOW_ROLLOVER_RETRY_MS = 3000;
/** Most reads for one closed window; after this the card hides itself. */
export const WINDOW_ROLLOVER_MAX_ATTEMPTS = 10;

const FEED_QUERY_NAME = 'PredictMarketDataService:getFeed';

/**
 * The Feed reads in flight, by the Feeds they refresh. Windows of two coins
 * close in the same second: each card asks for a refresh, and one read of the
 * shared Feed serves both.
 */
const refreshesInFlight = new Set<string>();

const isEventInFeed = (data: unknown, eventId: PredictEntityId): boolean =>
  (data as InfiniteData<GetFeedResult> | undefined)?.pages.some((page) =>
    page.events.some((event) => event.id === eventId),
  ) === true;

/**
 * Reads again every mounted Feed of `venueId` that still lists `eventId`.
 * A surface that shows a closed window calls it so the Feed hands over the
 * window that opened at the close. A read already in flight for the same
 * Feeds is not repeated, and a running read is never cancelled
 * (`cancelRefetch: false`), so one tick makes one refresh.
 */
export const refreshFeedsListingEvent = async (
  queryClient: QueryClient,
  venueId: PredictVenueId,
  eventId: PredictEntityId,
): Promise<void> => {
  const predicate = (query: { state: { data: unknown } }) =>
    isEventInFeed(query.state.data, eventId);
  const feeds = queryClient
    .getQueryCache()
    .findAll({ queryKey: [FEED_QUERY_NAME, venueId], predicate })
    .map((query) => query.queryHash)
    .sort((a, b) => a.localeCompare(b))
    .join('|');
  if (feeds === '' || refreshesInFlight.has(feeds)) {
    return;
  }
  refreshesInFlight.add(feeds);
  try {
    await queryClient.invalidateQueries(
      { queryKey: [FEED_QUERY_NAME, venueId], predicate },
      { cancelRefetch: false },
    );
  } finally {
    refreshesInFlight.delete(feeds);
  }
};

/**
 * Like {@link refreshFeedsListingEvent}, but only for a live window: a Feed
 * must list `eventId` with a valid `window`. A standard Event is left alone,
 * so a surface can call it for any Event it was refused on.
 */
export const refreshFeedsListingWindow = async (
  queryClient: QueryClient,
  venueId: PredictVenueId,
  eventId: PredictEntityId,
): Promise<void> => {
  const isWindowListed = queryClient
    .getQueryCache()
    .findAll({ queryKey: [FEED_QUERY_NAME, venueId] })
    .some((query) =>
      (query.state.data as InfiniteData<GetFeedResult> | undefined)?.pages.some(
        (page) =>
          page.events.some(
            (event) =>
              event.id === eventId && getEventLiveWindow(event) !== undefined,
          ),
      ),
    );
  if (isWindowListed) {
    await refreshFeedsListingEvent(queryClient, venueId, eventId);
  }
};

export interface UseWindowRolloverOptions {
  /**
   * False while the card may not read: the card is hidden (route blur, a
   * hidden Explore tab, a scrolled-away block) or the device does not allow
   * live reads. The reads pause, and the paused time spends no tries.
   */
  canRead?: boolean;
}

/**
 * Rolls a closed window over to the next one with no user action. The next
 * window is the Feed's pointer, not something the card guesses: while
 * `isClosed` is true this reads the Feeds that list the window again, at once
 * and then every `WINDOW_ROLLOVER_RETRY_MS`, because the Feed can lag the
 * close by a few seconds. The owning surface then renders the new Event
 * (and watches its prices) like any Feed update. It stops when the card
 * unmounts, which is when the Feed no longer lists the window.
 *
 * The reads run only while `canRead` is true and the app is in the
 * foreground. A pause keeps the count of tries; on resume the next read is at
 * once.
 *
 * After `WINDOW_ROLLOVER_MAX_ATTEMPTS` reads with no hand-over it returns
 * `true`: the card should hide itself, so it stops holding its `index` watch
 * on a window that is over. A refocus or a refresh of the Feed brings the
 * next window back.
 */
export const useWindowRollover = (
  venueId: PredictVenueId,
  eventId: PredictEntityId,
  isClosed: boolean,
  { canRead = true }: UseWindowRolloverOptions = {},
): boolean => {
  const queryClient = useQueryClient();
  const isAppActive = useAppActive();
  const [hasGivenUp, setHasGivenUp] = useState(false);
  // Tries for this window, kept across pauses.
  const attemptsRef = useRef({ eventId, count: 0 });
  if (attemptsRef.current.eventId !== eventId) {
    attemptsRef.current = { eventId, count: 0 };
  }
  const isActive = isClosed && canRead && isAppActive && !hasGivenUp;

  useEffect(() => {
    if (!isActive) {
      return undefined;
    }

    const attempts = attemptsRef.current;
    let timer: ReturnType<typeof setInterval> | undefined;
    const refresh = (): boolean => {
      if (attempts.count >= WINDOW_ROLLOVER_MAX_ATTEMPTS) {
        clearInterval(timer);
        setHasGivenUp(true);
        return false;
      }
      attempts.count += 1;
      refreshFeedsListingEvent(queryClient, venueId, eventId).catch(
        () => undefined,
      );
      return true;
    };
    if (refresh()) {
      timer = setInterval(refresh, WINDOW_ROLLOVER_RETRY_MS);
    }

    return () => clearInterval(timer);
  }, [isActive, queryClient, venueId, eventId]);

  return hasGivenUp;
};
