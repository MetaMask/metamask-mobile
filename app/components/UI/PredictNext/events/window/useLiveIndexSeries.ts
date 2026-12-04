import { useEffect, useMemo, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';
import Logger from '../../../../../util/Logger';
import Engine from '../../../../../core/Engine';
import type {
  PredictIndexError,
  PredictIndexLive,
  PredictIndexPoint,
  PredictIndexSnapshot,
} from '../../contracts/v1/liveData';
import {
  PREDICT_LIVE_DATA_SERVICE_NAME,
  type PredictIndexReplay,
} from '../../services/PredictLiveDataService';
import type { PredictEntityId, PredictVenueId } from '../../types';
import {
  appendIndexPoint,
  mergeIndexHistory,
  PREDICT_INDEX_SERIES_MAX_POINTS,
  PREDICT_INDEX_SERIES_MIN_POINT_GAP_MS,
  toIndexPoint,
  toOrderedIndexPoints,
  withSettledValue,
} from '../../utils/indexSeries';
import { isOlderLiveFrame } from '../../utils/mergeLiveData';

/** Least time between two state updates. Frames inside it flush together. */
export const LIVE_INDEX_FLUSH_INTERVAL_MS = 250;
/**
 * Errors before the hook stops. The count resets only after live ticks have
 * flowed for `backoffMaxMs` with no error, so a snapshot between two errors
 * does not reset it.
 */
export const LIVE_INDEX_MAX_ERRORS = 5;
export const LIVE_INDEX_BACKOFF_BASE_MS = 1000;
export const LIVE_INDEX_BACKOFF_MAX_MS = 30_000;
/** The server's code for a feed that is behind. The Event stays subscribed. */
const LIVE_INDEX_STALE_ERROR_CODE = 'upstream_stale';
/** The server's code for an Event with no data yet, such as an unopened window. */
const LIVE_INDEX_NO_DATA_ERROR_CODE = 'no_live_data';
/** The server's release reason for a window that is over. */
const LIVE_INDEX_WINDOW_CLOSED_REASON = 'window_closed';
/**
 * Time after `opensAt` in which `no_live_data` does not count toward
 * `maxErrors`, for a phone clock that runs ahead of the server.
 */
export const LIVE_INDEX_OPEN_GRACE_MS = 10_000;
/** Longest delay `setTimeout` takes. A later open time is checked again. */
const MAX_TIMER_DELAY_MS = 2 ** 31 - 1;
/**
 * Silence after which the series counts as stale. The server sends about one
 * tick per second (one per 2 s from its REST source) and sends
 * `upstream_stale` after 5 s with no tick, so this mostly catches a dropped
 * socket.
 */
export const LIVE_INDEX_STALE_AFTER_MS = 8000;

/**
 * - `idle`: not watching (disabled, no Event, the screen is not focused, or the window has not reached `opensAt`).
 * - `loading`: watching, no frame yet.
 * - `live`: frames arrive.
 * - `stale`: an error frame, `upstream_stale` or silence. The last data stays. After `upstream_stale` the hook keeps its watch and waits for frames; after another error it backs off and tries again.
 * - `final`: the last frame of the window arrived, or the server released the Event with `window_closed` (or no reason). No frame follows it.
 * - `stopped`: too many errors, or the watch call failed. The hook has released the Event and makes no more requests until the screen refocuses or the inputs change.
 */
export type LiveIndexSeriesStatus =
  | 'idle'
  | 'loading'
  | 'live'
  | 'stale'
  | 'final'
  | 'stopped';

export interface LiveIndexSeries {
  status: LiveIndexSeriesStatus;
  /** Ordered, thinned window series (60-second average). */
  points: readonly PredictIndexPoint[];
  /** The newest tick: the value to show, with the settlement average. */
  latest: PredictIndexLive | undefined;
  /**
   * Errors counted toward `maxErrors`. Reset after live ticks have flowed for
   * `backoffMaxMs` with no error.
   */
  errorCount: number;
}

export interface UseLiveIndexSeriesOptions {
  /** Set `false` to hold no watch, for example with a capability gate. */
  enabled?: boolean;
  maxPoints?: number;
  minPointGapMs?: number;
  /** Never below `LIVE_INDEX_FLUSH_INTERVAL_MS`. */
  flushIntervalMs?: number;
  maxErrors?: number;
  backoffBaseMs?: number;
  backoffMaxMs?: number;
  staleAfterMs?: number;
  /**
   * The window's open time (ISO string or epoch ms). Before it the hook holds
   * no watch and reports `idle`; it watches at that time. A `no_live_data`
   * error that arrives before it does not count toward `maxErrors`. Leave it
   * unset to watch at once.
   */
  opensAt?: string | number;
}

const EMPTY: readonly PredictIndexPoint[] = [];

const IDLE_SERIES: LiveIndexSeries = {
  status: 'idle',
  points: EMPTY,
  latest: undefined,
  errorCount: 0,
};

const toEpochMs = (value: string | number | undefined): number | undefined => {
  if (value === undefined) {
    return undefined;
  }
  const ms = typeof value === 'number' ? value : Date.parse(value);
  return Number.isFinite(ms) ? ms : undefined;
};

const watchIndex = (venueId: PredictVenueId, eventId: PredictEntityId) =>
  Engine.controllerMessenger.call(
    `${PREDICT_LIVE_DATA_SERVICE_NAME}:watchIndex`,
    venueId,
    [eventId],
  );

const unwatchIndex = (venueId: PredictVenueId, eventId: PredictEntityId) =>
  Engine.controllerMessenger.call(
    `${PREDICT_LIVE_DATA_SERVICE_NAME}:unwatchIndex`,
    venueId,
    [eventId],
  );

/**
 * Holds the live series of one Up/Down window (the `index` topic) for as long
 * as the screen is focused. It follows the limits from the Polymarket Up/Down
 * work (PRED-1135, PRED-1033, PRED-1242):
 *
 * - A tick is appended to a mutable, ordered buffer and the buffer is trimmed to `maxPoints`. The series is never rebuilt per tick.
 * - React state changes at most once per `flushIntervalMs` (250 ms): the first frame after a quiet period flushes at once, later frames wait for the end of the interval.
 * - There is no polling loop. The server pushes frames. One silence timer marks the data stale.
 * - An error frame (other than `upstream_stale`) makes the hook release the Event, wait with exponential backoff and watch again. After `maxErrors` errors it stops. A snapshot does not reset the count, only `backoffMaxMs` of live ticks with no error, so a server that repeats "error, snapshot, error" still reaches `stopped`. `upstream_stale` only marks the series stale: the server still holds the Event and resumes on its own.
 * - A server release with `window_closed` ends the window (`final`). A release with another reason (`unavailable`) counts as an error and backs off.
 * - With `opensAt` set, the hook waits for the open time before it watches.
 * - A failed watch or unwatch call stops the hook (`stopped`) instead of throwing.
 * - It releases the Event when the screen loses focus, when `enabled` turns off, when the Event changes, and on unmount.
 */
export const useLiveIndexSeries = (
  venueId: PredictVenueId,
  eventId: PredictEntityId | undefined,
  {
    enabled = true,
    maxPoints = PREDICT_INDEX_SERIES_MAX_POINTS,
    minPointGapMs = PREDICT_INDEX_SERIES_MIN_POINT_GAP_MS,
    flushIntervalMs = LIVE_INDEX_FLUSH_INTERVAL_MS,
    maxErrors = LIVE_INDEX_MAX_ERRORS,
    backoffBaseMs = LIVE_INDEX_BACKOFF_BASE_MS,
    backoffMaxMs = LIVE_INDEX_BACKOFF_MAX_MS,
    staleAfterMs = LIVE_INDEX_STALE_AFTER_MS,
    opensAt,
  }: UseLiveIndexSeriesOptions = {},
): LiveIndexSeries => {
  const isFocused = useIsFocused();
  const isActive = enabled && isFocused && eventId !== undefined;
  const seriesKey = `${venueId}:${eventId ?? ''}`;
  const opensAtMs = toEpochMs(opensAt);
  const [held, setHeld] = useState<{
    key: string;
    series: LiveIndexSeries;
    /** True while the hook waits for `opensAt`. */
    waiting?: boolean;
  }>(() => ({
    key: seriesKey,
    series: IDLE_SERIES,
    waiting: opensAtMs !== undefined && Date.now() < opensAtMs,
  }));

  useEffect(() => {
    if (!isActive || eventId === undefined) {
      return undefined;
    }

    const flushEvery = Math.max(flushIntervalMs, LIVE_INDEX_FLUSH_INTERVAL_MS);
    const bufferOptions = { maxPoints, minPointGapMs };
    let buffer: PredictIndexPoint[] = [];
    let latest: PredictIndexLive | undefined;
    let status: LiveIndexSeriesStatus = 'loading';
    let errorCount = 0;
    /** When live ticks started to flow with no error, stale mark or release. */
    let flowingSince: number | undefined;
    let watching = false;
    let disposed = false;
    let dirty = false;
    let lastFlushAt = Number.NEGATIVE_INFINITY;
    let flushTimer: ReturnType<typeof setTimeout> | undefined;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let staleTimer: ReturnType<typeof setTimeout> | undefined;
    let openTimer: ReturnType<typeof setTimeout> | undefined;

    const flush = () => {
      if (!dirty || disposed) {
        return;
      }
      dirty = false;
      lastFlushAt = Date.now();
      setHeld({
        key: seriesKey,
        series: { status, points: buffer.slice(), latest, errorCount },
      });
    };

    // Leading and trailing throttle: at most one state update per interval.
    const scheduleFlush = () => {
      dirty = true;
      if (flushTimer !== undefined) {
        return;
      }
      const wait = flushEvery - (Date.now() - lastFlushAt);
      if (wait <= 0) {
        flush();
        return;
      }
      flushTimer = setTimeout(() => {
        flushTimer = undefined;
        flush();
      }, wait);
    };

    // A watch or unwatch call can throw (for example a Venue the service
    // does not serve). Stop instead of throwing out of an effect or a timer.
    const stopOnCallFailure = (action: string, error: unknown) => {
      clearTimeout(retryTimer);
      retryTimer = undefined;
      clearTimeout(staleTimer);
      staleTimer = undefined;
      clearTimeout(openTimer);
      openTimer = undefined;
      if (status === 'stopped') {
        return;
      }
      status = 'stopped';
      if (disposed) {
        Logger.log(
          `useLiveIndexSeries: ${action} failed on release`,
          error instanceof Error ? error.message : error,
        );
        return;
      }
      Logger.log(
        `useLiveIndexSeries: ${action} failed, stopped`,
        error instanceof Error ? error.message : error,
      );
      scheduleFlush();
    };

    /** @returns Whether the release succeeded (or nothing was held). */
    const unwatch = (): boolean => {
      flowingSince = undefined;
      if (!watching) {
        return true;
      }
      watching = false;
      try {
        unwatchIndex(venueId, eventId);
        return true;
      } catch (error) {
        stopOnCallFailure('unwatchIndex', error);
        return false;
      }
    };

    /** @returns Whether the hook now holds the watch. */
    const watch = (): boolean => {
      if (watching) {
        return true;
      }
      if (disposed || status === 'stopped') {
        return false;
      }
      try {
        watchIndex(venueId, eventId);
        watching = true;
      } catch (error) {
        stopOnCallFailure('watchIndex', error);
        return false;
      }
      // The service replayed a final frame during the call.
      if (status === 'final') {
        unwatch();
      }
      return true;
    };

    const armStaleTimer = (delay = staleAfterMs) => {
      clearTimeout(staleTimer);
      staleTimer = setTimeout(() => {
        staleTimer = undefined;
        flowingSince = undefined;
        if (status === 'loading' || status === 'live') {
          status = 'stale';
          scheduleFlush();
        }
      }, delay);
    };

    /**
     * @param receivedAt - When the service received a replayed frame. Its
     * silence counts from then, not from now.
     */
    const onGoodFrame = ({
      isTick,
      receivedAt,
    }: {
      isTick: boolean;
      receivedAt?: number;
    }) => {
      // A snapshot does not reset the count: a server that repeats "error,
      // snapshot, error" must still reach `stopped`. Only live ticks that
      // flow for a full backoff cap with no error, stale mark or release do.
      if (isTick) {
        flowingSince ??= Date.now();
        if (errorCount > 0 && Date.now() - flowingSince >= backoffMaxMs) {
          errorCount = 0;
        }
      }
      if (retryTimer !== undefined || openTimer !== undefined) {
        // Another surface still holds the Event and frames flow: no need to
        // wait out the backoff or the open time.
        clearTimeout(retryTimer);
        retryTimer = undefined;
        clearTimeout(openTimer);
        openTimer = undefined;
        if (!watch()) {
          return;
        }
      }
      const silentFor = receivedAt === undefined ? 0 : Date.now() - receivedAt;
      clearTimeout(staleTimer);
      staleTimer = undefined;
      if (latest?.settlementAverage?.final) {
        status = 'final';
        // No frame follows the final one. Holding the watch would keep the
        // Event subscribed through a resume, when the server's release never
        // comes.
        unwatch();
      } else if (silentFor >= staleAfterMs) {
        status = 'stale';
      } else {
        status = 'live';
        armStaleTimer(staleAfterMs - silentFor);
      }
      scheduleFlush();
    };

    const onSnapshot = (
      snapshot: PredictIndexSnapshot,
      replay?: PredictIndexReplay,
    ) => {
      // After a stop the hook holds no watch until refocus: frames another
      // surface still receives must not make it read `live`.
      if (
        snapshot.venueId !== venueId ||
        snapshot.eventId !== eventId ||
        status === 'stopped'
      ) {
        return;
      }
      const { points, ...tick } = snapshot;
      // Not newer than what we hold (a replay for another watcher, or a
      // snapshot behind the ticks): take its history, keep the status.
      if (latest && !isOlderLiveFrame(latest, tick)) {
        buffer = mergeIndexHistory(
          points,
          buffer,
          bufferOptions,
          latest.settlementAverage?.final ? latest.observedAt : undefined,
        );
        scheduleFlush();
        return;
      }
      buffer = toOrderedIndexPoints(points, bufferOptions);
      latest = tick;
      onGoodFrame({ isTick: false, receivedAt: replay?.receivedAt });
    };

    const onTick = (incoming: PredictIndexLive) => {
      if (
        incoming.venueId !== venueId ||
        incoming.eventId !== eventId ||
        status === 'stopped'
      ) {
        return;
      }
      if (latest && isOlderLiveFrame(incoming, latest)) {
        return;
      }
      const tick = withSettledValue(incoming, latest);
      appendIndexPoint(buffer, toIndexPoint(tick), {
        ...bufferOptions,
        final: tick.settlementAverage?.final === true,
      });
      latest = tick;
      onGoodFrame({ isTick: true });
    };

    const isBeforeOpen = () =>
      opensAtMs !== undefined && Date.now() < opensAtMs;

    // A phone clock that runs ahead of the server watches before the server
    // opens the window, so `no_live_data` stays uncounted for a while after.
    const isNearOpen = () =>
      opensAtMs !== undefined &&
      Date.now() < opensAtMs + LIVE_INDEX_OPEN_GRACE_MS;

    const start = () => {
      // Drop what an earlier session left (a stopped or stale series). This
      // does not start the flush interval, so a replayed frame still shows
      // now.
      setHeld((previous) =>
        previous.key === seriesKey &&
        previous.series === IDLE_SERIES &&
        !previous.waiting
          ? previous
          : {
              key: seriesKey,
              series: { ...IDLE_SERIES, status: 'loading' },
            },
      );
      if (watch() && staleTimer === undefined) {
        armStaleTimer();
      }
    };

    // Before the open time the server has no data for the Event: wait and
    // watch at the open instead of spending the error budget.
    const waitForOpen = () => {
      if (opensAtMs === undefined || Date.now() >= opensAtMs) {
        start();
        return;
      }
      openTimer = setTimeout(
        () => {
          openTimer = undefined;
          waitForOpen();
        },
        Math.min(MAX_TIMER_DELAY_MS, opensAtMs - Date.now()),
      );
    };

    // Releases the Event (if held), counts the error and backs off, or stops
    // after `maxErrors`. `counted: false` retries at the base delay and
    // leaves the count alone (no data before the window opens).
    const backOff = (code: string, { counted }: { counted: boolean }) => {
      clearTimeout(staleTimer);
      staleTimer = undefined;
      flowingSince = undefined;
      if (!unwatch()) {
        return;
      }

      if (counted) {
        errorCount += 1;
        if (errorCount >= maxErrors) {
          status = 'stopped';
          Logger.log(
            'useLiveIndexSeries: stopped after repeated index errors',
            code,
          );
          scheduleFlush();
          return;
        }
      }

      status = 'stale';
      scheduleFlush();
      const delay = counted
        ? Math.min(backoffMaxMs, backoffBaseMs * 2 ** (errorCount - 1))
        : backoffBaseMs;
      retryTimer = setTimeout(() => {
        retryTimer = undefined;
        // A replayed frame has armed its own timer.
        if (watch() && staleTimer === undefined) {
          armStaleTimer();
        }
      }, delay);
    };

    const onFailure = (error: PredictIndexError) => {
      if (error.venueId !== venueId || error.eventId !== eventId) {
        return;
      }
      // The window ended. No error counts after its final frame.
      if (status === 'final') {
        return;
      }
      // Frames of a repeating error wait out the backoff already running,
      // and another surface's error does not end our wait for the open time.
      if (
        retryTimer !== undefined ||
        openTimer !== undefined ||
        status === 'stopped'
      ) {
        return;
      }
      // The server still holds the Event and resumes frames on its own. Keep
      // the watch and send nothing: a release and a new watch would make the
      // server build a new snapshot each backoff for as long as the feed is
      // behind.
      if (error.code === LIVE_INDEX_STALE_ERROR_CODE) {
        clearTimeout(staleTimer);
        staleTimer = undefined;
        flowingSince = undefined;
        if (status === 'loading' || status === 'live') {
          status = 'stale';
          scheduleFlush();
        }
        return;
      }
      const isNoData = error.code === LIVE_INDEX_NO_DATA_ERROR_CODE;
      if (isNoData && isBeforeOpen()) {
        // We watched early because another surface's frames flowed. Send
        // nothing more until the open time.
        if (!unwatch()) {
          return;
        }
        clearTimeout(staleTimer);
        staleTimer = undefined;
        status = 'loading';
        setHeld({ key: seriesKey, series: IDLE_SERIES, waiting: true });
        waitForOpen();
        return;
      }
      backOff(error.code, { counted: !(isNoData && isNearOpen()) });
    };

    // The server let the Event go and the service has dropped our watch.
    // `window_closed` (or no reason): the window is over, not an error.
    // Another reason (`unavailable`): the feed went away; back off and try
    // again inside the error budget. While we are in a backoff we hold no
    // watch, so this does not apply.
    const onReleased = (released: {
      venueId: PredictVenueId;
      eventId: PredictEntityId;
      reason?: string;
    }) => {
      if (
        released.venueId !== venueId ||
        released.eventId !== eventId ||
        !watching
      ) {
        return;
      }
      watching = false;
      clearTimeout(staleTimer);
      staleTimer = undefined;
      if (
        status === 'final' ||
        released.reason === undefined ||
        released.reason === LIVE_INDEX_WINDOW_CLOSED_REASON
      ) {
        status = 'final';
        scheduleFlush();
        return;
      }
      backOff(released.reason, { counted: true });
    };

    // Listen before watching: the service replays its last snapshot
    // synchronously when another surface already holds the Event.
    const messenger = Engine.controllerMessenger;
    const snapshotEvent =
      `${PREDICT_LIVE_DATA_SERVICE_NAME}:indexSnapshotUpdated` as const;
    const tickEvent = `${PREDICT_LIVE_DATA_SERVICE_NAME}:indexUpdated` as const;
    const failedEvent =
      `${PREDICT_LIVE_DATA_SERVICE_NAME}:indexFailed` as const;
    const releasedEvent =
      `${PREDICT_LIVE_DATA_SERVICE_NAME}:indexReleased` as const;
    messenger.subscribe(snapshotEvent, onSnapshot);
    messenger.subscribe(tickEvent, onTick);
    messenger.subscribe(failedEvent, onFailure);
    messenger.subscribe(releasedEvent, onReleased);

    if (isBeforeOpen()) {
      setHeld({ key: seriesKey, series: IDLE_SERIES, waiting: true });
    }
    waitForOpen();

    return () => {
      disposed = true;
      messenger.unsubscribe(snapshotEvent, onSnapshot);
      messenger.unsubscribe(tickEvent, onTick);
      messenger.unsubscribe(failedEvent, onFailure);
      messenger.unsubscribe(releasedEvent, onReleased);
      clearTimeout(flushTimer);
      clearTimeout(retryTimer);
      clearTimeout(staleTimer);
      clearTimeout(openTimer);
      unwatch();
    };
  }, [
    isActive,
    venueId,
    eventId,
    seriesKey,
    maxPoints,
    minPointGapMs,
    flushIntervalMs,
    maxErrors,
    backoffBaseMs,
    backoffMaxMs,
    staleAfterMs,
    opensAtMs,
  ]);

  return useMemo(() => {
    const matches = held.key === seriesKey;
    const series = matches ? held.series : IDLE_SERIES;
    if (!isActive || (matches && held.waiting)) {
      return series === IDLE_SERIES ? series : { ...series, status: 'idle' };
    }
    return series.status === 'idle' ? { ...series, status: 'loading' } : series;
  }, [held, seriesKey, isActive]);
};
