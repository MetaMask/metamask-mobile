import React, { useCallback } from 'react';
import {
  PredictEventCard,
  type PredictEventCardVariant,
} from '../../../events/cards';
import type {
  PredictEvent,
  PredictMarket,
  PredictOutcome,
} from '../../../types';

interface HomeEventCardProps {
  event: PredictEvent;
  variant: PredictEventCardVariant;
  onOpenEvent: (event: PredictEvent) => void;
  onOrder?: (
    event: PredictEvent,
    market: PredictMarket,
    outcome: PredictOutcome,
  ) => void;
}

/**
 * Memoized Event card for Home sections. Takes `onOpenEvent(event)` instead of
 * an inline `() => onOpenEvent(event)` closure so sibling cards skip
 * re-rendering when one Event receives a live update.
 */
export const HomeEventCard = React.memo(
  ({ event, variant, onOpenEvent, onOrder }: HomeEventCardProps) => {
    const handlePress = useCallback(
      () => onOpenEvent(event),
      [event, onOpenEvent],
    );

    return (
      <PredictEventCard
        event={event}
        variant={variant}
        onPress={handlePress}
        onOrder={onOrder}
      />
    );
  },
);

HomeEventCard.displayName = 'HomeEventCard';
