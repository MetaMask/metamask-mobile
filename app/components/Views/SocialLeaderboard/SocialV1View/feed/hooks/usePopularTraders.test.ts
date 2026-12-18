import { act } from '@testing-library/react-native';
import { DEFAULT_LEADERBOARD_SORT } from '../../../../shared/top-traders-constants';
import { rankTradersByMetric } from '../../../TopTradersView/traderMetric';
import { renderHookWithProvider } from '../../../../../../util/test/renderWithProvider';
/* eslint-disable import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog */
import type { TopTrader } from '../../../../Homepage/Sections/TopTraders/types';
/* eslint-enable import-x/no-restricted-paths */
import {
  POPULAR_TRADERS_DISPLAY_COUNT,
  POPULAR_TRADERS_FETCH_LIMIT,
  usePopularTraders,
  type UsePopularTradersResult,
} from './usePopularTraders';
import {
  clearPopularTraderDismissals,
  dismissPopularTrader,
  restorePopularTrader,
} from './popularTraderSessionDismiss';
import {
  isViewerTrader,
  selectPopularTraderCohort,
} from './selectPopularTraderCohort';

const mockUseTopTraders = jest.fn();
const mockViewer = { profileId: undefined as string | undefined };

jest.mock('../../../../Homepage/Sections/TopTraders/hooks', () => ({
  useTopTraders: (options: unknown): ReturnType<typeof mockUseTopTraders> =>
    mockUseTopTraders(options),
}));

jest.mock(
  '#app/components/UI/SocialLeaderboard/hooks/useSocialProfileId',
  () => ({
    useSocialProfileId: (): {
      profileId: string | undefined;
      isLoading: boolean;
    } => ({
      profileId: mockViewer.profileId,
      isLoading: false,
    }),
  }),
);

jest.mock('../../../TopTradersView/traderMetric', () => ({
  rankTradersByMetric: jest.fn((traders: TopTrader[]) => traders),
}));

const mockRankTradersByMetric = jest.mocked(rankTradersByMetric);

const makeTrader = (
  index: number,
  overrides: Partial<TopTrader> = {},
): TopTrader => ({
  id: `trader-${index}`,
  address: `0x${index.toString().padStart(40, '0')}`,
  rank: index,
  overallRank: index,
  username: `trader-${index}`,
  percentageChange: 10,
  pnlValue: 1000 - index,
  winRatePercent: 50,
  pnlPerChain: { base: 1000 - index },
  followerCount: index * 10,
  isFollowing: false,
  isFollowReady: true,
  ...overrides,
});

const baseRest = {
  isLoading: false,
  isFetching: false,
  hasFetched: true,
  cacheState: 'warm' as const,
  error: null,
  leaderboardFetchedAt: 1,
  refresh: jest.fn(),
  toggleFollow: jest.fn(),
};

const renderPopularTraders = (
  traders: TopTrader[],
  fetchedAt = 1,
): ReturnType<
  typeof renderHookWithProvider<UsePopularTradersResult, undefined>
> => {
  mockUseTopTraders.mockReturnValue({
    traders,
    ...baseRest,
    leaderboardFetchedAt: fetchedAt,
  });
  return renderHookWithProvider(() => usePopularTraders());
};

describe('usePopularTraders', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    clearPopularTraderDismissals();
    mockViewer.profileId = undefined;
    mockRankTradersByMetric.mockImplementation(
      (traders: TopTrader[]) => traders,
    );
  });

  it('fetches 50 spot-chain PnL rows then returns the top 10', () => {
    const allTraders = Array.from({ length: 20 }, (_, i) => makeTrader(i + 1));
    const { result } = renderPopularTraders(allTraders);

    expect(mockUseTopTraders).toHaveBeenCalledWith({
      limit: POPULAR_TRADERS_FETCH_LIMIT,
      chains: expect.any(Array),
      sort: DEFAULT_LEADERBOARD_SORT,
      timeframe: '7d',
      enabled: true,
    });
    expect(mockRankTradersByMetric).toHaveBeenCalledWith(
      allTraders,
      DEFAULT_LEADERBOARD_SORT,
    );
    expect(result.current.traders).toHaveLength(POPULAR_TRADERS_DISPLAY_COUNT);
    expect(result.current.carouselTraders).toHaveLength(
      POPULAR_TRADERS_DISPLAY_COUNT,
    );
    expect(result.current.traders[0].id).toBe('trader-1');
  });

  it('waits for membership before suggesting a trader', () => {
    const trader = makeTrader(1, { isFollowReady: false });
    const { result, rerender } = renderPopularTraders([trader]);
    expect(result.current.traders).toEqual([]);
    expect(result.current.carouselTraders).toEqual([]);

    mockUseTopTraders.mockReturnValue({
      ...baseRest,
      traders: [makeTrader(1)],
    });
    rerender(undefined);

    expect(result.current.traders).toEqual([makeTrader(1)]);
    expect(result.current.carouselTraders).toEqual([makeTrader(1)]);
  });

  it('drops the viewer and traders already followed, then tops the list back up', () => {
    mockViewer.profileId = 'trader-1';
    const allTraders = Array.from({ length: 15 }, (_, i) =>
      makeTrader(i + 1, { isFollowing: i + 1 === 2 || i + 1 === 3 }),
    );

    const { result } = renderPopularTraders(allTraders);

    const ids = result.current.traders.map((trader) => trader.id);
    expect(ids).toEqual(
      Array.from({ length: 10 }, (_, i) => `trader-${i + 4}`),
    );
    expect(result.current.carouselTraders.map((trader) => trader.id)).toEqual(
      ids,
    );
  });

  it('drops the viewer when the selected address matches', () => {
    const viewer = makeTrader(1, {
      address: '0xABCDEFabcdefABCDEFabcdefABCDEFabcdefABCD',
    });
    const others = [makeTrader(2), makeTrader(3)];

    expect(
      isViewerTrader(viewer, undefined, viewer.address.toLowerCase()),
    ).toBe(true);
    const cohort = selectPopularTraderCohort(
      [viewer, ...others],
      undefined,
      viewer.address.toLowerCase(),
      new Set(),
      ['trader-2', 'trader-3'],
    );
    expect(cohort.traders.map((trader) => trader.id)).toEqual([
      'trader-2',
      'trader-3',
    ]);
    expect(cohort.carouselTraders.map((trader) => trader.id)).toEqual([
      'trader-2',
      'trader-3',
    ]);
  });

  it('shows fewer than 10 when the unfollowed pool is shorter', () => {
    const { result } = renderPopularTraders([
      makeTrader(1),
      makeTrader(2, { isFollowing: true }),
      makeTrader(3),
    ]);

    expect(result.current.traders.map((trader) => trader.id)).toEqual([
      'trader-1',
      'trader-3',
    ]);
    expect(result.current.carouselTraders).toHaveLength(2);
  });

  it('keeps a session follow on the list and refills the carousel', () => {
    const allTraders = Array.from({ length: 12 }, (_, i) => makeTrader(i + 1));
    const { result, rerender } = renderPopularTraders(allTraders);

    act(() => {
      dismissPopularTrader('trader-1');
    });
    mockUseTopTraders.mockReturnValue({
      traders: allTraders.map((trader) =>
        trader.id === 'trader-1' ? { ...trader, isFollowing: true } : trader,
      ),
      ...baseRest,
    });
    rerender(undefined);

    expect(result.current.traders.map((trader) => trader.id)[0]).toBe(
      'trader-1',
    );
    expect(result.current.traders[0].isFollowing).toBe(true);
    expect(result.current.carouselTraders.map((trader) => trader.id)).toEqual([
      ...Array.from({ length: 9 }, (_, i) => `trader-${i + 2}`),
      'trader-11',
    ]);
  });

  it('leaves a session follow off the carousel after an unfollow', () => {
    const allTraders = Array.from({ length: 12 }, (_, i) => makeTrader(i + 1));
    const { result, rerender } = renderPopularTraders(allTraders);

    act(() => {
      dismissPopularTrader('trader-3');
    });
    rerender(undefined);

    expect(
      result.current.carouselTraders.some((trader) => trader.id === 'trader-3'),
    ).toBe(false);
    expect(
      result.current.traders.some((trader) => trader.id === 'trader-3'),
    ).toBe(true);
  });

  it('puts a trader back on the carousel when the follow fails', () => {
    const allTraders = Array.from({ length: 12 }, (_, i) => makeTrader(i + 1));
    const { result } = renderPopularTraders(allTraders);

    act(() => {
      dismissPopularTrader('trader-3');
      restorePopularTrader('trader-3');
    });

    expect(result.current.carouselTraders[2].id).toBe('trader-3');
  });

  it('clears session dismissals when the leaderboard payload reloads', () => {
    const allTraders = Array.from({ length: 12 }, (_, i) => makeTrader(i + 1));
    const { result, rerender } = renderPopularTraders(allTraders);

    act(() => {
      dismissPopularTrader('trader-1');
    });
    mockUseTopTraders.mockReturnValue({
      traders: allTraders,
      ...baseRest,
      leaderboardFetchedAt: 2,
    });
    rerender(undefined);

    expect(result.current.carouselTraders[0].id).toBe('trader-1');
  });

  it('shrinks the carousel once followed traders use up the fetched pool', () => {
    const allTraders = Array.from({ length: 11 }, (_, i) => makeTrader(i + 1));
    const { result, rerender } = renderPopularTraders(allTraders);

    act(() => {
      dismissPopularTrader('trader-1');
      dismissPopularTrader('trader-2');
      dismissPopularTrader('trader-3');
    });
    mockUseTopTraders.mockReturnValue({
      traders: allTraders.map((trader) =>
        ['trader-1', 'trader-2', 'trader-3'].includes(trader.id)
          ? { ...trader, isFollowing: true }
          : trader,
      ),
      ...baseRest,
    });
    rerender(undefined);

    expect(result.current.traders).toHaveLength(10);
    expect(result.current.carouselTraders).toHaveLength(8);
    expect(
      result.current.carouselTraders.map((trader) => trader.id),
    ).not.toEqual(expect.arrayContaining(['trader-1', 'trader-2', 'trader-3']));
  });
});
