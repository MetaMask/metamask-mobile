import { useIsFocused } from '@react-navigation/native';
import {
  LIVE_WINDOW_FEED_PARAMS,
  useLiveWindowEvents,
} from '../events/window/useLiveWindowEvents';
import type { PredictEvent, PredictFeedId, PredictVenueId } from '../types';
import { useEventsWithLiveData } from './useEventsWithLiveData';

/**
 * The live Up/Down cards a surface shows above its standard Events: the open
 * windows of `liveFeedId`, with their `market` prices live while the screen is
 * focused. `liveFeedId` is the Venue's companion of the standard Feed
 * (`getVenueLiveCompanionFeedId`); without it, or while the Up/Down flag is
 * off, nothing is read. The Crypto Feed Screen and Home's Crypto preview share
 * this rule, and one read of the live Feed. Each card watches its own `index`
 * topic.
 */
export const useLiveWindowCardEvents = (
  venueId: PredictVenueId,
  liveFeedId: PredictFeedId | undefined,
): readonly PredictEvent[] => {
  const isFocused = useIsFocused();
  const { events } = useLiveWindowEvents(
    venueId,
    liveFeedId,
    LIVE_WINDOW_FEED_PARAMS,
  );
  return useEventsWithLiveData(venueId, events, {
    isVisible: isFocused,
    marketScope: 'card',
  });
};
