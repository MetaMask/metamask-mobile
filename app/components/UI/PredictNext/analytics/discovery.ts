import type { PredictEvent } from '../types';
import type { PredictEventOwnProperties } from './sharedProperties';

/** How the Event screen lays an Event out: `event_layout`. */
export type PredictEventLayout = 'standard' | 'game' | 'up_down';

/** `interaction_type` of Predict Feed Interacted. */
export type PredictFeedInteractionType =
  | 'tab_changed'
  | 'category_selected'
  | 'section_viewed'
  | 'section_item_clicked'
  | 'see_all_clicked'
  | 'carousel_paged'
  | 'action_row_clicked'
  | 'retry_clicked';

/** `interaction_type` of Predict Event Interacted. */
export type PredictEventInteractionType =
  | 'chart_range_changed'
  | 'section_collapsed'
  | 'section_expanded'
  | 'period_changed'
  | 'line_changed'
  | 'view_all_markets_clicked'
  | 'rules_opened'
  | 'event_info_opened'
  | 'next_round_opened'
  | 'settlement_info_opened';

/** `interaction_type` of Predict Search Interacted. */
export type PredictSearchInteractionType =
  | 'opened'
  | 'queried'
  | 'result_clicked'
  | 'result_order_clicked'
  | 'cleared'
  | 'abandoned';

/**
 * Sports details, only when the Event has sports data. IDs, not labels, so a
 * new sport or league needs no analytics change.
 */
const getSportsDetails = (event: PredictEvent): PredictEventOwnProperties => {
  const { sports } = event;
  if (!sports) {
    return {};
  }
  const { game } = sports;
  return {
    sport: sports.sport.id,
    competition: sports.competition?.id,
    game_status: game?.status,
    game_period: game?.period,
    game_clock: game?.clock,
    game_start_time: game ? event.startsAt : undefined,
  };
};

/**
 * Event details every Event event carries: the Event, how many Markets it
 * has, its category when present, its volume (in contracts, as the Venue
 * reports it) and its sports details.
 */
export const getPredictEventDetails = (
  event: PredictEvent,
): PredictEventOwnProperties => ({
  event_id: event.id,
  event_title: event.title,
  market_count: event.markets.length,
  category: event.category,
  ...getSportsDetails(event),
});

/** Event details plus volume, for Predict Event Viewed. */
export const getPredictEventViewDetails = (
  event: PredictEvent,
): PredictEventOwnProperties => ({
  ...getPredictEventDetails(event),
  event_volume_shares: event.volume,
  event_volume_24h_shares: event.volume24h,
});
