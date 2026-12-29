// DOM for one candle's avatar marker: a round face (image or initials) with a
// buy/sell border ring, plus a count badge when the candle has more trades.

import type { ChartTheme } from '../../core/types';
import type { AvatarMarker } from '../../messages/contract';
import {
  AVATAR_SIZE,
  COUNT_BADGE_FONT_FAMILY,
  COUNT_BADGE_FONT_SIZE,
  COUNT_BADGE_MAX,
  COUNT_BADGE_OFFSET_BOTTOM_PX,
  COUNT_BADGE_OFFSET_RIGHT_PX,
  COUNT_BADGE_SIZE,
  RING_WIDTH_PX,
  TAP_MOVE_TOLERANCE_PX,
} from './constants';

export interface FaceElement {
  el: HTMLDivElement;
  circle: HTMLDivElement;
  badge: HTMLDivElement;
  /** Which face is shown, so updates only touch the DOM when it changes. */
  shown: { markerId: string; src: string | null; count: number } | null;
}

function initialOf(name: string | undefined): string {
  const ch = name?.trim()?.[0];
  return ch ? ch.toUpperCase() : '?';
}

export function countLabel(count: number): string {
  return count > COUNT_BADGE_MAX ? `${COUNT_BADGE_MAX}+` : String(count);
}

function showInitials(circle: HTMLDivElement, marker: AvatarMarker): void {
  circle.replaceChildren(document.createTextNode(initialOf(marker.traderName)));
}

/**
 * Builds the face element. `onTap` fires on a tap (not a pan that starts on
 * the face). `touchend` is the reliable signal in the RN WebView; calling
 * preventDefault there suppresses the synthesized `click`, which is kept for
 * desktop/debug builds.
 */
export function createFaceElement(
  theme: ChartTheme,
  onTap: () => void,
): FaceElement {
  const el = document.createElement('div');
  el.style.cssText =
    `position:absolute;left:0;top:0;width:${AVATAR_SIZE}px;height:${AVATAR_SIZE}px;` +
    'pointer-events:auto;cursor:pointer;will-change:transform;' +
    // The WebView defaults to a serif font; set the MMDS stack for the
    // initials and the count badge.
    `font-family:${COUNT_BADGE_FONT_FAMILY};`;

  const circle = document.createElement('div');
  circle.style.cssText =
    'width:100%;height:100%;border-radius:50%;overflow:hidden;box-sizing:border-box;' +
    `border:${RING_WIDTH_PX}px solid transparent;background:${theme.primaryColor};` +
    `color:${theme.backgroundColor};font-size:${Math.round(AVATAR_SIZE / 2.4)}px;` +
    'font-weight:600;display:flex;align-items:center;justify-content:center;';

  const badge = document.createElement('div');
  badge.style.cssText =
    `position:absolute;right:${COUNT_BADGE_OFFSET_RIGHT_PX}px;` +
    `bottom:${COUNT_BADGE_OFFSET_BOTTOM_PX}px;z-index:10;pointer-events:none;` +
    `box-sizing:border-box;min-width:${COUNT_BADGE_SIZE}px;height:${COUNT_BADGE_SIZE}px;` +
    'padding:0 3px;border-radius:9999px;' +
    `background:${theme.backgroundColor};color:${theme.textDefaultColor};` +
    `border:1px solid ${theme.borderDefaultColor ?? theme.borderColor};` +
    `font-family:${COUNT_BADGE_FONT_FAMILY};font-size:${COUNT_BADGE_FONT_SIZE}px;` +
    `font-weight:500;line-height:${COUNT_BADGE_FONT_SIZE}px;text-align:center;` +
    'font-variant-numeric:tabular-nums;' +
    'display:none;align-items:center;justify-content:center;';

  el.append(circle, badge);

  let touchStart: { x: number; y: number } | null = null;
  el.addEventListener('touchstart', (event: TouchEvent) => {
    const t = event.touches[0];
    touchStart = t ? { x: t.clientX, y: t.clientY } : null;
  });
  el.addEventListener('touchcancel', () => {
    touchStart = null;
  });
  el.addEventListener('touchend', (event: TouchEvent) => {
    const start = touchStart;
    touchStart = null;
    const t = event.changedTouches[0];
    if (!start || !t) return;
    if (
      Math.hypot(t.clientX - start.x, t.clientY - start.y) >
      TAP_MOVE_TOLERANCE_PX
    ) {
      return;
    }
    event.preventDefault();
    onTap();
  });
  el.addEventListener('click', onTap);

  return { el, circle, badge, shown: null };
}

/**
 * Shows `marker` with `count` trades on its candle. `src` is the resolved
 * `data:` URI or null for initials. Only touches the DOM when something changed.
 */
export function updateFaceElement(
  face: FaceElement,
  marker: AvatarMarker,
  src: string | null,
  count: number,
  theme: ChartTheme,
): void {
  const markerId = String(marker.id);
  const prev = face.shown;
  if (prev?.markerId === markerId && prev.src === src && prev.count === count) {
    return;
  }
  face.shown = { markerId, src, count };

  face.circle.style.borderColor =
    marker.intent === 'enter' ? theme.successColor : theme.errorColor;

  if (src) {
    const img = document.createElement('img');
    img.referrerPolicy = 'no-referrer';
    img.style.cssText = 'width:100%;height:100%;object-fit:cover;';
    // Never show a broken-image glyph; fall back to initials.
    img.onerror = () => {
      if (face.shown?.markerId === markerId) showInitials(face.circle, marker);
    };
    img.src = src;
    face.circle.replaceChildren(img);
  } else {
    showInitials(face.circle, marker);
  }

  if (count > 1) {
    face.badge.textContent = countLabel(count);
    face.badge.style.display = 'flex';
  } else {
    face.badge.style.display = 'none';
  }
}
