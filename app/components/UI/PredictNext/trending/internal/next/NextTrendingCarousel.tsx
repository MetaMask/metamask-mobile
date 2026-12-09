import React, { useCallback, useMemo } from 'react';
import { useIsFocused } from '@react-navigation/native';
import { Box } from '@metamask/design-system-react-native';
import type { ListRenderItem } from '@shopify/flash-list';
import HorizontalCarousel from '../../../../../Views/TrendingView/components/HorizontalCarousel';
import SectionHeader from '../../../../../Views/TrendingView/components/SectionHeader';
import { useExploreActiveTab } from '../../../../../Views/TrendingView/ExploreActiveTabContext';
import {
  trackExploreInteracted,
  type ExploreSectionName,
  type ExploreTabName,
} from '../../../../../Views/TrendingView/search/analytics';
import PredictionsSkeleton from '../../../../Predict/trending/PredictionsSkeleton';
import { LiveWindowVisibilityProvider } from '../../../events/window/liveWindowVisibility';
import { useEventsWithLiveData } from '../../../hooks/useEventsWithLiveData';
import type { PredictEvent } from '../../../types';
import { PredictOrderFlowProvider } from '../../../views/PredictOrderFlow';
import { getNextEventVenueProperties } from '../../getPredictTrendingMarketAnalyticsProperties';
import {
  PredictEventValues,
  toPredictVisitEntry,
  type PredictActiveVenueAnalyticsProperties,
} from '../../../analytics';

/** The visit entry of an order opened from an Explore card. */
const EXPLORE_ENTRY = toPredictVisitEntry({
  entryPoint: PredictEventValues.ENTRY_POINT.EXPLORE,
});
import { NextTrendingEventCard } from './NextTrendingEventCard';
import { NO_VENUE } from './useNextTrendingFeed';
import { useTrendingLiveDataAllowed } from './useTrendingLiveDataAllowed';

/** The Polymarket carousel shows six cards; so does this one. */
const CAROUSEL_MAX_ITEMS = 6;

export interface NextTrendingCarouselProps {
  events: readonly PredictEvent[];
  isLoading: boolean;
  tabName: ExploreTabName;
  sectionName: ExploreSectionName;
  title: string;
  testIdPrefix: string;
  idPrefix: string;
  onViewAll: () => void;
  isEnabled: boolean;
  predictActiveVenueProperties?: PredictActiveVenueAnalyticsProperties;
}

interface TrendingCarouselCardProps {
  event: PredictEvent;
  index: number;
  tabName: ExploreTabName;
  sectionName: ExploreSectionName;
  testIdPrefix: string;
}

const TrendingCarouselCard = React.memo(
  ({
    event,
    index,
    tabName,
    sectionName,
    testIdPrefix,
  }: TrendingCarouselCardProps) => {
    const handleCardPress = useCallback(() => {
      trackExploreInteracted({
        interaction_type: 'section_item_tapped',
        tab_name: tabName,
        section_name: sectionName,
        asset_type: 'prediction',
        position: index,
        item_clicked: event.id,
        ...getNextEventVenueProperties(event),
      });
    }, [event, index, sectionName, tabName]);

    const handleBuyButtonPress = useCallback(() => {
      trackExploreInteracted({
        interaction_type: 'prediction_voted',
        tab_name: tabName,
        section_name: sectionName,
        item_clicked: event.id,
        ...getNextEventVenueProperties(event),
      });
    }, [event, sectionName, tabName]);

    return (
      <NextTrendingEventCard
        event={event}
        isCarousel
        testID={`${testIdPrefix}-${event.id}`}
        onCardPress={handleCardPress}
        onBuyButtonPress={handleBuyButtonPress}
      />
    );
  },
);
TrendingCarouselCard.displayName = 'TrendingCarouselCard';

interface TrendingLiveCarouselProps {
  events: readonly PredictEvent[];
  isLoading: boolean;
  isLive: boolean;
  tabName: ExploreTabName;
  sectionName: ExploreSectionName;
  testIdPrefix: string;
  idPrefix: string;
}

const TrendingLiveCarousel = React.memo(
  ({
    events,
    isLoading,
    isLive,
    tabName,
    sectionName,
    testIdPrefix,
    idPrefix,
  }: TrendingLiveCarouselProps) => {
    // One Feed read, so one Venue for every Event it shows.
    const liveEvents = useEventsWithLiveData(
      events[0]?.venueId ?? NO_VENUE,
      events,
      { isVisible: isLive, marketScope: 'card' },
    );
    // The carousel takes a mutable array; the hook keeps its result's identity.
    const carouselEvents = useMemo(() => [...liveEvents], [liveEvents]);

    const renderItem: ListRenderItem<PredictEvent> = useCallback(
      ({ item, index }) => (
        <TrendingCarouselCard
          event={item}
          index={index}
          tabName={tabName}
          sectionName={sectionName}
          testIdPrefix={testIdPrefix}
        />
      ),
      [sectionName, tabName, testIdPrefix],
    );

    return (
      <HorizontalCarousel<PredictEvent>
        data={carouselEvents}
        isLoading={isLoading}
        renderItem={renderItem}
        Skeleton={PredictionsSkeleton}
        idPrefix={idPrefix}
      />
    );
  },
);
TrendingLiveCarousel.displayName = 'TrendingLiveCarousel';

/**
 * A next Venue's Explore Predictions carousel, laid out as the Polymarket
 * one (`PredictionsCarouselSection`): the section header with View all, up
 * to six cards in the same horizontal carousel and skeleton, and the same
 * Explore analytics on card and buy taps. It watches live data once for the
 * cards it shows (one listener per topic, one watch for every Event), and
 * only while the Explore tab showing them is the active, focused one and
 * the device allows live data. It owns the Order Flow its buy buttons open.
 */
export const NextTrendingCarousel = ({
  events,
  isLoading,
  tabName,
  sectionName,
  title,
  testIdPrefix,
  idPrefix,
  onViewAll,
  isEnabled,
  predictActiveVenueProperties,
}: NextTrendingCarouselProps) => {
  const isFocused = useIsFocused();
  const isTabActive = useExploreActiveTab() === tabName;
  const isLiveAllowed = useTrendingLiveDataAllowed();
  const isLive = isFocused && isTabActive && isLiveAllowed;

  const shownEvents = useMemo(
    () => events.slice(0, CAROUSEL_MAX_ITEMS),
    [events],
  );

  if (!isEnabled || (!isLoading && events.length === 0)) return null;

  return (
    <PredictOrderFlowProvider fallbackEntry={EXPLORE_ENTRY}>
      {/* Explore keeps a hidden tab mounted: its Up/Down cards drop their
          index watch and Feed reads until the tab shows again. */}
      <LiveWindowVisibilityProvider isVisible={isFocused && isTabActive}>
        <Box>
          <SectionHeader
            title={title}
            onViewAll={onViewAll}
            testID={`section-header-view-all-${idPrefix}`}
            tabName={tabName}
            sectionName={sectionName}
            predictActiveVenueProperties={predictActiveVenueProperties}
          />
          <TrendingLiveCarousel
            events={shownEvents}
            isLoading={isLoading}
            isLive={isLive}
            tabName={tabName}
            sectionName={sectionName}
            testIdPrefix={testIdPrefix}
            idPrefix={idPrefix}
          />
        </Box>
      </LiveWindowVisibilityProvider>
    </PredictOrderFlowProvider>
  );
};
