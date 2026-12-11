import type {
  PredictIndexLive,
  PredictIndexPoint,
} from '../contracts/v1/liveData';

/**
 * Most points a window series holds. The snapshot already covers a whole
 * window at one point per 5 seconds (about 180 for 15 minutes), so this is
 * that plus room for a longer window. An older point falls off the front.
 */
export const PREDICT_INDEX_SERIES_MAX_POINTS = 240;

/**
 * Least time between two points of the series. It matches the snapshot's
 * spacing, so history and live points have one density. A tick that arrives
 * sooner still updates the latest value; it just adds no point.
 */
export const PREDICT_INDEX_SERIES_MIN_POINT_GAP_MS = 5000;

export interface IndexSeriesOptions {
  maxPoints?: number;
  minPointGapMs?: number;
  /**
   * The point is the window's final (settlement) value. It is never dropped
   * by `minPointGapMs`: it replaces the last point when it comes too soon
   * after it.
   */
  final?: boolean;
}

const timeOf = (point: PredictIndexPoint): number => Date.parse(point.time);

/**
 * Appends `point` to `buffer` in place and keeps the newest `maxPoints`.
 * The buffer stays in strict time order: a point that is not newer than the
 * last one (a late or repeated tick), has an invalid time, or comes inside
 * `minPointGapMs` of the last point is dropped. A `final` point inside the gap
 * replaces the last point instead, so the settlement value always shows.
 *
 * It does one push, and one splice only when the buffer is over its size, so a
 * tick never rebuilds the series.
 *
 * @returns Whether the buffer changed.
 */
export const appendIndexPoint = (
  buffer: PredictIndexPoint[],
  point: PredictIndexPoint,
  {
    maxPoints = PREDICT_INDEX_SERIES_MAX_POINTS,
    minPointGapMs = PREDICT_INDEX_SERIES_MIN_POINT_GAP_MS,
    final = false,
  }: IndexSeriesOptions = {},
): boolean => {
  const pointTime = timeOf(point);
  if (!Number.isFinite(pointTime)) {
    return false;
  }

  const last = buffer[buffer.length - 1];
  if (last) {
    const gap = pointTime - timeOf(last);
    if (final && gap >= 0 && gap < minPointGapMs) {
      buffer[buffer.length - 1] = point;
      return true;
    }
    if (gap <= 0 || gap < minPointGapMs) {
      return false;
    }
  }

  buffer.push(point);
  if (buffer.length > maxPoints) {
    buffer.splice(0, buffer.length - maxPoints);
  }
  return true;
};

/**
 * Builds a new ordered buffer from a snapshot's points. It drops invalid and
 * out-of-order points and keeps the newest `maxPoints`. It does not thin, so
 * the server's spacing stands.
 */
export const toOrderedIndexPoints = (
  points: readonly PredictIndexPoint[],
  { maxPoints = PREDICT_INDEX_SERIES_MAX_POINTS }: IndexSeriesOptions = {},
): PredictIndexPoint[] => {
  const ordered: PredictIndexPoint[] = [];
  let lastTime = -Infinity;

  points.forEach((point) => {
    const pointTime = timeOf(point);
    if (Number.isFinite(pointTime) && pointTime > lastTime) {
      ordered.push(point);
      lastTime = pointTime;
    }
  });

  return ordered.length > maxPoints
    ? ordered.slice(ordered.length - maxPoints)
    : ordered;
};

/**
 * Builds a new buffer from a snapshot that is not newer than the series
 * already held: the snapshot's points, then the held points after them. The
 * held points are thinned the same way as live ticks. The held point at
 * `finalTime` is the settlement point: it replaces a snapshot point that is
 * too close to it, as it does for a live tick.
 */
export const mergeIndexHistory = (
  history: readonly PredictIndexPoint[],
  buffer: readonly PredictIndexPoint[],
  options: IndexSeriesOptions = {},
  finalTime?: PredictIndexPoint['time'],
): PredictIndexPoint[] => {
  const merged = toOrderedIndexPoints(history, options);
  buffer.forEach((point) =>
    appendIndexPoint(merged, point, {
      ...options,
      final: finalTime !== undefined && point.time === finalTime,
    }),
  );
  return merged;
};

/**
 * A final tick with no `settlementAverage.value` settles at the last
 * `average60s` before it, not at its own (post-close) average.
 */
export const withSettledValue = (
  tick: PredictIndexLive,
  previous: PredictIndexLive | undefined,
): PredictIndexLive => {
  const settlement = tick.settlementAverage;
  if (!settlement?.final || settlement.value !== undefined || !previous) {
    return tick;
  }
  return {
    ...tick,
    settlementAverage: { ...settlement, value: previous.average60s },
  };
};

/** The series point of a tick. The final point carries the settled value. */
export const toIndexPoint = ({
  observedAt,
  average60s,
  settlementAverage,
}: PredictIndexLive): PredictIndexPoint => ({
  time: observedAt,
  value:
    (settlementAverage?.final ? settlementAverage.value : undefined) ??
    average60s,
});
