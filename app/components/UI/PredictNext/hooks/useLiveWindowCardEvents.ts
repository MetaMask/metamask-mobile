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

/**
 * The live Up/Down cards a surface shows above its standard Events: the open
 * windows of `liveFeedId`, with their `market` prices live while the screen is
 * focused, the block is in view and the device allows live data
 * (`useLiveWindowAllowed`, the same gate as the cards' `index` watch).
 * `liveFeedId` is the Venue's companion of the standard Feed
 * (`getVenueLiveCompanionFeedId`); without it, or while the Up/Down flag is
 * off, nothing is read. The Crypto Feed Screen uses it. Each card watches its
 * own `index` topic.
 */
export const useLiveWindowCardEvents = (
  venueId: PredictVenueId,
  liveFeedId: PredictFeedId | undefined,
  { isBlockVisible = true }: UseLiveWindowCardEventsOptions = {},
): readonly PredictEvent[] => {
  const isFocused = useIsFocused();
  const isLiveAllowed = useLiveWindowAllowed();
  const { events } = useLiveWindowEvents(
    venueId,
    liveFeedId,
    LIVE_WINDOW_FEED_PARAMS,
    { isVisible: isFocused },
  );
  return useEventsWithLiveData(venueId, events, {
    isVisible: isFocused && isBlockVisible && isLiveAllowed,
    marketScope: 'card',
  });
};
