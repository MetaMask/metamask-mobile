import { useEffect, useMemo, useState } from 'react';
import { KALSHI_VENUE_ID } from '../../adapters/remote/KalshiRemoteAdapter';
import { useFeed } from '../../hooks/useFeed';
import type { FeedParams } from '../../queries/marketDataQueries';
import type { PredictEvent, PredictFeedId, PredictVenueId } from '../../types';
import { getEventLiveWindow } from './getEventLiveWindow';
import { useUpDownEnabled } from './useUpDownEnabled';
import {
  WINDOW_ROLLOVER_MAX_ATTEMPTS,
  WINDOW_ROLLOVER_RETRY_MS,
} from './useWindowRollover';

const NO_EVENTS: readonly PredictEvent[] = [];
/**
 * The page every surface reads the live Feed with, so they share one read.
 * Room for the closed and the next window of each coin (BTC and ETH) while
 * the Feed lists both at a roll-over.
 */
export const LIVE_WINDOW_FEED_PARAMS: FeedParams = { limit: 4 };
/** Longest wait for one timer: well inside the 32-bit limit of `setTimeout`. */
const MAX_TIMER_MS = 60_000;
/** Past the boundary, so the clock has crossed it when the timer fires. */
const BOUNDARY_SLACK_MS = 50;
/**
 * A closed window with no successor stays this long, then leaves the list. It
 * is just longer than the card's own wait for the roll-over (10 reads, about
 * 30 s), so the card hides first and the surfaces stop counting it soon
 * after: a carousel cell of fixed width stays empty only for that moment.
 */
export const CLOSED_WINDOW_GRACE_MS =
  WINDOW_ROLLOVER_RETRY_MS * WINDOW_ROLLOVER_MAX_ATTEMPTS + 2_000;

const getCloseTime = (event: PredictEvent): number | undefined => {
  const liveWindow = getEventLiveWindow(event);
  return liveWindow ? Date.parse(liveWindow.endsAt) : undefined;
};

/**
 * Whether an Event takes the Up/Down card: a Kalshi Event with a valid
 * window. Never decided from a Feed key, because Polymarket's static catalog
 * also serves the key `crypto-up-down-live` (for its own 5-minute series).
 */
export const isUpDownCardEvent = (event: PredictEvent): boolean =>
  event.venueId === KALSHI_VENUE_ID && getEventLiveWindow(event) !== undefined;

const getOpenTime = (event: PredictEvent): number | undefined => {
  const liveWindow = getEventLiveWindow(event);
  return liveWindow ? Date.parse(liveWindow.startsAt) : undefined;
};

/**
 * Drops a window once a newer window of the same coin has opened. A Feed can
 * list the closed window and the next one together for a moment; only the
 * newer one shows. A window whose successor has not opened yet stays, and so
 * does the only window of a coin, until it has been closed for
 * `CLOSED_WINDOW_GRACE_MS`.
 */
export const dropSupersededWindows = (
  events: readonly PredictEvent[],
  nowMs: number,
): readonly PredictEvent[] =>
  events.filter((event) => {
    const liveWindow = getEventLiveWindow(event);
    const openTime = getOpenTime(event);
    if (!liveWindow || openTime === undefined) {
      return true;
    }
    const closeTime = getCloseTime(event);
    if (
      closeTime !== undefined &&
      closeTime + CLOSED_WINDOW_GRACE_MS <= nowMs
    ) {
      return false;
    }
    return !events.some((other) => {
      const otherWindow = getEventLiveWindow(other);
      const otherOpenTime = getOpenTime(other);
      return (
        otherWindow !== undefined &&
        otherOpenTime !== undefined &&
        other.id !== event.id &&
        otherWindow.window.coin === liveWindow.window.coin &&
        otherOpenTime > openTime &&
        otherOpenTime <= nowMs
      );
    });
  });

/**
 * The live Up/Down windows of a Feed, in the Feed's order. The Feed is read
 * only for the Kalshi Venue with the Up/Down flag on, and only when `feedId`
 * is set (the Venue catalog serves the key); an Event without a valid window
 * is left out, so a Feed of another kind never shows here. A closed window
 * leaves once the Feed lists the next window of its coin and that window has
 * opened. One timer, set to the next window's open time, re-checks that; there
 * is no per-second work.
 */
export const useLiveWindowEvents = (
  venueId: PredictVenueId,
  feedId: PredictFeedId | undefined,
  params: FeedParams,
) => {
  const isEnabled = useUpDownEnabled(venueId);
  const feed = useFeed(venueId, isEnabled ? feedId : undefined, params);
  const [tickMs, setTickMs] = useState(() => Date.now());
  const listed = useMemo(
    () =>
      feed.data?.pages
        .flatMap((page) => page.events)
        .filter(isUpDownCardEvent) ?? NO_EVENTS,
    [feed.data],
  );

  useEffect(() => {
    const now = Date.now();
    const next = listed
      .flatMap((event) => {
        const closeTime = getCloseTime(event);
        return [
          getOpenTime(event),
          closeTime === undefined
            ? undefined
            : closeTime + CLOSED_WINDOW_GRACE_MS,
        ];
      })
      .filter((time): time is number => time !== undefined && time > now);
    if (next.length === 0) {
      return undefined;
    }
    const delayMs = Math.min(Math.min(...next) - now, MAX_TIMER_MS);
    const timer = setTimeout(
      () => setTickMs(Date.now()),
      delayMs + BOUNDARY_SLACK_MS,
    );
    return () => clearTimeout(timer);
  }, [listed, tickMs]);

  // The clock is read again whenever the Feed lists new windows, not only at
  // a timer: a Feed that lists the next window after it opened sets no timer.
  const events = useMemo(
    () => dropSupersededWindows(listed, Math.max(tickMs, Date.now())),
    // `tickMs` re-runs the check at each boundary timer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [listed, tickMs],
  );

  return { events, isLoading: feed.isLoading, isError: feed.isError };
};
