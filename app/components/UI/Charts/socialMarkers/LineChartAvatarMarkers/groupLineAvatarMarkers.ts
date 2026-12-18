import type { AvatarMarker } from '../../AdvancedChart/AdvancedChart.types';
import {
  LINE_AVATAR_SIZE,
  LINE_MARKER_GAP,
  LINE_MARKER_HIT_SLOP,
  LINE_MARKER_SLOT_PX,
  LINE_MIN_FACE_CENTER_Y,
} from '../constants';

/** One face on the line chart: the top trade of a group plus every trade id. */
export interface LineAvatarMarkerGroup {
  /** Face center in chart pixels. */
  cx: number;
  cy: number;
  /** The face drawn: the lowest-rank trade (ties: latest trade). */
  top: AvatarMarker;
  /** Every trade id in the group, passed to the tap handler. */
  ids: string[];
}

/** Maps a trade to chart pixels; `null` when it is outside the drawn range. */
export type LineMarkerProjector = (
  time: number,
) => { x: number; y: number } | null;

/** True when `a` should be drawn instead of `b`. Missing rank sorts last. */
const outranks = (a: AvatarMarker, b: AvatarMarker): boolean => {
  const ra = a.rank ?? Number.POSITIVE_INFINITY;
  const rb = b.rank ?? Number.POSITIVE_INFINITY;
  return ra !== rb ? ra < rb : a.time > b.time;
};

interface ProjectedMarker {
  marker: AvatarMarker;
  x: number;
  y: number;
}

/**
 * Groups trades by how close they are on screen and keeps one face per group,
 * using the same pick as the candlestick overlay (lowest rank, ties: latest).
 *
 * Grouping is in pixels, not time: walking left to right, a trade joins the
 * open group while it is within {@link LINE_MARKER_SLOT_PX} of the group's
 * first trade. A slot is one face wide, so the time span per face follows the
 * selected range and chart width (about 30 min on 1D, about 9 days on 1Y on a
 * phone) and faces never overlap. The face sits at the group's first trade,
 * just above the line.
 */
export function groupLineAvatarMarkers(
  markers: readonly AvatarMarker[],
  project: LineMarkerProjector,
  chartWidth: number,
): LineAvatarMarkerGroup[] {
  if (!markers.length || chartWidth <= 0) return [];

  const projected: ProjectedMarker[] = [];
  for (const marker of markers) {
    const point = project(marker.time);
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) {
      continue;
    }
    projected.push({ marker, x: point.x, y: point.y });
  }
  projected.sort((a, b) => a.x - b.x);

  const half = LINE_AVATAR_SIZE / 2;
  const groups: LineAvatarMarkerGroup[] = [];
  let anchorX = Number.NEGATIVE_INFINITY;
  for (const { marker, x: rawX, y } of projected) {
    // Group on the clamped position the face is drawn at, so faces pushed in
    // from a chart edge still stay one slot apart. Clamping keeps the order.
    const x = Math.min(Math.max(rawX, half), chartWidth - half);
    const open = groups.at(-1);
    if (open && x - anchorX < LINE_MARKER_SLOT_PX) {
      open.ids.push(String(marker.id));
      if (outranks(marker, open.top)) open.top = marker;
      continue;
    }
    anchorX = x;
    groups.push({
      cx: x,
      cy: Math.max(y - LINE_MARKER_GAP - half, LINE_MIN_FACE_CENTER_Y),
      top: marker,
      ids: [String(marker.id)],
    });
  }
  return groups;
}

/**
 * The group whose 44pt tap target contains the point, nearest center first;
 * `null` when the touch is not on a face.
 */
export function hitTestLineAvatarMarkers(
  groups: readonly LineAvatarMarkerGroup[],
  x: number,
  y: number,
): LineAvatarMarkerGroup | null {
  let best: LineAvatarMarkerGroup | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const group of groups) {
    const dx = Math.abs(group.cx - x);
    const dy = Math.abs(group.cy - y);
    if (dx > LINE_MARKER_HIT_SLOP || dy > LINE_MARKER_HIT_SLOP) continue;
    const distance = Math.hypot(dx, dy);
    if (distance < bestDistance) {
      best = group;
      bestDistance = distance;
    }
  }
  return best;
}
