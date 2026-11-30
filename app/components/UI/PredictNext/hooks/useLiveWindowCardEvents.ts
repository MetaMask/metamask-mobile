import { useIsFocused } from '@react-navigation/native';
import { useLiveWindowEvents } from '../events/window/useLiveWindowEvents';
import type { FeedParams } from '../queries/marketDataQueries';
import type { PredictEvent, PredictFeedId, PredictVenueId } from '../types';
import { useEventsWithLiveData } from './useEventsWithLiveData';

/**
 * The live Up/Down cards a surface shows above its standard Events: the open
 * windows of `liveFeedId`, with their `market` prices live while the screen is
 * focused. `liveFeedId` is the Venue's companion of the standard Feed
 * (`getVenueLiveCompanionFeedId`); without it, or while the Up/Down flag is
 * off, nothing is read. The Crypto Feed Screen and Home's Crypto preview share
 * this rule. Each card watches its own `index` topic.
 */
export const useLiveWindowCardEvents = (
  venueId: PredictVenueId,
  liveFeedId: PredictFeedId | undefined,
  params: FeedParams,
): readonly PredictEvent[] => {
  const isFocused = useIsFocused();
  const { events } = useLiveWindowEvents(venueId, liveFeedId, params);
  return useEventsWithLiveData(venueId, events, {
    isVisible: isFocused,
    marketScope: 'card',
  });
};
