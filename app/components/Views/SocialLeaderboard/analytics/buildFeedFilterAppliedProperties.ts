import type { SocialShellFilters } from '../shell/filters/types';
import type { SocialShellTab } from '../shell/types';
import type {
  SocialFeedFilterField,
  SocialUIInteractionProperties,
} from './socialEvents';

type FeedFilterAppliedProperties = Pick<
  SocialUIInteractionProperties,
  | 'filter_asset_type'
  | 'filter_position_status'
  | 'filter_min_win_rate'
  | 'filter_min_position_size'
  | 'changed_filters'
>;

const FIELD_KEYS: Record<SocialFeedFilterField, keyof SocialShellFilters> = {
  asset_type: 'type',
  position_status: 'positionStatus',
  min_win_rate: 'minWinRate',
  min_position_size: 'minPositionSize',
};

/**
 * Selection sent with `filter_applied` from the feed filter sheet. Leaderboard
 * has none of these sections, so it adds nothing.
 */
export const buildFeedFilterAppliedProperties = (
  tab: SocialShellTab,
  next: SocialShellFilters,
  previous: SocialShellFilters,
): FeedFilterAppliedProperties => {
  if (tab === 'leaderboard') {
    return {};
  }
  return {
    filter_asset_type: next.type,
    filter_position_status: next.positionStatus,
    filter_min_win_rate: next.minWinRate,
    filter_min_position_size: next.minPositionSize,
    changed_filters: (
      Object.keys(FIELD_KEYS) as SocialFeedFilterField[]
    ).filter(
      (field) => next[FIELD_KEYS[field]] !== previous[FIELD_KEYS[field]],
    ),
  };
};
