import { DEFAULT_FILTERS } from '../shell/filters/filterDefaults';
import type { SocialShellFilters } from '../shell/filters/types';
import { buildFeedFilterAppliedProperties } from './buildFeedFilterAppliedProperties';

const filters = (
  patch: Partial<SocialShellFilters> = {},
): SocialShellFilters => ({ ...DEFAULT_FILTERS, ...patch });

describe('buildFeedFilterAppliedProperties', () => {
  it.each(['trending', 'following', 'live'] as const)(
    'sends the full selection and the changed fields on %s',
    (tab) => {
      expect(
        buildFeedFilterAppliedProperties(
          tab,
          filters({ type: 'perps', minWinRate: '75' }),
          filters({ type: 'perps' }),
        ),
      ).toStrictEqual({
        filter_asset_type: 'perps',
        filter_position_status: 'all',
        filter_min_win_rate: '75',
        filter_min_position_size: 'all',
        changed_filters: ['min_win_rate'],
      });
    },
  );

  it('lists every field that changed, including ones reset to All', () => {
    expect(
      buildFeedFilterAppliedProperties(
        'live',
        filters({ positionStatus: 'open', minPositionSize: '10000' }),
        filters({ type: 'tokens', minPositionSize: '100' }),
      ).changed_filters,
    ).toStrictEqual(['asset_type', 'position_status', 'min_position_size']);
  });

  it('ignores fields the feed sheet does not show', () => {
    expect(
      buildFeedFilterAppliedProperties(
        'trending',
        filters({ timeframe: '30d', traderCohort: 'following' }),
        filters(),
      ).changed_filters,
    ).toStrictEqual([]);
  });

  it('adds nothing on the Leaderboard', () => {
    expect(
      buildFeedFilterAppliedProperties(
        'leaderboard',
        filters({ minWinRate: '50' }),
        filters(),
      ),
    ).toStrictEqual({});
  });
});
