import type { OHLCVBar } from '../../core/types';
import type { AvatarMarker } from '../../messages/contract';
import { containingBarIndex } from './chartCoordinates';

/** What the overlay draws for one candle: a single face plus a count. */
export interface CandlePick {
  /** Index into the OHLCV series of the candle the trades fall in. */
  barIdx: number;
  /** The face drawn: the lowest-rank trade (ties: latest trade). */
  top: AvatarMarker;
  /** Every trade id on this candle, posted to RN on tap. */
  ids: string[];
}

/** True when `a` should be drawn instead of `b`. Missing rank sorts last. */
const outranks = (a: AvatarMarker, b: AvatarMarker): boolean => {
  const ra = a.rank ?? Number.POSITIVE_INFINITY;
  const rb = b.rank ?? Number.POSITIVE_INFINITY;
  return ra !== rb ? ra < rb : a.time > b.time;
};

/**
 * Buckets markers into the candle each trade falls in and keeps one face per
 * candle. Markers before the first loaded bar are skipped (they reappear once
 * older history is paginated in). Result is ordered by `barIdx`.
 *
 * Done in the WebView (not RN) because only the WebView knows the live bar
 * set: resolution changes and history pagination re-bucket without a bridge
 * round-trip.
 */
export function pickTopPerCandle(
  markers: readonly AvatarMarker[],
  data: readonly OHLCVBar[],
): CandlePick[] {
  const byBar = new Map<number, CandlePick>();
  for (const marker of markers) {
    const barIdx = containingBarIndex(data, marker.time);
    if (barIdx < 0) continue;
    const pick = byBar.get(barIdx);
    if (!pick) {
      byBar.set(barIdx, { barIdx, top: marker, ids: [String(marker.id)] });
      continue;
    }
    pick.ids.push(String(marker.id));
    if (outranks(marker, pick.top)) pick.top = marker;
  }
  return [...byBar.values()].sort((a, b) => a.barIdx - b.barIdx);
}
