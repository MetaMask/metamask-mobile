import React from 'react';
import { useSelector } from 'react-redux';
import { selectPredictCryptoUpDownEnabled } from '../../selectors/predictConfig';
import type { PredictEvent, PredictMarket, PredictOutcome } from '../../types';
import { getEventGame } from '../game';
import { isUpDownCardEvent } from '../window';
import { EventCardGame, type EventCardGameVariant } from './EventCardGame';
import {
  EventCardStandard,
  type EventCardStandardVariant,
} from './EventCardStandard';
import { EventCardUpDown } from './EventCardUpDown';

/**
 * The card's presentation. 'compact', 'featured' and 'small' style game
 * Events only. 'trending' is the Trending carousel card for both kinds of
 * Event. The two tables below say what each value renders.
 */
export type PredictEventCardVariant = EventCardGameVariant | 'trending';

/** The game card each variant renders. */
const GAME_VARIANT: Record<PredictEventCardVariant, EventCardGameVariant> = {
  compact: 'compact',
  small: 'small',
  featured: 'featured',
  trending: 'featured',
};

/** The standard card each variant renders for a non-game Event. */
const STANDARD_VARIANT: Record<
  PredictEventCardVariant,
  EventCardStandardVariant
> = {
  compact: 'default',
  small: 'default',
  featured: 'default',
  trending: 'trending',
};

export interface PredictEventCardProps {
  event: PredictEvent;
  /** Defaults to 'compact'. */
  variant?: PredictEventCardVariant;
  onPress: () => void;
  onOrder?: (
    event: PredictEvent,
    market: PredictMarket,
    outcome: PredictOutcome,
  ) => void;
}

/**
 * The card of an Event with a live window. It reads the Up/Down flag, so only
 * these Events need a store: with the flag off the Event shows as a standard
 * Event.
 */
const WindowEventCard = ({
  event,
  variant,
  onPress,
  onOrder,
}: PredictEventCardProps & { variant: PredictEventCardVariant }) => {
  const isUpDownEnabled = useSelector(selectPredictCryptoUpDownEnabled);

  if (isUpDownEnabled) {
    return (
      <EventCardUpDown event={event} onPress={onPress} onOrder={onOrder} />
    );
  }
  return (
    <EventCardStandard
      event={event}
      variant={STANDARD_VARIANT[variant]}
      onPress={onPress}
      onOrder={onOrder}
    />
  );
};

/**
 * An Event card for a feed surface: the game card for an Event with a Game,
 * the Up/Down card for a Kalshi Event with a valid window (flag on), the
 * standard card otherwise. Whether the Event shows as live is derived inside
 * the cards, never passed in. A Feed key never picks the Up/Down card.
 */
export const PredictEventCard = ({
  event,
  variant = 'compact',
  onPress,
  onOrder,
}: PredictEventCardProps) => {
  if (getEventGame(event)) {
    return (
      <EventCardGame
        event={event}
        variant={GAME_VARIANT[variant]}
        onPress={onPress}
        onOrder={onOrder}
      />
    );
  }
  if (isUpDownCardEvent(event)) {
    return (
      <WindowEventCard
        event={event}
        variant={variant}
        onPress={onPress}
        onOrder={onOrder}
      />
    );
  }
  return (
    <EventCardStandard
      event={event}
      variant={STANDARD_VARIANT[variant]}
      onPress={onPress}
      onOrder={onOrder}
    />
  );
};
