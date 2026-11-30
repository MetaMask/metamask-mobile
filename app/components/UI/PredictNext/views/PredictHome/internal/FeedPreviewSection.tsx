import React from 'react';
import { Pressable, type LayoutChangeEvent } from 'react-native';
import {
  Box,
  Button,
  ButtonVariant,
  Icon,
  IconName,
  IconSize,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../../locales/i18n';
import { PredictEventCard } from '../../../events/cards';
import { useLiveWindowCardEvents } from '../../../hooks/useLiveWindowCardEvents';
import type {
  PredictEvent,
  PredictFeedId,
  PredictMarket,
  PredictOutcome,
  PredictVenueId,
} from '../../../types';
import { PredictHomeTestIds } from '../PredictHome.testIds';

interface FeedPreviewSectionProps {
  venueId: PredictVenueId;
  /** The live Up/Down Feed that goes with the section's Feed, when the Venue
   * serves it: its cards show above the section's Events. */
  liveFeedId?: PredictFeedId;
  /** The device tier is not known yet: start no live read, like Home's other
   * reads. */
  isHeld?: boolean;
  /** The catalog's section ID; the section's test IDs use it. */
  sectionId: string;
  title: string;
  /** How many cards the section shows; it loads with one skeleton each. Live
   * Up/Down cards above have the same limit of their own, so they never take
   * the room of the section's Events. */
  limit: number;
  events: readonly PredictEvent[];
  isLoading: boolean;
  isError: boolean;
  /** Opens the section's Feed Screen. Without it the header is plain text
   * with no chevron. */
  onOpen?: () => void;
  onOpenEvent: (event: PredictEvent) => void;
  onOrder?: (
    event: PredictEvent,
    market: PredictMarket,
    outcome: PredictOutcome,
  ) => void;
  onRetry: () => void;
  /** Reports the section's frame within the scroll content. */
  onLayout?: (event: LayoutChangeEvent) => void;
}

/**
 * A Home section previewing one Feed's first Events as featured cards, under a
 * header that opens the section's Feed Screen when there is one. When the
 * Venue serves a live Up/Down companion of the Feed (the Crypto preview), its
 * cards come first, and the Feed's own Events follow with their usual limit.
 */
export const FeedPreviewSection = ({
  venueId,
  liveFeedId,
  isHeld = false,
  sectionId,
  title,
  limit,
  events,
  isLoading,
  isError,
  onOpen,
  onOpenEvent,
  onOrder,
  onRetry,
  onLayout,
}: FeedPreviewSectionProps) => {
  const liveWindows = useLiveWindowCardEvents(
    venueId,
    isHeld ? undefined : liveFeedId,
  );
  const liveEvents = liveWindows.slice(0, limit);
  const hasLiveEvents = liveEvents.length > 0;
  // An Event the live block shows never shows twice. Home already leaves the
  // windows out of `events` (see selectHomeSections); this keeps the rule
  // when the live block shows before that choice catches up.
  const liveIds = new Set(liveEvents.map((event) => event.id));
  const cards = hasLiveEvents
    ? [...liveEvents, ...events.filter((event) => !liveIds.has(event.id))]
    : events;

  const renderEvent = (event: PredictEvent) => {
    const handlePress = () => onOpenEvent(event);
    return (
      <PredictEventCard
        key={event.id}
        event={event}
        variant="featured"
        onPress={handlePress}
        onOrder={onOrder}
      />
    );
  };

  return (
    <Box
      testID={PredictHomeTestIds.section(sectionId)}
      twClassName="gap-3"
      onLayout={onLayout}
    >
      {onOpen ? (
        <Pressable
          testID={PredictHomeTestIds.sectionHeader(sectionId)}
          accessibilityRole="button"
          accessibilityLabel={strings('predict_next.home_feed.open_section', {
            title,
          })}
          onPress={onOpen}
        >
          <Box twClassName="flex-row items-center gap-1">
            <Text variant={TextVariant.HeadingMd}>{title}</Text>
            <Icon name={IconName.ArrowRight} size={IconSize.Sm} />
          </Box>
        </Pressable>
      ) : (
        <Text
          testID={PredictHomeTestIds.sectionHeader(sectionId)}
          accessibilityRole="header"
          variant={TextVariant.HeadingMd}
        >
          {title}
        </Text>
      )}

      {isLoading && !hasLiveEvents ? (
        <Box
          testID={PredictHomeTestIds.sectionLoading(sectionId)}
          twClassName="gap-3"
        >
          {Array.from({ length: limit }, (_, index) => (
            <Box
              key={index}
              testID={PredictHomeTestIds.sectionSkeleton(sectionId)}
              twClassName="h-32 rounded-xl bg-muted"
            />
          ))}
        </Box>
      ) : isError && cards.length === 0 ? (
        <Box
          testID={PredictHomeTestIds.sectionError(sectionId)}
          twClassName="items-start gap-2 py-4"
        >
          <Text>{strings('predict_next.home_feed.preview_error')}</Text>
          <Button
            testID={PredictHomeTestIds.sectionRetry(sectionId)}
            variant={ButtonVariant.Tertiary}
            onPress={onRetry}
          >
            {strings('predict_next.home_feed.retry')}
          </Button>
        </Box>
      ) : cards.length === 0 ? (
        <Box
          testID={PredictHomeTestIds.sectionEmpty(sectionId)}
          twClassName="py-4"
        >
          <Text>{strings('predict_next.home_feed.preview_empty')}</Text>
        </Box>
      ) : (
        <Box twClassName="gap-3">{cards.map(renderEvent)}</Box>
      )}
    </Box>
  );
};
