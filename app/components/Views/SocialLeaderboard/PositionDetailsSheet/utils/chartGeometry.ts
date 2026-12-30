export interface ChartPoint {
  x: number;
  y: number;
}

export interface ChartFrame {
  width: number;
  height: number;
  /** Vertical breathing room so the line and pills never touch the edges. */
  insetTop: number;
  insetBottom: number;
  /** Room kept free on the left, e.g. so a marker at index 0 isn't clipped. Defaults to 0. */
  insetLeft?: number;
  /** Room kept free on the right, e.g. for price labels. Defaults to 0. */
  insetRight?: number;
}

export interface ValueDomain {
  min: number;
  max: number;
}

export interface ChartScale {
  toX: (index: number) => number;
  toY: (value: number) => number;
  indexAtX: (x: number) => number;
}

/**
 * The y range the chart draws: the line and every reference level, so an
 * entry far from the current price still lands on the chart. A flat series
 * is padded by 1% so it has some height.
 */
export function buildValueDomain(
  values: readonly number[],
  extraValues: readonly number[] = [],
): ValueDomain | null {
  const finite = [...values, ...extraValues].filter(Number.isFinite);
  if (finite.length === 0) return null;
  let min = Math.min(...finite);
  let max = Math.max(...finite);
  if (min === max) {
    const flatPad = Math.abs(min) * 0.01 || 1;
    min -= flatPad;
    max += flatPad;
  }
  return { min, max };
}

/**
 * Linear index → x and value → y mapping over {@link buildValueDomain}.
 * Vertical breathing room comes from the frame insets, not from padding the
 * domain. The line ends `insetRight` before the frame's right edge.
 */
export function buildChartScale({
  values,
  extraValues = [],
  frame,
}: {
  values: readonly number[];
  extraValues?: readonly number[];
  frame: ChartFrame;
}): ChartScale | null {
  const count = values.length;
  const insetLeft = frame.insetLeft ?? 0;
  const insetRight = frame.insetRight ?? 0;
  const plotWidth = frame.width - insetLeft - insetRight;
  if (count < 2 || plotWidth <= 0 || frame.height <= 0) return null;

  const domain = buildValueDomain(values, extraValues);
  if (!domain) return null;
  const { min, max } = domain;

  const plotHeight = frame.height - frame.insetTop - frame.insetBottom;
  const lastIndex = count - 1;

  return {
    toX: (index) => insetLeft + (index / lastIndex) * plotWidth,
    toY: (value) =>
      frame.insetTop + (1 - (value - min) / (max - min)) * plotHeight,
    indexAtX: (x) => {
      const clamped = Math.min(Math.max(x - insetLeft, 0), plotWidth);
      return Math.round((clamped / plotWidth) * lastIndex);
    },
  };
}

export function buildLinePoints(
  values: readonly number[],
  scale: ChartScale,
): ChartPoint[] {
  return values.map((value, index) => ({
    x: scale.toX(index),
    y: scale.toY(value),
  }));
}

export function buildLinePath(points: readonly ChartPoint[]): string {
  return points
    .map(
      (point, index) =>
        `${index === 0 ? 'M' : 'L'}${point.x.toFixed(2)},${point.y.toFixed(2)}`,
    )
    .join(' ');
}

/** Exact length of the polyline, which the line-draw dash animation needs. */
export function measurePolylineLength(points: readonly ChartPoint[]): number {
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    length += Math.hypot(
      points[i].x - points[i - 1].x,
      points[i].y - points[i - 1].y,
    );
  }
  return length;
}

/** Index of the marker closest to `x` within `threshold`, else `-1`. */
export function findNearestMarkerIndex(
  markerXs: readonly number[],
  x: number,
  threshold: number,
): number {
  let bestIndex = -1;
  let bestDistance = threshold;
  markerXs.forEach((markerX, index) => {
    const distance = Math.abs(markerX - x);
    if (distance <= bestDistance) {
      bestDistance = distance;
      bestIndex = index;
    }
  });
  return bestIndex;
}
