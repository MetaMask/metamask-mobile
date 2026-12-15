export interface WindowChartInput {
  /** The live series, oldest first. Non-finite values are skipped. */
  values: readonly number[];
  /** The price to beat, or `undefined` while it is not set. */
  target: number | undefined;
  width: number;
  height: number;
  /** Space kept above and below the line, so the line never touches the edge. */
  paddingY: number;
  /** Space kept right of the last point, for the end dot and its halo. */
  paddingRight: number;
}

export interface WindowChartGeometry {
  /** A straight polyline (`M x y L x y ...`), or `''` for fewer than 2 points. */
  path: string;
  /** The newest point: the end dot. Undefined with no data. */
  end: { x: number; y: number } | undefined;
  /** The y of the dashed target line. Undefined without a price to beat. */
  targetY: number | undefined;
}

const NO_GEOMETRY: WindowChartGeometry = {
  path: '',
  end: undefined,
  targetY: undefined,
};

/** Share of the value range kept free above and below the data. */
const DOMAIN_PADDING = 0.1;

const fmt = (value: number) => value.toFixed(1);

/**
 * The geometry of the Up/Down chart: a plain straight line, the dashed target
 * line and the end dot. The x axis is the point index, so the line fills the
 * width from the first point to the last, whatever time the points cover. The
 * y domain holds the data and the target. Pure and cheap, so a card calls it
 * inside `useMemo` and rebuilds only when the series, the target or the size
 * changes.
 *
 * Gaps: no points gives no line, no dot; one point gives a dot at the right
 * end and no line; a missing target gives no target line.
 */
export const buildWindowChart = ({
  values,
  target,
  width,
  height,
  paddingY,
  paddingRight,
}: WindowChartInput): WindowChartGeometry => {
  const finite = values.filter(Number.isFinite);
  const hasTarget = target !== undefined && Number.isFinite(target);
  if (width <= 0 || height <= 0 || (finite.length === 0 && !hasTarget)) {
    return NO_GEOMETRY;
  }

  const domain = hasTarget ? [...finite, target] : finite;
  const rawMin = Math.min(...domain);
  const rawMax = Math.max(...domain);
  const padding = (rawMax - rawMin || 1) * DOMAIN_PADDING;
  const min = rawMin - padding;
  const range = rawMax + padding - min;
  const plotHeight = height - paddingY * 2;
  const plotWidth = Math.max(0, width - paddingRight);
  const toY = (value: number) =>
    height - paddingY - ((value - min) / range) * plotHeight;
  const targetY = hasTarget ? toY(target) : undefined;

  if (finite.length === 0) {
    return { path: '', end: undefined, targetY };
  }

  const step = finite.length > 1 ? plotWidth / (finite.length - 1) : 0;
  const points = finite.map((value, index) => ({
    x: finite.length > 1 ? index * step : plotWidth,
    y: toY(value),
  }));
  const path =
    points.length > 1
      ? points
          .map(
            ({ x, y }, index) =>
              `${index === 0 ? 'M' : 'L'}${fmt(x)} ${fmt(y)}`,
          )
          .join(' ')
      : '';

  return { path, end: points[points.length - 1], targetY };
};
