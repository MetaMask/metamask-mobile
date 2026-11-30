import { useEffect, useMemo, useState } from 'react';
import { KALSHI_VENUE_ID } from '../../adapters/remote/KalshiRemoteAdapter';
import { useFeed } from '../../hooks/useFeed';
import type { FeedParams } from '../../queries/marketDataQueries';
import type { PredictEvent, PredictFeedId, PredictVenueId } from '../../types';
import { getEventLiveWindow } from './getEventLiveWindow';
import { useUpDownEnabled } from './useUpDownEnabled';

const NO_EVENTS: readonly PredictEvent[] = [];
/** Longest wait for one timer: well inside the 32-bit limit of `setTimeout`. */
const MAX_TIMER_MS = 60_000;
/** Past the boundary, so the clock has crossed it when the timer fires. */
const BOUNDARY_SLACK_MS = 50;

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
 * does the only window of a coin.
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
  const [nowMs, setNowMs] = useState(() => Date.now());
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
      .map(getOpenTime)
      .filter((time): time is number => time !== undefined && time > now);
    if (next.length === 0) {
      return undefined;
    }
    const delayMs = Math.min(Math.min(...next) - now, MAX_TIMER_MS);
    const timer = setTimeout(
      () => setNowMs(Date.now()),
      delayMs + BOUNDARY_SLACK_MS,
    );
    return () => clearTimeout(timer);
  }, [listed, nowMs]);

  const events = useMemo(
    () => dropSupersededWindows(listed, nowMs),
    [listed, nowMs],
  );

  return { events, isLoading: feed.isLoading, isError: feed.isError };
};
