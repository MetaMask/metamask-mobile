import { useEffect } from 'react';
import { useIsFocused } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';
import {
  useNetworkTier,
  type NetworkTier,
} from '../../../../../hooks/useNetworkTier';
import type {
  PredictEntityId,
  PredictTimestamp,
  PredictVenueId,
} from '../../types';
import { useAppActive } from './liveWindowVisibility';
import {
  refreshFeedsListingWindow,
  WINDOW_ROLLOVER_RETRY_MS,
} from './useWindowRollover';

/**
 * How long after a window opens the card keeps reading the Feed for its price
 * to beat. The Venue sets it some seconds after the open (about 10 s in
 * production, up to about 30 s on Kalshi DEMO). After this the card relies on
 * the surface's normal Feed reads.
 */
export const PRICE_TO_BEAT_WAIT_MS = 2 * 60_000;

/** The rare re-read the device-capability matrix asks for on a 2G or 3G link. */
export const PRICE_TO_BEAT_SLOW_RETRY_MS = 15_000;

/**
 * The period of the price-to-beat re-read on `networkTier`, or undefined for
 * no read. Without a network nothing is read; on a slow cellular link the
 * read is rare. An unknown tier reads at the product default. The hardware
 * tier does not change the period (the caller already drops the reads on LOW
 * hardware over a slow link).
 */
export const getPriceToBeatRetryMs = (
  networkTier: NetworkTier | null,
): number | undefined => {
  switch (networkTier) {
    case 'NONE':
      return undefined;
    case 'SLOW_CELLULAR':
      return PRICE_TO_BEAT_SLOW_RETRY_MS;
    default:
      return WINDOW_ROLLOVER_RETRY_MS;
  }
};

export interface UsePriceToBeatRefreshOptions {
  /** The window's open time (`PredictEventLiveWindow['startsAt']`). */
  opensAt: PredictTimestamp;
  /**
   * The window's close time (`PredictEventLiveWindow['endsAt']`). No read
   * starts at or after it.
   */
  closesAt?: PredictTimestamp;
  /**
   * True while the card shows the window without a price to beat. The caller
   * also turns it off when the window closes, when the device does not allow
   * live reads, or when the card hides (`useLiveWindowVisible`).
   */
  enabled: boolean;
}

/**
 * Reads again the Feeds that list an open window while its price to beat is
 * not set. The `index` topic carries only the coin price, not the price to
 * beat, so the Feed is the only source. The window that a Feed hands over at
 * a roll-over is often read before the Venue sets the price, and the surface
 * does not read that Feed again for minutes, so the card would show no target
 * and no odds until then.
 *
 * One timer per card: a read every period (`getPriceToBeatRetryMs`) on a grid
 * that starts at the open, until the price arrives (`enabled` turns off), the
 * screen loses focus, the card unmounts, the window closes, or
 * `PRICE_TO_BEAT_WAIT_MS` after the open. The timer stops while the app is in
 * the background and starts again from the clock on resume. Each timer
 * checks the deadline and the close time again when it fires, so a timer
 * that a suspended app delivers late never reads for a window that is over.
 * Cards of windows that open together read at the same moments, and the
 * reads share the roll-over's in-flight check (`refreshFeedsListingWindow`),
 * so two cards of one Feed make one read at a time.
 */
export const usePriceToBeatRefresh = (
  venueId: PredictVenueId,
  eventId: PredictEntityId,
  { opensAt, closesAt, enabled }: UsePriceToBeatRefreshOptions,
): void => {
  const queryClient = useQueryClient();
  const isFocused = useIsFocused();
  const isAppActive = useAppActive();
  const periodMs = getPriceToBeatRetryMs(useNetworkTier());
  const isActive = enabled && isFocused && isAppActive;
  const opensAtMs = Date.parse(opensAt);
  const parsedClosesAtMs = closesAt === undefined ? NaN : Date.parse(closesAt);
  // An absent or unreadable close time leaves only the wait limit.
  const closesAtMs = Number.isNaN(parsedClosesAtMs)
    ? Number.POSITIVE_INFINITY
    : parsedClosesAtMs;

  useEffect(() => {
    if (!isActive || periodMs === undefined || !Number.isFinite(opensAtMs)) {
      return undefined;
    }

    const stopAtMs = opensAtMs + PRICE_TO_BEAT_WAIT_MS;
    const isOver = (atMs: number) => atMs > stopAtMs || atMs >= closesAtMs;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const scheduleNext = (): void => {
      const nowMs = Date.now();
      // The next grid point strictly after now: open + period, + 2 periods...
      const periodsPassed = Math.max(
        0,
        Math.floor((nowMs - opensAtMs) / periodMs),
      );
      const readAtMs = opensAtMs + (periodsPassed + 1) * periodMs;
      if (isOver(readAtMs)) {
        timer = undefined;
        return;
      }
      timer = setTimeout(() => {
        // The callback can run late (a suspended app): check the clock again.
        if (isOver(Date.now())) {
          timer = undefined;
          return;
        }
        refreshFeedsListingWindow(queryClient, venueId, eventId).catch(
          () => undefined,
        );
        scheduleNext();
      }, readAtMs - nowMs);
    };
    scheduleNext();

    return (): void => clearTimeout(timer);
  }, [
    isActive,
    periodMs,
    opensAtMs,
    closesAtMs,
    queryClient,
    venueId,
    eventId,
  ]);
};
