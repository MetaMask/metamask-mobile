import { useEffect, useState } from 'react';
import type { PredictEvent } from '../../types';
import { getEventLiveWindow } from './getEventLiveWindow';
import {
  WINDOW_ROLLOVER_MAX_ATTEMPTS,
  WINDOW_ROLLOVER_RETRY_MS,
} from './useWindowRollover';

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

/** When the Event's window opens, or undefined without a valid window. */
export const getWindowOpenTime = (event: PredictEvent): number | undefined => {
  const liveWindow = getEventLiveWindow(event);
  return liveWindow ? Date.parse(liveWindow.startsAt) : undefined;
};

/** When the Event's window closes, or undefined without a valid window. */
export const getWindowCloseTime = (event: PredictEvent): number | undefined => {
  const liveWindow = getEventLiveWindow(event);
  return liveWindow ? Date.parse(liveWindow.endsAt) : undefined;
};

/**
 * A time that changes at the next boundary of `events`' windows: the next
 * open time, or the next close time plus `CLOSED_WINDOW_GRACE_MS`. Pass it
 * to `dropSupersededWindows` (with `Date.now()`, whichever is later) so the
 * list changes when a window opens or a closed window's grace ends, even when
 * the Feed read returns the same data. One timer, capped at one minute and
 * set again when it fires; there is no per-second work.
 */
export const useWindowBoundaryTick = (
  events: readonly PredictEvent[],
): number => {
  const [tickMs, setTickMs] = useState(() => Date.now());

  useEffect(() => {
    const now = Date.now();
    const next = events
      .flatMap((event) => {
        const closeTime = getWindowCloseTime(event);
        return [
          getWindowOpenTime(event),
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
  }, [events, tickMs]);

  return tickMs;
};
