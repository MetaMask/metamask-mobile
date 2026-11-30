import { KALSHI_VENUE_ID } from '../../adapters/remote/KalshiRemoteAdapter';
import type {
  PredictCryptoUpDownWindow,
  PredictEvent,
  PredictMarket,
  PredictTimestamp,
} from '../../types';

/**
 * An Event that renders as a live timed window, such as a crypto Up/Down
 * round, instead of a standard Event. `startsAt` and `endsAt` are the clock
 * input of the window: pass them to `getWindowTimeRemainingMs`.
 */
export interface PredictEventLiveWindow {
  kind: PredictCryptoUpDownWindow['kind'];
  window: PredictCryptoUpDownWindow;
  /** The Event's open time. */
  startsAt: PredictTimestamp;
  /** The Event's close time. */
  endsAt: PredictTimestamp;
  /** The one Market that holds the Up (`yes`) and Down (`no`) Outcomes. */
  market: PredictMarket;
}

/**
 * The one rule that picks the Up/Down presentation for an Event.
 *
 * An Event is a live window when it is a Kalshi Event (the only Venue whose
 * live data serves the `index` topic), its parsed `window` is a known kind,
 * it has the open and close times the clock needs, and its first Market has
 * both a `yes` (Up) and a `no` (Down) Outcome. Anything else is a standard
 * Event, so a card or screen that gets `undefined` falls back to the
 * standard composition. The Kalshi feature flag is a separate check made by
 * the caller.
 */
export const getEventLiveWindow = (
  event: PredictEvent,
): PredictEventLiveWindow | undefined => {
  const { venueId, window: eventWindow, startsAt, closesAt, markets } = event;

  if (venueId !== KALSHI_VENUE_ID || eventWindow?.kind !== 'crypto_up_down') {
    return undefined;
  }

  const [market] = markets;
  if (!startsAt || !closesAt || !market) {
    return undefined;
  }

  const sides = market.outcomes.map((outcome) => outcome.side);
  if (!sides.includes('yes') || !sides.includes('no')) {
    return undefined;
  }

  return {
    kind: eventWindow.kind,
    window: eventWindow,
    startsAt,
    endsAt: closesAt,
    market,
  };
};
