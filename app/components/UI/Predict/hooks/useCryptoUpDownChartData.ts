import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { predictQueries } from '../queries';
import { useLiveCryptoPrices } from './useLiveCryptoPrices';
import { usePredictEdgeBlocked } from './usePredictEdgeBlocked';
import {
  getCryptoSymbol,
  getVariant,
  isMetalSymbol,
  getEventStartTime,
  RECURRENCE_TO_DURATION_SECS,
  toTimestampSeconds,
} from '../utils/cryptoUpDown';
import type { PredictMarket, PredictSeries, CryptoPriceUpdate } from '../types';
import type { LivelinePoint } from '../../Charts/LivelineChart/LivelineChart.types';

const EMPTY_DATA: LivelinePoint[] = [];
const LIVE_CHART_WINDOW_SECS = 30;
const LIVE_CHART_RETENTION_SECS = LIVE_CHART_WINDOW_SECS * 2;
const LIVE_CHART_MAX_POINTS_PER_SEC = 60;
const CURRENT_TIMESTAMP_TOLERANCE_SECS = 5;
const MIN_LIVE_POINT_DELTA_SECS = 0.001;
const LIVE_RENDER_INTERVAL_MS = 200;
const LIVE_STREAM_STALE_TIMEOUT_MS = LIVE_CHART_WINDOW_SECS * 1000;
const TWAP_STREAM_STALE_TIMEOUT_MS = 120000;
const CONNECTION_ERROR_TIMEOUT_MS = 12000;

// Circuit breaker for the historical-candle poll. When the endpoint is
// unreachable we don't want to keep hammering it every 10s indefinitely, so the
// interval backs off as consecutive failures accumulate and eventually stops.
// React Query resets `fetchFailureCount` to 0 on the first successful fetch,
// which automatically restores the normal cadence once the endpoint recovers.
const POLL_INTERVAL_MS = 10000;
const POLL_BACKOFF_30S_MS = 30000;
const POLL_BACKOFF_60S_MS = 60000;
const POLL_BACKOFF_30S_THRESHOLD = 3; // 3rd consecutive failure -> 30s
const POLL_BACKOFF_60S_THRESHOLD = 5; // 5th consecutive failure -> 60s
const POLL_DISABLE_THRESHOLD = 7; // 7th consecutive failure -> stop polling

// Metals (XAU, XAG) have no price-history endpoint, so their historical
// baseline is built from the live ticks of the open window: one point per
// second at most, capped, and re-rendered at most once a second.
const TICK_HISTORY_SPACING_SECS = 1;
const TICK_HISTORY_MAX_POINTS = 3600;
const TICK_HISTORY_RENDER_INTERVAL_MS = 1000;

export const getHistoricalPollInterval = (
  fetchFailureCount: number,
): number | false => {
  if (fetchFailureCount >= POLL_DISABLE_THRESHOLD) {
    return false;
  }
  if (fetchFailureCount >= POLL_BACKOFF_60S_THRESHOLD) {
    return POLL_BACKOFF_60S_MS;
  }
  if (fetchFailureCount >= POLL_BACKOFF_30S_THRESHOLD) {
    return POLL_BACKOFF_30S_MS;
  }
  return POLL_INTERVAL_MS;
};

const mergeLivelinePoints = (
  historicalData: LivelinePoint[],
  liveData: LivelinePoint[],
): LivelinePoint[] => {
  if (historicalData.length === 0) {
    return liveData;
  }

  if (liveData.length === 0) {
    return historicalData;
  }

  const byTime = new Map<number, LivelinePoint>();
  historicalData.forEach((point) => byTime.set(point.time, point));
  liveData.forEach((point) => byTime.set(point.time, point));

  return Array.from(byTime.values()).sort((a, b) => a.time - b.time);
};

/**
 * Adds a tick to a market window's tick-built price series. Points outside the
 * window are dropped. A tick in the same second as an existing point replaces
 * the newest one and is ignored for an older one, so the series keeps one
 * point per second. The oldest points go first past `maxPoints`.
 *
 * @param points - Current series, oldest first. Not mutated.
 * @param point - Tick to add, time in seconds.
 * @param bounds - Market window bounds in seconds; either may be absent.
 * @param bounds.startSecs - Window start in seconds.
 * @param bounds.endSecs - Window end in seconds.
 * @param maxPoints - Series cap.
 * @returns The same array when nothing changed, else a new one.
 */
export const appendTickHistoryPoint = (
  points: LivelinePoint[],
  point: LivelinePoint,
  bounds: { startSecs?: number; endSecs?: number },
  maxPoints = TICK_HISTORY_MAX_POINTS,
): LivelinePoint[] => {
  if (
    !Number.isFinite(point.time) ||
    !Number.isFinite(point.value) ||
    (typeof bounds.startSecs === 'number' && point.time < bounds.startSecs) ||
    (typeof bounds.endSecs === 'number' && point.time > bounds.endSecs)
  ) {
    return points;
  }

  const bucket = Math.floor(point.time / TICK_HISTORY_SPACING_SECS);
  const lastPoint = points.at(-1);
  if (!lastPoint || point.time > lastPoint.time) {
    const isSameBucket =
      lastPoint !== undefined &&
      Math.floor(lastPoint.time / TICK_HISTORY_SPACING_SECS) === bucket;
    const nextPoints = isSameBucket
      ? [...points.slice(0, -1), point]
      : [...points, point];
    return nextPoints.length > maxPoints
      ? nextPoints.slice(-maxPoints)
      : nextPoints;
  }

  // An older tick, such as a snapshot replayed after a reconnect: fill a gap,
  // never overwrite a second we already have.
  if (
    points.some(
      (existing) =>
        Math.floor(existing.time / TICK_HISTORY_SPACING_SECS) === bucket,
    )
  ) {
    return points;
  }

  const nextPoints = [...points, point].sort((a, b) => a.time - b.time);
  return nextPoints.length > maxPoints
    ? nextPoints.slice(-maxPoints)
    : nextPoints;
};

const trimLivePoints = (
  points: LivelinePoint[],
  latestTime: number,
  retentionSeconds = LIVE_CHART_RETENTION_SECS,
): LivelinePoint[] => {
  const cutoff = latestTime - retentionSeconds;
  const maxPoints = retentionSeconds * LIVE_CHART_MAX_POINTS_PER_SEC;

  // Fast path: nothing to trim — return the same reference to avoid an O(n)
  // copy on every live tick.
  if (
    points.length <= maxPoints &&
    (points.length === 0 || points[0].time >= cutoff)
  ) {
    return points;
  }

  const retainedPoints = points.filter((point) => point.time >= cutoff);

  if (retainedPoints.length <= maxPoints) {
    return retainedPoints;
  }

  return retainedPoints.slice(-maxPoints);
};

const getLivePointTime = (
  timestamp: number,
  previousPointTime?: number,
): number => {
  const sourceTime = toTimestampSeconds(timestamp);
  const nowSecs = Date.now() / 1000;

  if (!Number.isFinite(sourceTime)) {
    return nowSecs;
  }

  const isCurrentTimestamp =
    Math.abs(sourceTime - nowSecs) <= CURRENT_TIMESTAMP_TOLERANCE_SECS;

  if (
    isCurrentTimestamp &&
    typeof previousPointTime === 'number' &&
    sourceTime <= previousPointTime
  ) {
    return Math.max(nowSecs, previousPointTime + MIN_LIVE_POINT_DELTA_SECS);
  }

  return sourceTime;
};

export interface UseCryptoUpDownChartDataResult {
  data: LivelinePoint[];
  value: number;
  loading: boolean;
  isLive: boolean;
  window: number;
  /**
   * True when a live market has produced no renderable data for a sustained
   * grace period (upstream data outage). The UI should show a connection-error
   * state instead of an indefinite loading spinner.
   */
  connectionError: boolean;
}

interface UseCryptoUpDownChartDataOptions {
  enabled?: boolean;
  liveUpdatesEnabled?: boolean;
  historicalWindow?: {
    startDate: string;
    endDate?: string;
  };
}

export const useCryptoUpDownChartData = (
  market: PredictMarket & { series: PredictSeries },
  targetPrice?: number,
  options: UseCryptoUpDownChartDataOptions = {},
): UseCryptoUpDownChartDataResult => {
  const isEdgeBlocked = usePredictEdgeBlocked();
  const enabled = (options.enabled ?? true) && !isEdgeBlocked;
  const liveUpdatesEnabled = options.liveUpdatesEnabled ?? true;
  const preserveHistoricalDataAcrossMarket =
    !liveUpdatesEnabled && Boolean(options.historicalWindow);
  const symbol = getCryptoSymbol(market);
  const isMetal = isMetalSymbol(symbol);
  const twapWindowSeconds = market.twapWindowSeconds;
  const priceProvider = market.cryptoPriceProvider;
  const recurrence = market.series.recurrence;
  const variant = getVariant(recurrence);
  const eventStartTime = getEventStartTime(market.endDate, recurrence);
  const durationSecs = RECURRENCE_TO_DURATION_SECS[recurrence] ?? 300;
  const marketEndDateMs = market.endDate
    ? new Date(market.endDate).getTime()
    : undefined;
  const liveEndDateMs =
    typeof marketEndDateMs === 'number' && Number.isFinite(marketEndDateMs)
      ? marketEndDateMs
      : undefined;
  const isLiveByEndDate =
    enabled && typeof liveEndDateMs === 'number'
      ? Date.now() < liveEndDateMs
      : false;
  const eventStartTimeSecs = eventStartTime
    ? Math.floor(new Date(eventStartTime).getTime() / 1000)
    : undefined;

  const [frozenMarketId, setFrozenMarketId] = useState<string>();
  const hasFrozenLiveData = frozenMarketId === market.id;
  const [liveLoading, setLiveLoading] = useState(true);
  const liveLoadingRef = useRef(true);
  const [liveStreamStale, setLiveStreamStale] = useState(true);
  const staleTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const [connectionError, setConnectionError] = useState(false);
  const connectionErrorTimerRef = useRef<
    ReturnType<typeof setTimeout> | undefined
  >(undefined);
  const [liveValue, setLiveValue] = useState(0);
  const [livePoints, setLivePoints] = useState<LivelinePoint[]>(EMPTY_DATA);
  const pendingLiveUpdateRef = useRef<CryptoPriceUpdate | undefined>(undefined);
  const liveRenderTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const lastLiveRenderAtRef = useRef<number | undefined>(undefined);
  const stableHistoricalDataRef = useRef<LivelinePoint[]>(EMPTY_DATA);
  const fallbackStartPointRef = useRef<LivelinePoint[]>(EMPTY_DATA);
  const frozenRef = useRef(false);
  const liveMarketRef = useRef({ id: market.id, liveEndDateMs });
  const marketIdRef = useRef(market.id);
  const frozenMarketIdRef = useRef(frozenMarketId);
  const enabledRef = useRef(enabled);
  const liveUpdatesEnabledRef = useRef(liveUpdatesEnabled);
  liveUpdatesEnabledRef.current = liveUpdatesEnabled;
  // Tick-built history for metals, keyed by market and price source so a new
  // window starts empty. Kept in a ref so every tick (snapshot bursts included)
  // lands in it without a render per tick.
  const tickHistoryKey = `${market.id}|${twapWindowSeconds ?? ''}`;
  const tickHistoryRef = useRef<{ key: string; points: LivelinePoint[] }>({
    key: tickHistoryKey,
    points: EMPTY_DATA,
  });
  const tickHistoryWindow = {
    key: tickHistoryKey,
    isMetal,
    startSecs: eventStartTimeSecs,
    endSecs:
      typeof liveEndDateMs === 'number' ? liveEndDateMs / 1000 : undefined,
  };
  const tickHistoryWindowRef = useRef(tickHistoryWindow);
  tickHistoryWindowRef.current = tickHistoryWindow;
  const [, setTickHistoryVersion] = useState(0);
  const tickHistoryRenderTimerRef = useRef<
    ReturnType<typeof setTimeout> | undefined
  >(undefined);
  liveMarketRef.current = { id: market.id, liveEndDateMs };
  marketIdRef.current = market.id;
  frozenMarketIdRef.current = frozenMarketId;
  enabledRef.current = enabled;

  const prevMarketIdRef = useRef(market.id);
  const previousTwapWindowRef = useRef(twapWindowSeconds);
  const hasPriceSourceChanged =
    previousTwapWindowRef.current !== twapWindowSeconds;
  const isCurrentMarket = prevMarketIdRef.current === market.id;
  const pendingFrozenMarketIdRef = useRef<string | undefined>(undefined);
  const latestLiveObservationRef = useRef<number | undefined>(undefined);
  const pendingFrozenSyncRef = useRef(false);
  if (enabled && !isCurrentMarket) {
    const isNextMarketAlreadyExpired =
      typeof liveEndDateMs === 'number' && Date.now() >= liveEndDateMs;

    prevMarketIdRef.current = market.id;
    frozenRef.current = isNextMarketAlreadyExpired;
    const nextFrozenMarketId = isNextMarketAlreadyExpired
      ? market.id
      : undefined;
    frozenMarketIdRef.current = nextFrozenMarketId;
    pendingFrozenMarketIdRef.current = nextFrozenMarketId;
    pendingFrozenSyncRef.current = true;
    if (hasPriceSourceChanged) {
      liveLoadingRef.current = true;
      stableHistoricalDataRef.current = EMPTY_DATA;
      fallbackStartPointRef.current = EMPTY_DATA;
      frozenRef.current = false;
    }
  }

  useEffect(() => {
    if (!enabled) return;
    if (!pendingFrozenSyncRef.current) {
      return;
    }
    pendingFrozenSyncRef.current = false;
    setFrozenMarketId(pendingFrozenMarketIdRef.current);
  }, [enabled, market.id]);

  useEffect(() => {
    latestLiveObservationRef.current = undefined;
    if (previousTwapWindowRef.current === twapWindowSeconds) {
      return;
    }
    previousTwapWindowRef.current = twapWindowSeconds;
    stableHistoricalDataRef.current = EMPTY_DATA;
    fallbackStartPointRef.current = EMPTY_DATA;
    setLiveStreamStale(true);
    liveLoadingRef.current = true;
    setLiveLoading(true);
    setLiveValue(0);
    setLivePoints(EMPTY_DATA);
  }, [market.id, twapWindowSeconds]);

  const hasExpiredLiveData =
    isCurrentMarket && !isLiveByEndDate && livePoints.length > 0;

  useEffect(() => {
    if (!enabled) return;
    if (!hasExpiredLiveData || frozenMarketId === market.id) {
      return;
    }

    frozenRef.current = true;
    frozenMarketIdRef.current = market.id;
    setFrozenMarketId(market.id);
  }, [enabled, frozenMarketId, hasExpiredLiveData, market.id]);

  const markLiveStreamFresh = useCallback(() => {
    setLiveStreamStale(false);
    if (staleTimerRef.current) {
      clearTimeout(staleTimerRef.current);
    }
    staleTimerRef.current = setTimeout(
      () => {
        setLiveStreamStale(true);
      },
      twapWindowSeconds
        ? TWAP_STREAM_STALE_TIMEOUT_MS
        : LIVE_STREAM_STALE_TIMEOUT_MS,
    );
  }, [twapWindowSeconds]);

  const commitLiveUpdate = useCallback(
    (update: CryptoPriceUpdate, shouldFreezeAfterUpdate: boolean) => {
      lastLiveRenderAtRef.current = Date.now();
      setLiveValue(update.price);
      setLivePoints((points) => {
        const lastPoint = points.at(-1);
        const timeSecs = getLivePointTime(update.timestamp, lastPoint?.time);
        const point: LivelinePoint = {
          time: timeSecs,
          value: update.price,
        };
        // Fast path: live ticks almost always arrive in order, so append
        // instead of re-building (Map + sort) the whole array on every update.
        const nextPoints =
          !lastPoint || timeSecs > lastPoint.time
            ? [...points, point]
            : mergeLivelinePoints(points, [point]);
        return trimLivePoints(nextPoints, timeSecs);
      });
      if (liveLoadingRef.current) {
        liveLoadingRef.current = false;
        setLiveLoading(false);
      }
      if (shouldFreezeAfterUpdate) {
        const currentMarketId = marketIdRef.current;
        frozenRef.current = true;
        frozenMarketIdRef.current = currentMarketId;
        setFrozenMarketId(currentMarketId);
      }
    },
    [],
  );

  const recordTickHistory = useCallback((price: number, timeSecs: number) => {
    const { key, startSecs, endSecs } = tickHistoryWindowRef.current;
    const current =
      tickHistoryRef.current.key === key
        ? tickHistoryRef.current.points
        : EMPTY_DATA;
    const next = appendTickHistoryPoint(
      current,
      { time: timeSecs, value: price },
      { startSecs, endSecs },
    );
    if (next === current && tickHistoryRef.current.key === key) {
      return;
    }
    tickHistoryRef.current = { key, points: next };
    if (tickHistoryRenderTimerRef.current) {
      return;
    }
    tickHistoryRenderTimerRef.current = setTimeout(() => {
      tickHistoryRenderTimerRef.current = undefined;
      setTickHistoryVersion((version) => version + 1);
    }, TICK_HISTORY_RENDER_INTERVAL_MS);
  }, []);

  const scheduleLiveUpdate = useCallback(
    (update: CryptoPriceUpdate, shouldFreezeAfterUpdate: boolean) => {
      pendingLiveUpdateRef.current = update;
      const elapsedSinceRender =
        typeof lastLiveRenderAtRef.current === 'number'
          ? Date.now() - lastLiveRenderAtRef.current
          : LIVE_RENDER_INTERVAL_MS;

      if (
        elapsedSinceRender >= LIVE_RENDER_INTERVAL_MS ||
        shouldFreezeAfterUpdate
      ) {
        if (liveRenderTimerRef.current) {
          clearTimeout(liveRenderTimerRef.current);
          liveRenderTimerRef.current = undefined;
        }
        pendingLiveUpdateRef.current = undefined;
        commitLiveUpdate(update, shouldFreezeAfterUpdate);
        return;
      }

      if (liveRenderTimerRef.current) {
        return;
      }

      liveRenderTimerRef.current = setTimeout(() => {
        liveRenderTimerRef.current = undefined;
        const pendingUpdate = pendingLiveUpdateRef.current;
        pendingLiveUpdateRef.current = undefined;
        const { id: liveMarketId, liveEndDateMs: currentLiveEndDateMs } =
          liveMarketRef.current;

        if (!pendingUpdate || liveMarketId !== marketIdRef.current) {
          return;
        }

        const shouldFreezePendingUpdate =
          typeof currentLiveEndDateMs === 'number' &&
          Date.now() >= currentLiveEndDateMs;
        commitLiveUpdate(pendingUpdate, shouldFreezePendingUpdate);
      }, LIVE_RENDER_INTERVAL_MS - elapsedSinceRender);
    },
    [commitLiveUpdate],
  );

  const handleLiveUpdate = useCallback(
    (update: CryptoPriceUpdate) => {
      if (!enabledRef.current) return;
      const { id: liveMarketId, liveEndDateMs: currentLiveEndDateMs } =
        liveMarketRef.current;
      const currentMarketId = marketIdRef.current;
      if (
        liveMarketId !== currentMarketId ||
        prevMarketIdRef.current !== currentMarketId
      ) {
        return;
      }

      const shouldFreezeAfterUpdate =
        typeof currentLiveEndDateMs === 'number' &&
        Date.now() >= currentLiveEndDateMs;

      if (frozenRef.current && frozenMarketIdRef.current === currentMarketId) {
        return;
      }

      const observationTime = toTimestampSeconds(update.timestamp);
      if (
        !Number.isFinite(observationTime) ||
        (twapWindowSeconds !== undefined &&
          typeof latestLiveObservationRef.current === 'number' &&
          observationTime <= latestLiveObservationRef.current)
      ) {
        return;
      }
      if (
        typeof currentLiveEndDateMs === 'number' &&
        observationTime * 1000 > currentLiveEndDateMs
      ) {
        return;
      }
      if (twapWindowSeconds !== undefined) {
        latestLiveObservationRef.current = observationTime;
      }

      if (tickHistoryWindowRef.current.isMetal) {
        recordTickHistory(update.price, observationTime);
      }
      // A history-only caller (the market card) streams metals just to build
      // their history; it never draws the live window.
      if (!liveUpdatesEnabledRef.current) {
        return;
      }

      markLiveStreamFresh();
      scheduleLiveUpdate(update, shouldFreezeAfterUpdate);
    },
    [
      markLiveStreamFresh,
      recordTickHistory,
      scheduleLiveUpdate,
      twapWindowSeconds,
    ],
  );

  useEffect(
    () => () => {
      if (staleTimerRef.current) {
        clearTimeout(staleTimerRef.current);
      }
      if (liveRenderTimerRef.current) {
        clearTimeout(liveRenderTimerRef.current);
      }
      if (tickHistoryRenderTimerRef.current) {
        clearTimeout(tickHistoryRenderTimerRef.current);
      }
    },
    [],
  );

  useEffect(() => {
    if (liveRenderTimerRef.current) {
      clearTimeout(liveRenderTimerRef.current);
      liveRenderTimerRef.current = undefined;
    }
    pendingLiveUpdateRef.current = undefined;
    lastLiveRenderAtRef.current = undefined;
  }, [market.id, twapWindowSeconds]);

  const isLive = isLiveByEndDate && !hasFrozenLiveData;
  const shouldStreamLive = isLive && liveUpdatesEnabled;
  // Metals build their history from ticks, so they stream while live even for
  // a history-only caller.
  const shouldStreamTicks = shouldStreamLive || (isMetal && isLive);

  const wsSymbol =
    enabled && shouldStreamTicks && symbol ? `${symbol.toLowerCase()}/usd` : '';

  // The live-data WebSocket streams real-time ticks while healthy, so the HTTP
  // query only needs its initial historical baseline in that case. Interval
  // polling is gated on `liveStreamStale` (see `refetchInterval` below) rather
  // than this hook's `isConnected` flag: `isConnected` latches true on the first
  // tick and never flips back on a silent RTDS drop, whereas `liveStreamStale`
  // flips back to true when ticks stop arriving — correctly resuming HTTP
  // polling as a fallback.
  let liveSubscriptionArgs: [
    string,
    typeof handleLiveUpdate,
    twapWindowSeconds?: typeof twapWindowSeconds,
    provider?: typeof priceProvider,
  ];
  if (priceProvider) {
    liveSubscriptionArgs = [
      wsSymbol,
      handleLiveUpdate,
      twapWindowSeconds,
      priceProvider,
    ];
  } else if (twapWindowSeconds) {
    liveSubscriptionArgs = [wsSymbol, handleLiveUpdate, twapWindowSeconds];
  } else {
    liveSubscriptionArgs = [wsSymbol, handleLiveUpdate];
  }
  useLiveCryptoPrices(...liveSubscriptionArgs);

  const historyStartDate =
    options.historicalWindow?.startDate ?? eventStartTime;
  const liveHistoryEndDate = isLiveByEndDate ? undefined : market.endDate;
  const historyEndDate = options.historicalWindow
    ? options.historicalWindow.endDate
    : liveHistoryEndDate;

  // Counts consecutive failed historical-poll cycles. React Query's
  // `fetchFailureCount` only counts retries *within a single fetch* and resets
  // to 0 at the start of every fetch, so it cannot drive a backoff across
  // separate interval polls. We track the count ourselves: increment on each
  // settled error and reset on the next successful fetch (and on market change).
  const consecutivePollFailuresRef = useRef(0);

  // A fresh live stream is a recovery signal: reset the polling circuit breaker
  // so that if the socket later drops (stream goes stale again), HTTP polling
  // resumes from the base cadence instead of staying latched at the disabled
  // threshold.
  useEffect(() => {
    if (!liveStreamStale) {
      consecutivePollFailuresRef.current = 0;
    }
  }, [liveStreamStale]);

  const historicalQueryOptions = predictQueries.cryptoPriceHistory.options({
    symbol: symbol ?? '',
    eventStartTime: historyStartDate ?? '',
    variant,
    endDate: historyEndDate,
    ...(twapWindowSeconds !== undefined && { twapWindowSeconds }),
  });

  const historicalQuery = useQuery({
    ...historicalQueryOptions,
    queryFn: async (context) => {
      try {
        // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
        const result = await historicalQueryOptions.queryFn!(context);
        consecutivePollFailuresRef.current = 0;
        return result;
      } catch (error) {
        consecutivePollFailuresRef.current += 1;
        throw error;
      }
    },
    // price-history has no metals (502). Their history is built from live
    // ticks instead (`tickHistory` below).
    enabled:
      enabled && !!symbol && !!historyStartDate && !isMetalSymbol(symbol),
    placeholderData: keepPreviousData,
    staleTime: shouldStreamLive ? 1000 : Infinity,
    refetchOnMount: shouldStreamLive || !liveUpdatesEnabled ? 'always' : false,
    // Only poll while streaming live AND the live stream is not currently
    // delivering fresh ticks (`liveStreamStale`). `refetchOnMount` still seeds
    // the historical baseline once; while the socket streams real-time ticks the
    // interval poll is redundant, but it resumes automatically if ticks stop.
    // When polling is active, the interval backs off (and ultimately stops) as
    // consecutive failures accumulate so an unreachable endpoint is not hit
    // every 10s indefinitely.
    refetchInterval: () =>
      shouldStreamLive && liveStreamStale
        ? getHistoricalPollInterval(consecutivePollFailuresRef.current)
        : false,
  });

  const tickHistory =
    tickHistoryRef.current.key === tickHistoryKey
      ? tickHistoryRef.current.points
      : EMPTY_DATA;
  const queryHistoricalData = !hasPriceSourceChanged
    ? (historicalQuery.data ?? EMPTY_DATA)
    : EMPTY_DATA;
  const historicalData = isMetal ? tickHistory : queryHistoricalData;
  const hasUsableHistoricalData = preserveHistoricalDataAcrossMarket
    ? historicalData.length >= 2
    : historicalData.length > 0;
  const stableHistoricalData = hasPriceSourceChanged
    ? EMPTY_DATA
    : hasUsableHistoricalData
      ? historicalData
      : stableHistoricalDataRef.current;
  const historicalValue =
    historicalData.at(-1)?.value ?? stableHistoricalData.at(-1)?.value;

  useEffect(() => {
    if (!enabled) return;
    if (hasUsableHistoricalData) {
      stableHistoricalDataRef.current = historicalData;
    }
  }, [enabled, hasUsableHistoricalData, historicalData]);

  const fallbackStartPoint = useMemo(
    () =>
      isLive &&
      typeof targetPrice === 'number' &&
      targetPrice > 0 &&
      typeof eventStartTimeSecs === 'number' &&
      Number.isFinite(eventStartTimeSecs)
        ? [{ time: eventStartTimeSecs, value: targetPrice }]
        : EMPTY_DATA,
    [eventStartTimeSecs, isLive, targetPrice],
  );
  const stableFallbackStartPoint =
    fallbackStartPoint.length > 0
      ? fallbackStartPoint
      : fallbackStartPointRef.current;

  useEffect(() => {
    if (!enabled) return;
    if (fallbackStartPoint.length > 0) {
      fallbackStartPointRef.current = fallbackStartPoint;
    }
  }, [enabled, fallbackStartPoint]);

  const currentSourceLivePoints = hasPriceSourceChanged
    ? EMPTY_DATA
    : livePoints;
  const firstLivePointTime = currentSourceLivePoints[0]?.time;
  const livePointOffsetFromEventStart =
    typeof firstLivePointTime === 'number' &&
    typeof eventStartTimeSecs === 'number'
      ? firstLivePointTime - eventStartTimeSecs
      : undefined;
  const firstLivePointIsNearEventStart =
    typeof livePointOffsetFromEventStart === 'number' &&
    livePointOffsetFromEventStart >= 0 &&
    livePointOffsetFromEventStart <= 90;
  const shouldUseFallbackStartPoint =
    stableHistoricalData.length > 0 || firstLivePointIsNearEventStart;
  const chartData = useMemo(
    () =>
      mergeLivelinePoints(
        mergeLivelinePoints(
          shouldUseFallbackStartPoint ? stableFallbackStartPoint : EMPTY_DATA,
          stableHistoricalData,
        ),
        currentSourceLivePoints,
      ),
    [
      currentSourceLivePoints,
      shouldUseFallbackStartPoint,
      stableFallbackStartPoint,
      stableHistoricalData,
    ],
  );
  const hasRenderableChartData = chartData.length >= 2;
  const newestLivePointTime = currentSourceLivePoints.at(-1)?.time;
  const liveWindowStartSecs =
    typeof newestLivePointTime === 'number'
      ? newestLivePointTime - LIVE_CHART_WINDOW_SECS
      : undefined;
  const liveWindowPointCount =
    typeof liveWindowStartSecs === 'number' &&
    typeof newestLivePointTime === 'number'
      ? chartData.reduce(
          (count, point) =>
            point.time >= liveWindowStartSecs &&
            point.time <= newestLivePointTime
              ? count + 1
              : count,
          0,
        )
      : 0;
  const hasRenderableLiveWindow = liveWindowPointCount >= 2;
  const displayedLiveValue =
    liveLoadingRef.current && typeof historicalValue === 'number'
      ? historicalValue
      : liveValue;

  useEffect(() => {
    if (!enabled) return;
    if (
      isCurrentMarket &&
      isLive &&
      liveLoadingRef.current &&
      typeof historicalValue === 'number'
    ) {
      setLiveValue(historicalValue);
    }
  }, [enabled, historicalValue, isCurrentMarket, isLive]);

  useEffect(() => {
    if (connectionErrorTimerRef.current) {
      clearTimeout(connectionErrorTimerRef.current);
      connectionErrorTimerRef.current = undefined;
    }
    setConnectionError(false);
    consecutivePollFailuresRef.current = 0;
  }, [market.id, twapWindowSeconds]);

  const hasLiveObservation = currentSourceLivePoints.length > 0;
  const isAwaitingLiveData =
    enabled &&
    isLive &&
    (twapWindowSeconds
      ? !hasLiveObservation || liveStreamStale
      : !hasRenderableLiveWindow || liveStreamStale);
  useEffect(() => {
    if (!isAwaitingLiveData) {
      if (connectionErrorTimerRef.current) {
        clearTimeout(connectionErrorTimerRef.current);
        connectionErrorTimerRef.current = undefined;
      }
      setConnectionError(false);
      return undefined;
    }

    if (connectionErrorTimerRef.current) {
      return undefined;
    }
    connectionErrorTimerRef.current = setTimeout(() => {
      setConnectionError(true);
    }, CONNECTION_ERROR_TIMEOUT_MS);

    return () => {
      if (connectionErrorTimerRef.current) {
        clearTimeout(connectionErrorTimerRef.current);
        connectionErrorTimerRef.current = undefined;
      }
    };
    // Market and source changes restart the grace window.
  }, [isAwaitingLiveData, market.id, twapWindowSeconds]);

  if (!enabled) {
    return {
      data: EMPTY_DATA,
      value: 0,
      loading: false,
      isLive: false,
      window: durationSecs,
      connectionError: false,
    };
  }

  if (!liveUpdatesEnabled) {
    return {
      data: stableHistoricalData,
      value: historicalValue ?? stableHistoricalData.at(-1)?.value ?? 0,
      loading: historicalQuery.isFetching && stableHistoricalData.length === 0,
      isLive: false,
      window: durationSecs,
      connectionError: false,
    };
  }

  if (isLive || hasFrozenLiveData || hasExpiredLiveData) {
    return {
      data: chartData,
      value: displayedLiveValue,
      // While live, treat a stalled stream (no recent tick) as loading so the
      // chart shows the spinner instead of a blank canvas once the last point
      // scrolls out of the live window. Frozen/expired data only "loads" when
      // there is genuinely nothing renderable.
      loading: isLive
        ? !symbol ||
          (twapWindowSeconds
            ? !hasLiveObservation || liveStreamStale
            : !hasRenderableLiveWindow || liveStreamStale)
        : twapWindowSeconds
          ? !hasLiveObservation
          : !hasRenderableChartData,
      isLive,
      window: LIVE_CHART_WINDOW_SECS,
      connectionError: isLive ? connectionError : false,
    };
  }

  return {
    data: historicalData,
    value: historicalQuery.data?.at(-1)?.value ?? 0,
    loading: historicalQuery.isFetching,
    isLive: false,
    window: durationSecs,
    connectionError: false,
  };
};
