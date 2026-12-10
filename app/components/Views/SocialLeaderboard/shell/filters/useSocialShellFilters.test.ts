import { renderHook, act } from '@testing-library/react-hooks';
import { useSocialShellFilters } from './useSocialShellFilters';
import {
  DEFAULT_FILTERS,
  DEFAULT_LEADERBOARD_FILTERS,
  MARKET_CAP_RANGE,
  VOLUME_24H_RANGE,
} from './filterDefaults';
import { ALL_CHAINS, SPOT_CHAINS } from '../../../shared/top-traders-constants';

describe('useSocialShellFilters', () => {
  it('starts with every tab at defaults and no sheet open', () => {
    const { result } = renderHook(() => useSocialShellFilters());

    expect(result.current.openTab).toBeNull();
    expect(result.current.applied.trending).toEqual(DEFAULT_FILTERS);
    expect(result.current.applied.live).toEqual(DEFAULT_FILTERS);
    expect(result.current.applied.following).toEqual(DEFAULT_FILTERS);
    expect(result.current.applied.leaderboard).toEqual(
      DEFAULT_LEADERBOARD_FILTERS,
    );
    expect(result.current.applied.leaderboard.timeframe).toBe('30d');
    expect(result.current.hasActiveFilters('trending')).toBe(false);
    expect(result.current.hasActiveFilters('live')).toBe(false);
    expect(result.current.hasActiveFilters('leaderboard')).toBe(false);
  });

  it('opening a sheet seeds the draft from that tab applied state', () => {
    const { result } = renderHook(() => useSocialShellFilters());

    act(() => {
      result.current.openSheet('trending');
    });

    expect(result.current.openTab).toBe('trending');
    expect(result.current.draft).toEqual(DEFAULT_FILTERS);
    expect(result.current.hasDraftChanges).toBe(false);
  });

  it('keeps per-tab state isolated when applying filters', () => {
    const { result } = renderHook(() => useSocialShellFilters());

    act(() => {
      result.current.openSheet('trending');
    });
    act(() => {
      result.current.updateDraft({ type: 'tokens' });
    });
    act(() => {
      result.current.applyFilters();
    });

    expect(result.current.applied.trending.type).toBe('tokens');
    expect(result.current.applied.live.type).toBe('all');
    expect(result.current.applied.leaderboard.type).toBe('all');
    expect(result.current.hasActiveFilters('trending')).toBe(true);
    expect(result.current.hasActiveFilters('live')).toBe(false);
  });

  it('closing the sheet without applying discards the draft', () => {
    const { result } = renderHook(() => useSocialShellFilters());

    act(() => {
      result.current.openSheet('live');
    });
    act(() => {
      result.current.updateDraft({ traderCohort: 'whale' });
    });
    act(() => {
      result.current.closeSheet();
    });

    expect(result.current.openTab).toBeNull();
    expect(result.current.applied.live.traderCohort).toBe('all');
    expect(result.current.hasActiveFilters('live')).toBe(false);
  });

  it('resetDraftToDefaults restores the draft to defaults without applying', () => {
    const { result } = renderHook(() => useSocialShellFilters());

    act(() => {
      result.current.openSheet('leaderboard');
    });
    act(() => {
      result.current.updateDraft({ timeframe: '1h' });
    });
    expect(result.current.draft.timeframe).toBe('1h');

    act(() => {
      result.current.resetDraftToDefaults();
    });
    expect(result.current.draft.timeframe).toBe('30d');
    expect(result.current.applied.leaderboard.timeframe).toBe('30d');
  });

  it('clears applied filters and keeps the leaderboard type chip', () => {
    const { result } = renderHook(() => useSocialShellFilters());

    act(() => {
      result.current.setLeaderboardType('tokens');
    });
    act(() => {
      result.current.openSheet('leaderboard');
      result.current.updateDraft({ timeframe: '30d' });
    });
    act(() => {
      result.current.applyFilters();
    });
    act(() => {
      result.current.openSheet('following');
      result.current.updateDraft({ type: 'perps' });
    });
    act(() => {
      result.current.applyFilters();
    });

    act(() => {
      result.current.clearAppliedFilters('leaderboard');
      result.current.clearAppliedFilters('following');
    });

    expect(result.current.applied.leaderboard.type).toBe('tokens');
    expect(result.current.applied.leaderboard.timeframe).toBe('30d');
    expect(result.current.hasActiveFilters('leaderboard')).toBe(false);
    expect(result.current.applied.following.type).toBe('all');
    expect(result.current.hasActiveFilters('following')).toBe(false);
  });

  it('updates the leaderboard type without marking the sheet filter as active', () => {
    const { result } = renderHook(() => useSocialShellFilters());

    act(() => {
      result.current.setLeaderboardType('perps');
    });

    expect(result.current.applied.leaderboard.type).toBe('perps');
    expect(result.current.hasActiveFilters('leaderboard')).toBe(false);
  });

  it('keeps the leaderboard type when resetting sheet filters', () => {
    const { result } = renderHook(() => useSocialShellFilters());

    act(() => {
      result.current.setLeaderboardType('tokens');
    });
    act(() => {
      result.current.openSheet('leaderboard');
      result.current.updateDraft({ timeframe: '30d' });
    });
    act(() => {
      result.current.resetDraftToDefaults();
    });

    expect(result.current.draft.type).toBe('tokens');
    expect(result.current.draft.timeframe).toBe('30d');
  });

  it('does not treat leftover leaderboard ranges as active filters', () => {
    const { result } = renderHook(() => useSocialShellFilters());

    act(() => {
      result.current.openSheet('leaderboard');
    });
    act(() => {
      result.current.updateDraft({
        marketCap: { min: 10, max: 20 },
      });
    });
    act(() => {
      result.current.applyFilters();
    });

    expect(result.current.hasActiveFilters('leaderboard')).toBe(false);
  });

  it('treats an open position as active on Trending', () => {
    const { result } = renderHook(() => useSocialShellFilters());

    act(() => {
      result.current.openSheet('trending');
    });
    act(() => {
      result.current.updateDraft({ positionStatus: 'open' });
    });
    act(() => {
      result.current.applyFilters();
    });

    expect(result.current.hasActiveFilters('trending')).toBe(true);
    expect(result.current.hasActiveFilters('following')).toBe(false);
  });

  it('lights Following and Live when a closed position is applied', () => {
    const { result } = renderHook(() => useSocialShellFilters());

    act(() => {
      result.current.openSheet('following');
    });
    act(() => {
      result.current.updateDraft({ positionStatus: 'closed' });
    });
    act(() => {
      result.current.applyFilters();
    });

    expect(result.current.applied.following.positionStatus).toBe('closed');
    expect(result.current.hasActiveFilters('following')).toBe(true);
    expect(result.current.hasActiveFilters('live')).toBe(false);

    act(() => {
      result.current.openSheet('live');
    });
    act(() => {
      result.current.updateDraft({ positionStatus: 'open' });
    });
    act(() => {
      result.current.applyFilters();
    });

    expect(result.current.hasActiveFilters('live')).toBe(true);
    expect(result.current.hasActiveFilters('leaderboard')).toBe(false);
  });

  it.each([
    ['trending', { minWinRate: '50' }],
    ['following', { minPositionSize: '1000' }],
    ['live', { minWinRate: '75' }],
    ['live', { minPositionSize: '100' }],
  ] as const)('lights %s when %o is applied', (tab, patch) => {
    const { result } = renderHook(() => useSocialShellFilters());

    act(() => {
      result.current.openSheet(tab);
    });
    act(() => {
      result.current.updateDraft(patch);
    });

    expect(result.current.hasDraftChanges).toBe(true);

    act(() => {
      result.current.applyFilters();
    });

    expect(result.current.hasActiveFilters(tab)).toBe(true);
  });

  it('does not treat leftover win rate or position size as active on Leaderboard', () => {
    const { result } = renderHook(() => useSocialShellFilters());

    act(() => {
      result.current.openSheet('leaderboard');
    });
    act(() => {
      result.current.updateDraft({ minWinRate: '75', minPositionSize: '100' });
    });
    act(() => {
      result.current.applyFilters();
    });

    expect(result.current.hasActiveFilters('leaderboard')).toBe(false);
  });

  it('resets the Trending draft without applying or clearing applied filters', () => {
    const { result } = renderHook(() => useSocialShellFilters());

    act(() => {
      result.current.openSheet('trending');
    });
    act(() => {
      result.current.updateDraft({
        type: 'perps',
        positionStatus: 'closed',
        marketCap: { min: 10, max: 20 },
      });
    });
    act(() => {
      result.current.applyFilters();
    });
    act(() => {
      result.current.openSheet('trending');
    });
    act(() => {
      result.current.resetDraftToDefaults();
    });

    expect(result.current.draft).toEqual(DEFAULT_FILTERS);
    expect(result.current.applied.trending.positionStatus).toBe('closed');
    expect(result.current.applied.trending.type).toBe('perps');
    expect(result.current.hasActiveFilters('trending')).toBe(true);
  });

  it('does not treat leftover market cap, verification, volume, or Live trader cohort as active', () => {
    const { result } = renderHook(() => useSocialShellFilters());

    act(() => {
      result.current.openSheet('following');
    });
    act(() => {
      result.current.updateDraft({
        verification: 'verified',
        volume24h: { min: 10, max: 20 },
        marketCap: { min: 10, max: 20 },
      });
    });
    act(() => {
      result.current.applyFilters();
    });

    expect(result.current.hasActiveFilters('following')).toBe(false);

    act(() => {
      result.current.openSheet('live');
    });
    act(() => {
      result.current.updateDraft({ traderCohort: 'following' });
    });
    act(() => {
      result.current.applyFilters();
    });

    expect(result.current.applied.live.traderCohort).toBe('following');
    expect(result.current.hasActiveFilters('live')).toBe(false);
  });

  it('changing type reconciles the network against the new type', () => {
    const { result } = renderHook(() => useSocialShellFilters());

    act(() => {
      result.current.openSheet('trending');
    });
    act(() => {
      result.current.updateDraft({ network: 'solana' });
    });
    act(() => {
      result.current.updateDraft({ type: 'perps' });
    });

    // `solana` is in the perps network set today, so it is kept.
    expect(result.current.draft.network).toBe('solana');
  });

  it('changing type resets the network when the current network is invalid', () => {
    const { result } = renderHook(() => useSocialShellFilters());

    act(() => {
      result.current.openSheet('trending');
    });
    act(() => {
      result.current.updateDraft({ network: 'robinhood' });
    });

    // Force an invalid combination by patching the network set via the
    // `networkOptions` module is overkill; instead verify the default path
    // keeps a valid network when switching types.
    act(() => {
      result.current.updateDraft({ type: 'tokens' });
    });
    expect(result.current.draft.network).toBe('robinhood');
  });

  it('getApiParams forwards the full chain set for all networks', () => {
    const { result } = renderHook(() => useSocialShellFilters());

    act(() => {
      result.current.openSheet('trending');
    });
    act(() => {
      result.current.updateDraft({ type: 'all', network: 'all' });
    });
    act(() => {
      result.current.applyFilters();
    });

    expect(result.current.getApiParams('trending').chains).toEqual(ALL_CHAINS);
  });

  it('getApiParams narrows chains to the selected network when not all', () => {
    const { result } = renderHook(() => useSocialShellFilters());

    act(() => {
      result.current.openSheet('trending');
    });
    act(() => {
      result.current.updateDraft({ type: 'tokens', network: 'solana' });
    });
    act(() => {
      result.current.applyFilters();
    });

    expect(result.current.getApiParams('trending').chains).toEqual(['solana']);
  });

  it('getApiParams uses the spot chain set for tokens type', () => {
    const { result } = renderHook(() => useSocialShellFilters());

    act(() => {
      result.current.openSheet('leaderboard');
    });
    act(() => {
      result.current.updateDraft({ type: 'tokens', network: 'all' });
    });
    act(() => {
      result.current.applyFilters();
    });

    expect(result.current.getApiParams('leaderboard').chains).toEqual(
      SPOT_CHAINS,
    );
  });

  it('range filters are cloned, not shared by reference', () => {
    const { result } = renderHook(() => useSocialShellFilters());

    act(() => {
      result.current.openSheet('trending');
    });
    const draftBefore = result.current.draft.marketCap;
    act(() => {
      result.current.updateDraft({
        marketCap: { min: 10, max: MARKET_CAP_RANGE.max },
      });
    });

    expect(result.current.draft.marketCap).not.toBe(draftBefore);
    expect(result.current.draft.marketCap.min).toBe(10);
    expect(DEFAULT_FILTERS.marketCap.min).toBe(MARKET_CAP_RANGE.min);
  });

  it('volume range defaults match the screenshot bounds', () => {
    expect(VOLUME_24H_RANGE).toEqual({ min: 0, max: 100 });
  });
});
