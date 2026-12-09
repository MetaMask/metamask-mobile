import { useIsFocused } from '@react-navigation/native';
import { useLiveWindowAllowed } from '../events/window/useLiveWindowAllowed';
import {
  LIVE_WINDOW_FEED_PARAMS,
  useLiveWindowEvents,
} from '../events/window/useLiveWindowEvents';
import type { PredictEvent, PredictFeedId, PredictVenueId } from '../types';
import { useEventsWithLiveData } from './useEventsWithLiveData';

export interface UseLiveWindowCardEventsOptions {
  /**
   * False while the cards' block is scrolled out of view. The live odds are
   * then released; the Feed's recovery read still runs, since it is what
   * brings cards back to an empty block.
   */
  isBlockVisible?: boolean;
}

export interface LiveWindowCardEvents {
  events: readonly PredictEvent[];
  /** True while the live Feed's first read is in flight; false when there
   * is no live Feed to read. */
  isLoading: boolean;
}

/**
 * The live Up/Down cards a surface shows above its standard Events: the open
 * windows of `liveFeedId`, with their `market` prices live while the screen is
 * focused, the block is in view and the device allows live data
 * (`useLiveWindowAllowed`, the same gate as the cards' `index` watch).
 * `liveFeedId` is the Venue's companion of the standard Feed
 * (`getVenueLiveCompanionFeedId`); without it, or on a Venue other than
 * Kalshi, nothing is read. The Crypto Feed Screen uses it. Each card watches
 * its own `index` topic.
 */
export const useLiveWindowCardEvents = (
  venueId: PredictVenueId,
  liveFeedId: PredictFeedId | undefined,
  { isBlockVisible = true }: UseLiveWindowCardEventsOptions = {},
): LiveWindowCardEvents => {
  const isFocused = useIsFocused();
  const isLiveAllowed = useLiveWindowAllowed();
  const { events, isLoading } = useLiveWindowEvents(
    venueId,
    liveFeedId,
    LIVE_WINDOW_FEED_PARAMS,
    { isVisible: isFocused },
  );
  const liveEvents = useEventsWithLiveData(venueId, events, {
    isVisible: isFocused && isBlockVisible && isLiveAllowed,
    marketScope: 'card',
  });
  return { events: liveEvents, isLoading };
};
