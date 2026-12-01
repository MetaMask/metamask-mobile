import { useMemo } from 'react';
import {
  useNetworkTier,
  type NetworkTier,
} from '../../../../../hooks/useNetworkTier';
import { KALSHI_VENUE_ID } from '../../adapters/remote/KalshiRemoteAdapter';
import { useFeed } from '../../hooks/useFeed';
import type { FeedParams } from '../../queries/marketDataQueries';
import type { PredictEvent, PredictFeedId, PredictVenueId } from '../../types';
import { getEventLiveWindow } from './getEventLiveWindow';
import { useUpDownEnabled } from './useUpDownEnabled';
import {
  CLOSED_WINDOW_GRACE_MS,
  getWindowCloseTime,
  getWindowOpenTime,
  useWindowBoundaryTick,
} from './useWindowBoundaryTick';

export { CLOSED_WINDOW_GRACE_MS };

const NO_EVENTS: readonly PredictEvent[] = [];
/**
 * The page every surface reads the live Feed with (the Crypto Feed Screen,
 * the Explore carousel and Home's Live now, on every device), so they share
 * one read. Room for the closed and the next window of each coin (BTC and
 * ETH) while the Feed lists both at a roll-over.
 */
export const LIVE_WINDOW_FEED_PARAMS = { limit: 4 } satisfies FeedParams;

/** How often a shown live Feed is read again with no card asking for it. */
export const LIVE_WINDOW_RECOVERY_MS = 60_000;
/** The rare read the device-capability matrix asks for on a 2G or 3G link. */
export const LIVE_WINDOW_SLOW_RECOVERY_MS = 300_000;

/**
 * The live Feed's recovery period on `networkTier`, or undefined for no read
 * (offline). An unknown tier reads at the product default. Same rule as
 * Home's Live now poll.
 */
export const getLiveWindowRecoveryMs = (
  networkTier: NetworkTier | null,
): number | undefined => {
  switch (networkTier) {
    case 'NONE':
      return undefined;
    case 'SLOW_CELLULAR':
      return LIVE_WINDOW_SLOW_RECOVERY_MS;
    default:
      return LIVE_WINDOW_RECOVERY_MS;
  }
};

export interface UseLiveWindowEventsOptions {
  /**
   * True while the surface shows the live Feed's place (the route is focused
   * and, on Explore, the tab is active). Only then does the recovery read
   * run.
   */
  isVisible: boolean;
}

/**
 * Whether an Event takes the Up/Down card: a Kalshi Event with a valid
 * window. Never decided from a Feed key, because Polymarket's static catalog
 * also serves the key `crypto-up-down-live` (for its own 5-minute series).
 */
export const isUpDownCardEvent = (event: PredictEvent): boolean =>
  event.venueId === KALSHI_VENUE_ID && getEventLiveWindow(event) !== undefined;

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
    const openTime = getWindowOpenTime(event);
    if (!liveWindow || openTime === undefined) {
      return true;
    }
    const closeTime = getWindowCloseTime(event);
    if (
      closeTime !== undefined &&
      closeTime + CLOSED_WINDOW_GRACE_MS <= nowMs
    ) {
      return false;
    }
    return !events.some((other) => {
      const otherWindow = getEventLiveWindow(other);
      const otherOpenTime = getWindowOpenTime(other);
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
 * opened. One timer (`useWindowBoundaryTick`), set to the next boundary,
 * re-checks that; there is no per-second work.
 *
 * The cards ask for the next window at a close, but a Feed that is empty (a
 * venue gap) or whose last card gave up has no card left to ask. So while
 * `isVisible` the Feed is also read on a slow period
 * (`getLiveWindowRecoveryMs`): once a minute, every five minutes on a slow
 * link, never offline. React Query pauses it in the background.
 */
export const useLiveWindowEvents = (
  venueId: PredictVenueId,
  feedId: PredictFeedId | undefined,
  params: FeedParams,
  { isVisible }: UseLiveWindowEventsOptions,
) => {
  const isEnabled = useUpDownEnabled(venueId);
  const recoveryMs = getLiveWindowRecoveryMs(useNetworkTier());
  const feed = useFeed(venueId, isEnabled ? feedId : undefined, params, {
    refetchInterval: isVisible && recoveryMs !== undefined ? recoveryMs : false,
  });
  const listed = useMemo(
    () =>
      feed.data?.pages
        .flatMap((page) => page.events)
        .filter(isUpDownCardEvent) ?? NO_EVENTS,
    [feed.data],
  );

  const tickMs = useWindowBoundaryTick(listed);

  // The clock is read again whenever the Feed lists new windows, not only at
  // a timer: a Feed that lists the next window after it opened sets no timer.
  const events = useMemo(
    () => dropSupersededWindows(listed, Math.max(tickMs, Date.now())),
    // `tickMs` re-runs the check at each boundary timer.
    [listed, tickMs],
  );

  return { events, isLoading: feed.isLoading, isError: feed.isError };
};
