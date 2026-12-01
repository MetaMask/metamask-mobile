// Pure (chart/DOM-independent) grouping helpers for the follower avatar
// overlay — ASSETS-4102. Kept separate from index.ts so they can be unit-tested
// directly.
//
// Rule set:
// - The smallest group is ONE candle: every marker snapped to the same bar
//   joins the same group, so zooming in never splits a single candle.
// - A group always draws at a fixed width: at most MAX_FACES overlapping faces
//   (+ a count badge when it holds more), independent of how many trades it has.
// - Adjacent groups whose drawn footprints would overlap are merged left to
//   right; as the user zooms in (bars spread apart) multi-candle groups split.
//   A small hysteresis keeps a pair merged until it clearly separates, so the
//   grouping doesn't flicker at the threshold during a pinch.
// - A merged group is drawn over its TALLEST candle (the one whose high is the
//   group's Y anchor), never between candles, so it always sits on a real bar.
// - When zoomed in, the fan step shrinks with bar spacing (`fanStepPx`) so one
//   candle's group fits its own slot: neighbouring candles split as soon as
//   bars can hold a group, instead of staying merged until bars are wider
//   than a full 17px-step fan.
// - Overlap is measured on the footprint actually drawn: the same width
//   (distinct-trader faces, `drawnWidthPx`) and the same edge-clamped center
//   (`clampGroupX`) that planGroupRender uses, so merge decisions match what
//   is on screen.
// - Edge clamping only nudges the fan of an ON-plot group inward, by at most
//   the fan's half-spread (a face always stays over its candle) and tapering
//   to 0 at the plot edge (no jump). A group whose anchor is off-plot is never
//   pulled back in — it scrolls out and is clipped by the overlay. Visibility
//   itself is decided per marker in pixels by index.ts (`isXWithinPlot`).

import type { AvatarMarker } from '../../messages/contract';
import type { AvatarCluster } from './state';
import {
  AVATAR_FAN_PX,
  AVATAR_SIZE,
  GROUP_GAP_PX,
  HYSTERESIS_PX,
  MAX_FACES,
  MIN_FAN_PX,
} from './constants';

/**
 * Fan step (px) for the current bar spacing.
 *
 * Once bars are wide enough that a full MAX_FACES group fits one bar slot with
 * GROUP_GAP_PX + HYSTERESIS_PX to spare at a step >= MIN_FAN_PX, the step is
 * the widest that fits (capped at AVATAR_FAN_PX), so neighbouring candles get
 * their own groups (~48px bars instead of ~70px with a fixed 17px step).
 * Below that, neighbouring busy candles merge anyway, so the full design fan
 * is kept. Depends only on bar spacing, so it can't oscillate frame to frame.
 */
export function fanStepPx(barSpacing: number): number {
  if (!Number.isFinite(barSpacing) || barSpacing <= 0) return AVATAR_FAN_PX;
  const room = barSpacing - GROUP_GAP_PX - HYSTERESIS_PX - AVATAR_SIZE;
  const step = room / (MAX_FACES - 1);
  if (step < MIN_FAN_PX) return AVATAR_FAN_PX;
  return Math.min(AVATAR_FAN_PX, step);
}

/** Per-marker on-screen layout, resolved once per positioning pass. */
export interface MarkerLayout {
  marker: AvatarMarker;
  /** Index of the bar the marker snaps to. */
  barIdx: number;
  /** Center X of the marker's candle, in overlay px. */
  x: number;
  /** Y anchor price (candle high), or null when unavailable. */
  anchorPrice: number | null;
}

/** A rendered group: one or more adjacent candles' worth of markers. */
export interface MarkerGroup {
  /** All markers in the group, ascending by time. */
  members: MarkerLayout[];
  /** Center X of the drawn group, in overlay px. */
  x: number;
  /** Topmost candle high across the group's candles (null if none known). */
  anchorPrice: number | null;
  /** Leftmost / rightmost bar index covered by the group. */
  minBarIdx: number;
  maxBarIdx: number;
}

/** Stable marker id as a string. */
export function markerIdOf(layout: MarkerLayout): string {
  return String(layout.marker.id);
}

/** Number of faces actually drawn for a group of `n` markers. */
export function faceCount(n: number): number {
  return Math.max(0, Math.min(n, MAX_FACES));
}

/** On-screen width (px) of a group of `n` faces at fan step `fanPx`. */
export function groupWidthPx(n: number, fanPx: number = AVATAR_FAN_PX): number {
  const faces = faceCount(n);
  if (faces === 0) return 0;
  return AVATAR_SIZE + (faces - 1) * fanPx;
}

function maxAnchor(a: number | null, b: number | null): number | null {
  if (a == null) return b;
  if (b == null) return a;
  return Math.max(a, b);
}

function byTimeThenId(a: MarkerLayout, b: MarkerLayout): number {
  if (a.marker.time !== b.marker.time) return a.marker.time - b.marker.time;
  const ia = markerIdOf(a);
  const ib = markerIdOf(b);
  if (ia === ib) return 0;
  return ia < ib ? -1 : 1;
}

/**
 * Buckets layouts by candle (`barIdx`): one group per bar with at least one
 * marker, sorted ascending by X.
 */
export function bucketByCandle(
  layouts: readonly MarkerLayout[],
): MarkerGroup[] {
  const byBar = new Map<number, MarkerGroup>();
  for (const layout of layouts) {
    const existing = byBar.get(layout.barIdx);
    if (existing) {
      existing.members.push(layout);
      existing.anchorPrice = maxAnchor(
        existing.anchorPrice,
        layout.anchorPrice,
      );
      continue;
    }
    byBar.set(layout.barIdx, {
      members: [layout],
      x: layout.x,
      anchorPrice: layout.anchorPrice,
      minBarIdx: layout.barIdx,
      maxBarIdx: layout.barIdx,
    });
  }
  const groups = Array.from(byBar.values());
  for (const g of groups) g.members.sort(byTimeThenId);
  groups.sort((a, b) => a.x - b.x);
  return groups;
}

/** Stable group identity: sorted, joined member ids. */
export function groupKeyOf(group: MarkerGroup): string {
  return group.members
    .map(markerIdOf)
    .sort((a, b) => a.localeCompare(b))
    .join('|');
}

/**
 * Which of two groups the merged group is drawn over: an on-plot anchor beats
 * an off-plot one (never hand the group to a candle that is scrolled out),
 * then the higher high (that candle is the Y anchor, so the group sits right
 * above it and clears every lower candle), then the newer (right) group.
 */
function anchorSideOf(
  a: MarkerGroup,
  b: MarkerGroup,
  plotWidth: number | undefined,
): MarkerGroup {
  if (plotWidth !== undefined) {
    const aOn = a.x >= 0 && a.x <= plotWidth;
    const bOn = b.x >= 0 && b.x <= plotWidth;
    if (aOn !== bOn) return aOn ? a : b;
  }
  if (a.anchorPrice == null) return b;
  if (b.anchorPrice == null) return a;
  return a.anchorPrice > b.anchorPrice ? a : b;
}

function mergeTwo(
  a: MarkerGroup,
  b: MarkerGroup,
  plotWidth?: number,
): MarkerGroup {
  const anchor = anchorSideOf(a, b, plotWidth);
  return {
    members: a.members.concat(b.members).sort(byTimeThenId),
    // Over the anchor candle, not the midpoint (which lands between bars).
    x: anchor.x,
    anchorPrice: anchor.anchorPrice ?? maxAnchor(a.anchorPrice, b.anchorPrice),
    minBarIdx: Math.min(a.minBarIdx, b.minBarIdx),
    maxBarIdx: Math.max(a.maxBarIdx, b.maxBarIdx),
  };
}

export interface MergeOptions {
  /**
   * Plot width (px). When set, footprints are measured at the edge-clamped
   * center that will actually be rendered (`renderedGroupX`); when omitted,
   * at the raw group center.
   */
  plotWidth?: number;
  /** Minimum gap (px) between two drawn footprints before they merge. */
  gapPx?: number;
  /** Group keys rendered last frame (drives hysteresis). */
  prevMergedKeys?: ReadonlySet<string>;
  /** Extra clearance a previously-merged pair needs before splitting. */
  hysteresisPx?: number;
  /** Fan step (px) the groups are drawn with (see fanStepPx). */
  fanPx?: number;
}

/**
 * Merges X-sorted groups whose drawn footprints would overlap (closer than
 * `gapPx`), left to right, repeating until stable (a merge re-centers and can
 * widen a group, which may then touch its neighbour). Footprints use the same
 * width + center that planGroupRender draws (`drawnWidthPx` /
 * `renderedGroupX`), so a merge never disagrees with what is on screen.
 *
 * `prevMergedKeys` holds the group keys rendered last frame. Two groups whose
 * members all belonged to one previous group need `gapPx + hysteresisPx` of
 * clearance before splitting, which prevents flicker at the threshold.
 */
export function mergeOverlappingGroups(
  groups: readonly MarkerGroup[],
  {
    plotWidth,
    gapPx = GROUP_GAP_PX,
    prevMergedKeys = new Set<string>(),
    hysteresisPx = HYSTERESIS_PX,
    fanPx = AVATAR_FAN_PX,
  }: MergeOptions = {},
): MarkerGroup[] {
  // markerId -> previous group key, to detect "was merged last frame".
  const prevGroupOf = new Map<string, string>();
  for (const key of prevMergedKeys) {
    for (const id of key.split('|')) prevGroupOf.set(id, key);
  }
  const wereTogether = (a: MarkerGroup, b: MarkerGroup): boolean => {
    const ka = prevGroupOf.get(markerIdOf(a.members[0]));
    if (!ka) return false;
    return ka === prevGroupOf.get(markerIdOf(b.members[0]));
  };
  const footprint = (group: MarkerGroup): { cx: number; half: number } => {
    const width = drawnWidthPx(group, fanPx);
    const cx =
      plotWidth === undefined
        ? group.x
        : clampGroupX(group.x, width, plotWidth);
    return { cx, half: width / 2 };
  };
  const sortByRenderedX = (list: MarkerGroup[]): MarkerGroup[] =>
    list
      .map((group) => ({ group, cx: footprint(group).cx }))
      .sort((a, b) => a.cx - b.cx)
      .map(({ group }) => group);

  const shouldMerge = (left: MarkerGroup, right: MarkerGroup): boolean => {
    const a = footprint(left);
    const b = footprint(right);
    const gap = b.cx - b.half - (a.cx + a.half);
    const required = gapPx + (wereTogether(left, right) ? hysteresisPx : 0);
    return gap < required;
  };

  let current = sortByRenderedX(groups.slice());
  let changed = true;
  while (changed && current.length > 1) {
    const pass = mergeAdjacentPass(current, shouldMerge, plotWidth);
    changed = pass.changed;
    current = sortByRenderedX(pass.groups);
  }
  return current;
}

/**
 * One left-to-right pass of {@link mergeOverlappingGroups}: folds each group
 * into its left neighbour when `shouldMerge` says their footprints collide.
 */
function mergeAdjacentPass(
  groups: readonly MarkerGroup[],
  shouldMerge: (left: MarkerGroup, right: MarkerGroup) => boolean,
  plotWidth: number | undefined,
): { groups: MarkerGroup[]; changed: boolean } {
  const next: MarkerGroup[] = [];
  let changed = false;
  for (const group of groups) {
    const prev = next.at(-1);
    if (prev && shouldMerge(prev, group)) {
      next[next.length - 1] = mergeTwo(prev, group, plotWidth);
      changed = true;
    } else {
      next.push(group);
    }
  }
  return { groups: next, changed };
}

/**
 * Rendered center X for a drawn group of `width` px whose anchor (candle
 * center, or merged-span center) is at `x`.
 *
 * Anchor off-plot (`x < 0` or `x > plotWidth`): returned unchanged — an
 * off-screen candle is never pulled back in; the overlay clips it instead.
 *
 * Anchor on-plot: the center is nudged inward toward keeping the whole fan
 * inside the plot, by at most the fan's half-spread
 * (`(width - AVATAR_SIZE) / 2`, so the outermost face still sits over the
 * anchor) and at most the anchor's distance to the nearest plot edge (so the
 * shift tapers to 0 at the edge and the group never jumps as its anchor
 * crosses it). A single face (no spread) never moves; the overlay clips it.
 */
export function clampGroupX(
  x: number,
  width: number,
  plotWidth: number,
): number {
  if (!(x >= 0 && x <= plotWidth)) return x;
  const half = width / 2;
  const target =
    plotWidth <= width
      ? plotWidth / 2
      : Math.min(Math.max(x, half), plotWidth - half);
  const limit = Math.min(
    Math.max(0, (width - AVATAR_SIZE) / 2),
    x,
    plotWidth - x,
  );
  return x + Math.min(limit, Math.max(-limit, target - x));
}

/** Width (px) a group actually draws: one face per distinct trader, capped. */
export function drawnWidthPx(
  group: MarkerGroup,
  fanPx: number = AVATAR_FAN_PX,
): number {
  return groupWidthPx(pickFaces(group.members).length, fanPx);
}

function traderKeyOf(marker: AvatarMarker): string {
  return marker.traderName ?? marker.avatarUrl ?? `id:${String(marker.id)}`;
}

/**
 * Picks up to `max` faces for a group: the most recent marker of each distinct
 * trader, newest traders first, returned in ascending time order (left = older).
 * Distinct traders only: a trader with several trades in the group shows once
 * (the count badge accounts for the rest).
 */
export function pickFaces(
  members: readonly MarkerLayout[],
  max: number = MAX_FACES,
): MarkerLayout[] {
  const picked: MarkerLayout[] = [];
  const seen = new Set<string>();
  for (let i = members.length - 1; i >= 0 && picked.length < max; i--) {
    const key = traderKeyOf(members[i].marker);
    if (seen.has(key)) continue;
    seen.add(key);
    picked.push(members[i]);
  }
  return picked.sort(byTimeThenId);
}

/**
 * Badge label (total trade count) for a group of `n` markers drawn with
 * `facesShown` faces; null when every trade already has a visible face. With
 * distinct-trader faces this is normally `n > MAX_FACES`, but it also covers a
 * single trader with several trades (1 face, n > 1).
 */
export function countBadgeLabel(
  n: number,
  facesShown: number = faceCount(n),
): string | null {
  if (n <= facesShown) return null;
  return n > 99 ? '99+' : String(n);
}

/** Everything the DOM layer needs to draw one frame of grouped markers. */
export interface GroupRenderPlan {
  /** One entry per drawn face (at most MAX_FACES per group). `y` = anchor price. */
  faces: AvatarCluster[];
  /** Face key -> count label, for the single face per group carrying the disc. */
  badgeByFaceKey: Map<string, string>;
  /** markerId -> every member id of its group (what a tap reports). */
  tapIdsByMarkerId: Map<string, string[]>;
  /** Keys of the groups in this frame (fed back for merge hysteresis). */
  groupKeys: Set<string>;
}

/**
 * Turns merged groups into drawable faces: picks up to MAX_FACES distinct-trader
 * faces per group, fans them around the group center (edge-clamped only while
 * the anchor is on-plot — see clampGroupX; pass the same `plotWidth` to
 * mergeOverlappingGroups so merging sees these exact positions), and records
 * the count label and tap membership. Face keys are `g:<groupKey>:<slot>`, so a
 * key only changes when the group's membership changes (merge/split/new data),
 * never on a pure reposition frame.
 */
export function planGroupRender(
  groups: readonly MarkerGroup[],
  plotWidth: number,
  fanPx: number = AVATAR_FAN_PX,
): GroupRenderPlan {
  const faces: AvatarCluster[] = [];
  const badgeByFaceKey = new Map<string, string>();
  const tapIdsByMarkerId = new Map<string, string[]>();
  const groupKeys = new Set<string>();

  for (const group of groups) {
    if (!group.members.length) continue;
    const key = groupKeyOf(group);
    groupKeys.add(key);
    const ids = key.split('|');
    for (const member of group.members) {
      tapIdsByMarkerId.set(markerIdOf(member), ids);
    }

    const picked = pickFaces(group.members);
    const width = groupWidthPx(picked.length, fanPx);
    const cx = clampGroupX(group.x, width, plotWidth);
    const mid = (picked.length - 1) / 2;
    picked.forEach((face, slot) => {
      faces.push({
        key: `g:${key}:${slot}`,
        marker: face.marker,
        x: cx + (slot - mid) * fanPx,
        y: group.anchorPrice,
      });
    });

    const label = countBadgeLabel(group.members.length, picked.length);
    if (label) badgeByFaceKey.set(`g:${key}:${Math.floor(mid)}`, label);
  }

  return { faces, badgeByFaceKey, tapIdsByMarkerId, groupKeys };
}
