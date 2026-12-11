import { useSyncExternalStore } from 'react';

/**
 * One shared one-second clock for every window card on screen. All
 * subscribers re-render on the same tick, and the timer stops when the last
 * subscriber leaves.
 */

const CLOCK_UPDATE_OFFSET_MS = 50;

/** The current time, floored to the whole second, so reads in one second agree. */
const wholeSecondNow = () => Math.floor(Date.now() / 1000) * 1000;

interface SharedClock {
  listeners: Set<() => void>;
  nowMs: number;
  timeout: ReturnType<typeof setTimeout> | undefined;
}

const sharedClock: SharedClock = {
  listeners: new Set(),
  nowMs: wholeSecondNow(),
  timeout: undefined,
};

/**
 * Test-only: resets the shared clock so tests don't leak listeners or timers
 * across cases.
 */
export const resetSharedClockForTest = () => {
  if (sharedClock.timeout) {
    clearTimeout(sharedClock.timeout);
  }
  sharedClock.listeners.clear();
  sharedClock.timeout = undefined;
  sharedClock.nowMs = wholeSecondNow();
};

const scheduleClockTick = () => {
  const delayMs = 1000 - (Date.now() % 1000) + CLOCK_UPDATE_OFFSET_MS;

  sharedClock.timeout = setTimeout(() => {
    sharedClock.timeout = undefined;
    sharedClock.nowMs = wholeSecondNow();
    sharedClock.listeners.forEach((listener) => listener());

    // A listener that subscribed during the loop has started a timer.
    if (sharedClock.listeners.size > 0 && !sharedClock.timeout) {
      scheduleClockTick();
    }
  }, delayMs);
};

const subscribeClock = (listener: () => void) => {
  const nowMs = wholeSecondNow();
  if (nowMs !== sharedClock.nowMs) {
    sharedClock.nowMs = nowMs;
    // The snapshot changed: the cards already on screen must show it too.
    sharedClock.listeners.forEach((other) => other());
  }
  sharedClock.listeners.add(listener);

  if (!sharedClock.timeout) {
    scheduleClockTick();
  }

  return () => {
    sharedClock.listeners.delete(listener);

    if (sharedClock.listeners.size === 0 && sharedClock.timeout) {
      clearTimeout(sharedClock.timeout);
      sharedClock.timeout = undefined;
    }
  };
};

// With no subscriber the timer is off and `nowMs` can be old, so the first
// render of the next card reads the current second instead.
const getClockSnapshot = () => {
  if (sharedClock.listeners.size === 0) {
    sharedClock.nowMs = wholeSecondNow();
  }
  return sharedClock.nowMs;
};

/** The current time in ms, ticking once per second. */
export const useSharedNowMs = () =>
  useSyncExternalStore(subscribeClock, getClockSnapshot, getClockSnapshot);
