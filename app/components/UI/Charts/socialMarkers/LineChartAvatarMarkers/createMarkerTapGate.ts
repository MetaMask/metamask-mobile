import { LINE_MARKER_TAP_TOLERANCE_PX } from '../constants';

/**
 * Tells a marker tap apart from a scrub inside the line chart's PanResponder.
 *
 * `start` returns true when the touch began on a face; the caller then holds
 * off the scrub (no crosshair jump under the finger). `move` returns true
 * while the finger stays within the tap tolerance; once it travels further the
 * touch becomes a normal scrub for the rest of the gesture. `end` returns the
 * tapped trade ids when the gesture is still a tap, else null.
 *
 * Touches that start off a face never enter the gate, so scrubbing is
 * unchanged when there are no markers.
 */
export interface MarkerTapGate {
  start: (x: number, y: number) => boolean;
  move: (x: number, y: number) => boolean;
  end: () => string[] | null;
}

export function createMarkerTapGate(
  hitTest: (x: number, y: number) => string[] | null,
): MarkerTapGate {
  let pending: { ids: string[]; x: number; y: number } | null = null;

  return {
    start: (x, y) => {
      const ids = hitTest(x, y);
      pending = ids?.length ? { ids, x, y } : null;
      return pending !== null;
    },
    move: (x, y) => {
      if (!pending) return false;
      if (
        Math.hypot(x - pending.x, y - pending.y) <= LINE_MARKER_TAP_TOLERANCE_PX
      ) {
        return true;
      }
      pending = null;
      return false;
    },
    end: () => {
      const ids = pending?.ids ?? null;
      pending = null;
      return ids;
    },
  };
}
