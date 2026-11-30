// SPIKE(P0) — ASSETS-4102 THROWAWAY: canvas composites used as native bar-mark
// `imageUrl`s (PNG data URIs), cached and built async (image decode):
//  - face composite: avatar (or initials disc) clipped to a circle + a
//    buy(+)/sell(−) direction badge tangent to the rim at bottom-right (45°);
//  - cluster composite (SPIKE_CLUSTER_COMPOSITE): up to 3 faces overlapping
//    VERTICALLY (the DOM overlay's horizontal fan, rotated), each with its own
//    side ring + edge badge, plus the group-count disc overlapping the top face.
//
// How TV v30.1.0 draws an image mark (library bundle, bar-marks renderer `Bi`
// + the image branch of the renderer):
//   size (device px) r = round(markSize * dpr), ring a = max(1, round(dpr * bw))
//   u = r/2 - a/2                                  (image/clip circle radius)
//   arc(x, y, u) -> fill(background) -> clip(createCircle(x, y, u)) ->
//   drawImage(img, x-u, y-u, 2u, 2u) -> stroke(ring, lineWidth a)
// The ring is stroked CENTRED on the clip circle, i.e. it covers the outer a/2
// of the image. So the composite's full canvas maps to a circle of diameter
// (markSize - borderWidth), and a badge tangent to the canvas circle has its
// outer a/2 painted over by the ring -> it reads as attached to the rim.

/** Face composite canvas size (px). >= 2-3x any rendered face mark (16-32px). */
export const SPIKE_COMPOSITE_PX = 64;
/** Direction badge diameter as a fraction of the face diameter. */
export const SPIKE_BADGE_RATIO = 0.33;
/**
 * Mark px between the badge's outer edge and the face's clip circle. 0 =
 * tangent (the TV ring, centred on the clip edge, overlaps the badge rim by
 * borderWidth/2 so it merges with the ring). Negative values are clamped to 0
 * (anything past the clip circle would be cut).
 */
// SPIKE(P0): possibly can be removed after DS confirmation
export const SPIKE_BADGE_INSET_PX = 0;
/** Badge outline width (mark px), for contrast against the avatar. */
export const SPIKE_BADGE_OUTLINE_PX = 1;
/** Glyph colour (+/−). The DOM overlay used theme.backgroundColor; design asked for white. */
export const SPIKE_BADGE_GLYPH_COLOR = 'white';
/** Glyph stroke width as a fraction of the badge diameter. */
const GLYPH_STROKE_RATIO = 0.16;
/** Glyph arm length as a fraction of the badge diameter. */
const GLYPH_ARM_RATIO = 0.5;

// ----- Cluster composite layout (DOM-overlay style fan) --------------------
// SPIKE(P0): possibly can be removed after DS confirmation
/** Cluster composite canvas size (px): ~3x a 52px cluster mark. */
export const SPIKE_CLUSTER_COMPOSITE_PX = 160;
/** Face-to-face step / face diameter (overlay: AVATAR_FAN_PX / AVATAR_SIZE = 17/28). */
export const SPIKE_CLUSTER_FACE_STEP_RATIO = 17 / 28;
/** Count disc diameter / face diameter (overlay: COUNT_BADGE_SIZE / AVATAR_SIZE = 24/28). */
export const SPIKE_CLUSTER_COUNT_RATIO = 24 / 28;
/** How much of the top face the count disc covers / face diameter (overlay: 10px of 28). */
export const SPIKE_CLUSTER_COUNT_OVERLAP_RATIO = 10 / 28;
/** Margin (canvas px) kept inside the TV clip circle around the whole column. */
export const SPIKE_CLUSTER_MARGIN_PX = 2;
/** Face side ring width (mark px) inside the cluster (single marks use TV's ring). */
export const SPIKE_CLUSTER_RING_PX = 2;
/** Background-coloured halo (mark px) separating overlapping faces (overlay: 1.5px). */
export const SPIKE_CLUSTER_HALO_PX = 1.5;

export type FaceDirection = 'buy' | 'sell';

export interface BadgeGeometry {
  /** Canvas size (px). */
  size: number;
  /** Avatar circle radius in canvas px (= size / 2). */
  avatarR: number;
  cx: number;
  cy: number;
  /** Badge radius in canvas px (outline included). */
  r: number;
  /** Outline width in canvas px. */
  outline: number;
  /** Inset in canvas px between the badge's outer edge and the avatar edge. */
  inset: number;
}

/**
 * Badge circle at 45° (bottom-right) of a face of diameter `canvasPx`, outer
 * edge `insetMarkPx` (mark px, clamped >= 0) inside the face circle; 0 =
 * tangent. `markPx` = rendered face diameter that the canvas maps onto.
 */
export function badgeGeometry(
  canvasPx: number = SPIKE_COMPOSITE_PX,
  markPx: number = 22,
  ratio: number = SPIKE_BADGE_RATIO,
  insetMarkPx: number = SPIKE_BADGE_INSET_PX,
): BadgeGeometry {
  const scale = canvasPx / Math.max(1, markPx);
  const avatarR = canvasPx / 2;
  const r = (ratio * canvasPx) / 2;
  const inset = Math.max(0, insetMarkPx) * scale;
  const dist = Math.max(0, avatarR - inset - r);
  const d = dist * Math.SQRT1_2;
  return {
    size: canvasPx,
    avatarR,
    cx: avatarR + d,
    cy: avatarR + d,
    r,
    outline: SPIKE_BADGE_OUTLINE_PX * scale,
    inset,
  };
}

/** Cache key: avatar identity + direction. */
export function compositeKeyOf(
  avatarKey: string,
  direction: FaceDirection,
): string {
  return `${direction}|${avatarKey}`;
}

export interface FaceSpec {
  /** Stable avatar identity (`img:<avatarUrl>` or `ini:<AB>`). */
  avatarKey: string;
  direction: FaceDirection;
  /** Avatar data URI; null -> initials disc. */
  src: string | null;
  initials: string;
  initialsBg: string;
  initialsColor: string;
  buyColor: string;
  sellColor: string;
  outlineColor: string;
  /** Rendered mark diameter (px) the composite maps onto. */
  markPx: number;
}

// SPIKE(P0): possibly can be removed after DS confirmation
export interface ClusterSpec {
  /** Faces bottom -> top (oldest -> newest), max 3. */
  faces: readonly FaceSpec[];
  /** Count label ('' = no count disc). */
  countLabel: string;
  countBg: string;
  countBorder: string;
  countText: string;
  /** Background colour for the halo around each face. */
  haloColor: string;
  /** Rendered clip-circle diameter (mark size - borderWidth). */
  markPx: number;
}

export interface Circle {
  cx: number;
  cy: number;
  r: number;
}

export interface ClusterLayout {
  size: number;
  /** TV clip circle radius in canvas px (= size / 2). */
  clipR: number;
  /** Bottom -> top (draw order; later faces over earlier ones). */
  faces: Circle[];
  count: Circle | null;
  /** Face diameter in canvas px. */
  faceD: number;
}

/**
 * Vertical overlapping column centred in the clip circle: faces bottom -> top
 * at FACE_STEP_RATIO * F, count disc overlapping the top face by
 * COUNT_OVERLAP_RATIO * F. F is the largest diameter keeping every circle
 * within `clipR - margin`.
 */
// SPIKE(P0): possibly can be removed after DS confirmation
export function clusterLayout(
  faceCount: number,
  hasCount: boolean,
  canvasPx: number = SPIKE_CLUSTER_COMPOSITE_PX,
  marginPx: number = SPIKE_CLUSTER_MARGIN_PX,
): ClusterLayout {
  const clipR = canvasPx / 2;
  const n = Math.max(1, Math.floor(faceCount));
  // Unit layout (F = 1), y grows downwards, bottom face's bottom at 0.
  const unit: { y: number; r: number; isCount: boolean }[] = [];
  for (let i = 0; i < n; i++) {
    unit.push({
      y: -0.5 - i * SPIKE_CLUSTER_FACE_STEP_RATIO,
      r: 0.5,
      isCount: false,
    });
  }
  if (hasCount) {
    const topFaceTop = -1 - (n - 1) * SPIKE_CLUSTER_FACE_STEP_RATIO;
    const c = SPIKE_CLUSTER_COUNT_RATIO;
    unit.push({
      y: topFaceTop + SPIKE_CLUSTER_COUNT_OVERLAP_RATIO - c / 2,
      r: c / 2,
      isCount: true,
    });
  }
  const top = Math.min(...unit.map((u) => u.y - u.r));
  const mid = top / 2; // span is [top, 0]
  const reach = Math.max(...unit.map((u) => Math.abs(u.y - mid) + u.r));
  const f = Math.max(0, clipR - marginPx) / reach;
  const toCircle = (u: { y: number; r: number }): Circle => ({
    cx: clipR,
    cy: clipR + (u.y - mid) * f,
    r: u.r * f,
  });
  return {
    size: canvasPx,
    clipR,
    faces: unit.filter((u) => !u.isCount).map(toCircle),
    count: hasCount ? toCircle(unit[unit.length - 1]) : null,
    faceD: f,
  };
}

/** Cache key: ordered face keys + directions + count (+ size sig in cache). */
// SPIKE(P0): possibly can be removed after DS confirmation
export function clusterKeyOf(
  spec: Pick<ClusterSpec, 'faces' | 'countLabel'>,
): string {
  const faces = spec.faces
    .map((f) => compositeKeyOf(f.avatarKey, f.direction))
    .join(',');
  return `cluster|${faces}|n=${spec.countLabel}`;
}

type Entry =
  | { status: 'pending' }
  | { status: 'ready'; url: string }
  | { status: 'failed' };

const cache = new Map<string, Entry>();
const MAX_CACHE_ENTRIES = 300;

async function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('avatar decode failed'));
    img.src = src;
  });
}

/** Never rejects: a failed decode -> null (initials disc). */
async function loadOrNull(
  src: string | null,
): Promise<HTMLImageElement | null> {
  if (!src) return null;
  try {
    return await loadImage(src);
  } catch {
    return null;
  }
}

function newCanvas(size: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2d context unavailable');
  return { canvas, ctx };
}

function circlePath(ctx: CanvasRenderingContext2D, c: Circle): void {
  ctx.beginPath();
  ctx.arc(c.cx, c.cy, c.r, 0, Math.PI * 2);
  ctx.closePath();
}

/** Avatar (cover-fit) or initials disc, clipped to `c`. */
function drawAvatar(
  ctx: CanvasRenderingContext2D,
  c: Circle,
  spec: FaceSpec,
  img: HTMLImageElement | null,
): void {
  ctx.save();
  circlePath(ctx, c);
  ctx.clip();
  const x = c.cx - c.r;
  const y = c.cy - c.r;
  const d = c.r * 2;
  if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
    const s = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = (img.naturalWidth - s) / 2;
    const sy = (img.naturalHeight - s) / 2;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, sx, sy, s, s, x, y, d, d);
  } else {
    ctx.fillStyle = spec.initialsBg;
    ctx.fillRect(x, y, d, d);
    ctx.fillStyle = spec.initialsColor;
    ctx.font = `bold ${Math.round(d * 0.36)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // Nudge initials up-left so the badge doesn't cover them.
    ctx.fillText(spec.initials, x + c.r * 0.92, y + c.r * 0.9);
  }
  ctx.restore();
}

/** Direction badge (outline ring + filled disc + glyph) for a face circle `c`. */
function drawBadge(
  ctx: CanvasRenderingContext2D,
  c: Circle,
  spec: FaceSpec,
  facePx: number,
): void {
  const g = badgeGeometry(c.r * 2, facePx);
  const badgeX = c.cx - c.r + g.cx;
  const badgeY = c.cy - c.r + g.cy;
  circlePath(ctx, { cx: badgeX, cy: badgeY, r: g.r });
  ctx.fillStyle = spec.outlineColor;
  ctx.fill();
  circlePath(ctx, { cx: badgeX, cy: badgeY, r: Math.max(1, g.r - g.outline) });
  ctx.fillStyle = spec.direction === 'buy' ? spec.buyColor : spec.sellColor;
  ctx.fill();
  const d = g.r * 2;
  const arm = (d * GLYPH_ARM_RATIO) / 2;
  ctx.strokeStyle = SPIKE_BADGE_GLYPH_COLOR;
  ctx.lineWidth = Math.max(1, d * GLYPH_STROKE_RATIO);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(badgeX - arm, badgeY);
  ctx.lineTo(badgeX + arm, badgeY);
  if (spec.direction === 'buy') {
    ctx.moveTo(badgeX, badgeY - arm);
    ctx.lineTo(badgeX, badgeY + arm);
  }
  ctx.stroke();
}

/** Single-face composite (TV draws the ring). Throws on canvas failure. */
export function drawComposite(
  spec: FaceSpec,
  img: HTMLImageElement | null,
): string {
  const size = SPIKE_COMPOSITE_PX;
  const { canvas, ctx } = newCanvas(size);
  const c = { cx: size / 2, cy: size / 2, r: size / 2 };
  drawAvatar(ctx, c, spec, img);
  drawBadge(ctx, c, spec, spec.markPx);
  return canvas.toDataURL('image/png');
}

/** Cluster composite (faces bottom -> top, count disc last). Throws on canvas failure. */
// SPIKE(P0): possibly can be removed after DS confirmation
export function drawClusterComposite(
  spec: ClusterSpec,
  imgs: readonly (HTMLImageElement | null)[],
): string {
  const layout = clusterLayout(spec.faces.length, spec.countLabel !== '');
  const { canvas, ctx } = newCanvas(layout.size);
  const scale = layout.size / Math.max(1, spec.markPx);
  const facePx = layout.faceD / scale;
  const halo = SPIKE_CLUSTER_HALO_PX * scale;
  const ring = SPIKE_CLUSTER_RING_PX * scale;
  layout.faces.forEach((c, i) => {
    const face = spec.faces[i];
    // Halo first so a face cleanly separates from the one below it.
    circlePath(ctx, { ...c, r: c.r + halo / 2 });
    ctx.fillStyle = spec.haloColor;
    ctx.fill();
    drawAvatar(ctx, c, face, imgs[i] ?? null);
    // Side ring inside the face edge (TV's own ring is transparent here).
    circlePath(ctx, { ...c, r: c.r - ring / 2 });
    ctx.lineWidth = ring;
    ctx.strokeStyle = face.direction === 'buy' ? face.buyColor : face.sellColor;
    ctx.stroke();
    drawBadge(ctx, c, face, facePx);
  });
  if (layout.count) {
    const c = layout.count;
    circlePath(ctx, c);
    ctx.fillStyle = spec.countBg;
    ctx.fill();
    ctx.lineWidth = Math.max(1, scale);
    ctx.strokeStyle = spec.countBorder;
    ctx.stroke();
    ctx.fillStyle = spec.countText;
    ctx.font = `bold ${Math.round(c.r)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(spec.countLabel, c.cx, c.cy + c.r * 0.05);
  }
  return canvas.toDataURL('image/png');
}

/**
 * Shared async cache: returns the ready URL, or null while building / after a
 * failure (callers fall back). `onReady` fires once per newly ready entry;
 * callers batch the refresh. `sig` invalidates everything (colours / size).
 */
function cached(
  key: string,
  sig: string,
  build: () => Promise<string>,
  onReady: () => void,
): string | null {
  if (typeof document === 'undefined') return null;
  const fullKey = `${sig}#${key}`;
  // Bound memory (theme flips / many groups): drop everything past the cap.
  if (cache.size > MAX_CACHE_ENTRIES) cache.clear();
  const hit = cache.get(fullKey);
  if (hit) return hit.status === 'ready' ? hit.url : null;
  cache.set(fullKey, { status: 'pending' });
  build()
    .then((url) => {
      cache.set(fullKey, { status: 'ready', url });
      onReady();
    })
    .catch(() => {
      // Canvas / toDataURL failure -> plain fallback, no retry storm.
      cache.set(fullKey, { status: 'failed' });
    });
  return null;
}

function colourSigOf(f: FaceSpec): string {
  return `${f.buyColor}|${f.sellColor}|${f.outlineColor}|${f.initialsBg}|${f.initialsColor}`;
}

/** Cached face composite for `spec`, or null (pending / failed). */
export function getFaceComposite(
  spec: FaceSpec,
  onReady: () => void,
): string | null {
  return cached(
    `${compositeKeyOf(spec.avatarKey, spec.direction)}|${spec.markPx}`,
    colourSigOf(spec),
    async () => {
      const img = spec.src ? await loadImage(spec.src) : null;
      return drawComposite(spec, img);
    },
    onReady,
  );
}

/** Cached cluster composite for `spec`, or null (pending / failed). */
// SPIKE(P0): possibly can be removed after DS confirmation
export function getClusterComposite(
  spec: ClusterSpec,
  onReady: () => void,
): string | null {
  const first = spec.faces[0];
  const sig = `${first ? colourSigOf(first) : ''}|${spec.countBg}|${spec.countBorder}|${spec.countText}|${spec.haloColor}`;
  return cached(
    `${clusterKeyOf(spec)}|${spec.markPx}`,
    sig,
    async () => {
      const imgs = await Promise.all(
        spec.faces.map(async (f) => loadOrNull(f.src)),
      );
      return drawClusterComposite(spec, imgs);
    },
    onReady,
  );
}

/** Test-only reset. */
export function __resetFaceCompositeCacheForTests(): void {
  cache.clear();
}
