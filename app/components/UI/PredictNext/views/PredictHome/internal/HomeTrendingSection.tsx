import React, { useCallback, useMemo } from 'react';
import type { LayoutChangeEvent } from 'react-native';
import {
  Box,
  SectionHeader,
  Skeleton,
} from '@metamask/design-system-react-native';
import type { ListRenderItem } from '@shopify/flash-list';
import { strings } from '../../../../../../../locales/i18n';
import type {
  PredictEvent,
  PredictMarket,
  PredictOutcome,
} from '../../../types';
import { PredictHomeTestIds } from '../PredictHome.testIds';
import { Carousel, type CarouselPagination } from './Carousel';
import { CarouselPaginationDots } from './CarouselPaginationDots';
import { HomeEventCard } from './HomeEventCard';

// The design's card row: 340pt wide, 12pt apart; skeletons are 268pt tall.
const CARD_WIDTH = 340;
const SKELETON_HEIGHT = 268;
const CARD_GAP = 12;

/** The English title the server serves for Live now. */
export const LIVE_NOW_TITLE = 'Live now';

/**
 * The carousel's header: "Trending" without a server title, the app's Live
 * now copy for the English "Live now", and any other title as served.
 */
const getCarouselTitle = (title: string | undefined): string => {
  if (title === undefined) {
    return strings('predict_next.home_feed.trending');
  }
  return title === LIVE_NOW_TITLE
    ? strings('predict_next.home_feed.live_now')
    : title;
};

interface HomeTrendingSectionProps {
  /** The section's title from the Venue catalog. */
  title?: string;
  events: readonly PredictEvent[];
  isLoading: boolean;
  /** Opens the Trending screen. Without it the header is a plain title. */
  onOpen?: () => void;
  onOpenEvent: (event: PredictEvent) => void;
  onOrder?: (
    event: PredictEvent,
    market: PredictMarket,
    outcome: PredictOutcome,
  ) => void;
  /** Reports the section's frame within the scroll content. */
  onLayout?: (event: LayoutChangeEvent) => void;
  /** Called when the user pages the carousel to another card. */
  onPageChange?: (page: number) => void;
}

const TrendingCardSkeleton = () => (
  <Skeleton
    width={CARD_WIDTH}
    height={SKELETON_HEIGHT}
    className="rounded-[20px]"
    testID={PredictHomeTestIds.HOME_TRENDING_SKELETON}
  />
);

/**
 * Home's carousel under the Portfolio actions (Live now in Kalshi's layout):
 * a header with the section's title that opens its screen when there is one,
 * then a snap carousel of featured Event cards with pagination dots under
 * it. The row spans the screen edge to edge, so the first card starts 16pt in
 * and the next one peeks; the header keeps its own 16pt padding. Skeleton
 * cards stand in while loading, and nothing renders once loaded without an
 * Event.
 */
const HomeTrendingSectionComponent = ({
  title,
  events,
  isLoading,
  onOpen,
  onOpenEvent,
  onOrder,
  onLayout,
  onPageChange,
}: HomeTrendingSectionProps) => {
  // The carousel takes a mutable array.
  const data = useMemo(() => [...events], [events]);
  const renderItem = useCallback<ListRenderItem<PredictEvent>>(
    ({ item }) => (
      <HomeEventCard
        event={item}
        variant="featured"
        onOpenEvent={onOpenEvent}
        onOrder={onOrder}
      />
    ),
    [onOpenEvent, onOrder],
  );
  // The dots sit 12pt below the cards. Skeletons get none, and a single
  // card needs none.
  const renderFooter = useCallback(
    ({ activePage, totalPages }: CarouselPagination) =>
      isLoading || totalPages <= 1 ? null : (
        <Box className="pt-3">
          <CarouselPaginationDots
            totalPages={totalPages}
            activePage={activePage}
            testID={PredictHomeTestIds.HOME_TRENDING_PAGINATION}
          />
        </Box>
      ),
    [isLoading],
  );

  if (!isLoading && events.length === 0) {
    return null;
  }

  return (
    <Box
      testID={PredictHomeTestIds.HOME_TRENDING}
      className="-mx-4 gap-4"
      onLayout={onLayout}
    >
      <SectionHeader
        testID={PredictHomeTestIds.HOME_TRENDING_HEADER}
        title={getCarouselTitle(title)}
        className="py-0"
        {...(onOpen
          ? {
              isInteractive: true,
              onPress: onOpen,
              endIconProps: {
                testID: PredictHomeTestIds.HOME_TRENDING_CHEVRON,
              },
            }
          : {})}
      />
      <Carousel<PredictEvent>
        data={data}
        isLoading={isLoading}
        renderItem={renderItem}
        Skeleton={TrendingCardSkeleton}
        idPrefix={PredictHomeTestIds.HOME_TRENDING}
        cardWidth={CARD_WIDTH}
        gap={CARD_GAP}
        renderFooter={renderFooter}
        onPageChange={onPageChange}
        testID={PredictHomeTestIds.HOME_TRENDING_CAROUSEL}
      />
    </Box>
  );
};

export const HomeTrendingSection = React.memo(HomeTrendingSectionComponent);
HomeTrendingSection.displayName = 'HomeTrendingSection';
