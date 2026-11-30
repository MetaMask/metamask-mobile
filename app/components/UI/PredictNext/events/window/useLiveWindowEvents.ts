import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { KALSHI_VENUE_ID } from '../../adapters/remote/KalshiRemoteAdapter';
import { useFeed } from '../../hooks/useFeed';
import type { FeedParams } from '../../queries/marketDataQueries';
import { selectPredictCryptoUpDownEnabled } from '../../selectors/predictConfig';
import type { PredictEvent, PredictFeedId, PredictVenueId } from '../../types';
import { getEventLiveWindow } from './getEventLiveWindow';

const NO_EVENTS: readonly PredictEvent[] = [];

/**
 * Whether an Event takes the Up/Down card: a Kalshi Event with a valid
 * window. Never decided from a Feed key, because Polymarket's static catalog
 * also serves the key `crypto-up-down-live` (for its own 5-minute series).
 */
export const isUpDownCardEvent = (event: PredictEvent): boolean =>
  event.venueId === KALSHI_VENUE_ID && getEventLiveWindow(event) !== undefined;

/**
 * The live Up/Down windows of a Feed, in the Feed's order. The Feed is read
 * only while the Up/Down flag is on and `feedId` is set (the Venue catalog
 * serves the key); an Event without a valid window is left out, so a Feed of
 * another kind never shows here.
 */
export const useLiveWindowEvents = (
  venueId: PredictVenueId,
  feedId: PredictFeedId | undefined,
  params: FeedParams,
) => {
  const isEnabled = useSelector(selectPredictCryptoUpDownEnabled);
  const feed = useFeed(venueId, isEnabled ? feedId : undefined, params);
  const events = useMemo(
    () =>
      feed.data?.pages
        .flatMap((page) => page.events)
        .filter(isUpDownCardEvent) ?? NO_EVENTS,
    [feed.data],
  );

  return { events, isLoading: feed.isLoading, isError: feed.isError };
};
