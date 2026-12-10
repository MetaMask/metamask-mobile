import {
  mockClosedSpotFeedItem,
  mockOpenPerpsFeedItem,
  mockOpenSpotFeedItem,
} from '../../../../UI/SocialFeed/mocks/socialV1Feed.mock';
import {
  mockPerpFeedItem,
  mockSpotFeedItem,
} from '../../../../UI/SocialFeed/mocks/coreFeed.mock';
import type { SocialV1FeedPost } from '../../../../UI/SocialFeed/types';
import { DEFAULT_FILTERS } from './filterDefaults';
import { matchesLivePost } from './matchesLivePost';
import type { SocialShellFilters } from './types';

const post = (
  overrides: Partial<SocialV1FeedPost> & Pick<SocialV1FeedPost, 'id' | 'item'>,
): SocialV1FeedPost => ({
  authorHandle: overrides.item.author.username,
  timestampMs: overrides.item.timestamp,
  reactions: [],
  marketCapUsd: null,
  ...overrides,
});

const filters = (
  patch: Partial<SocialShellFilters> = {},
): SocialShellFilters => ({
  ...DEFAULT_FILTERS,
  ...patch,
});

const author = (id: string, pnl30d: number) => ({
  id,
  username: id,
  winRatePercent: 50,
  pnl30d,
});

const spot = post({
  id: 'spot',
  marketCapUsd: 5_200_000_000,
  item: mockOpenSpotFeedItem({
    id: 'spot-item',
    author: author('followed-trader', 50_000),
  }),
});
const perp = post({
  id: 'perp',
  item: mockOpenPerpsFeedItem({
    id: 'perp-item',
    author: author('other-trader', 2_500),
  }),
});

const matching = (applied: SocialShellFilters) =>
  [spot, perp]
    .filter((candidate) => matchesLivePost(candidate, applied))
    .map((candidate) => candidate.id);

describe('matchesLivePost', () => {
  it('keeps every post for default filters', () => {
    expect(matching(DEFAULT_FILTERS)).toStrictEqual(['spot', 'perp']);
  });

  it('keeps only spot posts for the tokens chip', () => {
    expect(matching(filters({ type: 'tokens' }))).toStrictEqual(['spot']);
  });

  it('keeps only perp posts for the perps chip', () => {
    expect(matching(filters({ type: 'perps' }))).toStrictEqual(['perp']);
  });

  it('keeps posts when a leftover trader cohort is set', () => {
    expect(matching(filters({ traderCohort: 'following' }))).toStrictEqual([
      'spot',
      'perp',
    ]);
    expect(matching(filters({ traderCohort: 'shrimp' }))).toStrictEqual([
      'spot',
      'perp',
    ]);
  });

  it('keeps posts when a leftover market cap range is set', () => {
    expect(matching(filters({ marketCap: { min: 0, max: 1 } }))).toStrictEqual([
      'spot',
      'perp',
    ]);
  });

  it('keeps only open posts for the open position chip', () => {
    const closed = post({
      id: 'closed',
      item: mockClosedSpotFeedItem({ id: 'closed-item' }),
    });

    expect(
      [spot, perp, closed]
        .filter((candidate) =>
          matchesLivePost(candidate, filters({ positionStatus: 'open' })),
        )
        .map((candidate) => candidate.id),
    ).toStrictEqual(['spot', 'perp']);
  });

  it('keeps only closed posts for the closed position chip', () => {
    const closed = post({
      id: 'closed',
      item: mockClosedSpotFeedItem({ id: 'closed-item' }),
    });

    expect(
      [spot, perp, closed]
        .filter((candidate) =>
          matchesLivePost(candidate, filters({ positionStatus: 'closed' })),
        )
        .map((candidate) => candidate.id),
    ).toStrictEqual(['closed']);
  });

  describe('minimum win rate', () => {
    const withWinRate = (id: string, winRatePercent: number | null) =>
      post({
        id,
        item: mockOpenSpotFeedItem({
          id: `${id}-item`,
          author: { id, username: id, winRatePercent },
        }),
      });
    const candidates = [
      withWinRate('none', null),
      withWinRate('low', 24),
      withWinRate('mid', 50),
      withWinRate('high', 80),
    ];
    const matchingWinRate = (applied: SocialShellFilters) =>
      candidates
        .filter((candidate) => matchesLivePost(candidate, applied))
        .map((candidate) => candidate.id);

    it('keeps every trader, including unreported win rates, for All', () => {
      expect(matchingWinRate(filters())).toStrictEqual([
        'none',
        'low',
        'mid',
        'high',
      ]);
    });

    it.each([
      ['25', ['mid', 'high']],
      ['50', ['mid', 'high']],
      ['75', ['high']],
    ] as const)(
      'keeps traders at or above %s%% and drops unreported win rates',
      (minWinRate, expected) => {
        expect(matchingWinRate(filters({ minWinRate }))).toStrictEqual(
          expected,
        );
      },
    );
  });

  describe('minimum position size', () => {
    const withBoughtUsd = (id: string, boughtUsd: number | null) =>
      post({
        id,
        item: mockOpenSpotFeedItem({ id: `${id}-item` }),
        position: mockSpotFeedItem({ positionId: id, boughtUsd }),
      });
    const candidates = [
      post({ id: 'pending', item: mockOpenSpotFeedItem({ id: 'pending' }) }),
      withBoughtUsd('unreported', null),
      withBoughtUsd('small', 99),
      withBoughtUsd('hundred', 100),
      withBoughtUsd('sold', -2_500),
      withBoughtUsd('large', 25_000),
      post({
        id: 'perp-margin',
        item: mockOpenPerpsFeedItem({ id: 'perp-margin-item' }),
        position: mockPerpFeedItem({ positionId: 'perp', boughtUsd: 5_000 }),
      }),
    ];
    const matchingSize = (applied: SocialShellFilters) =>
      candidates
        .filter((candidate) => matchesLivePost(candidate, applied))
        .map((candidate) => candidate.id);

    it('keeps every post for All', () => {
      expect(matchingSize(filters())).toStrictEqual(
        candidates.map((candidate) => candidate.id),
      );
    });

    it.each([
      ['100', ['hundred', 'sold', 'large', 'perp-margin']],
      ['1000', ['sold', 'large', 'perp-margin']],
      ['10000', ['large']],
    ] as const)(
      'keeps positions whose cost or margin is at least $%s and drops posts without one',
      (minPositionSize, expected) => {
        expect(matchingSize(filters({ minPositionSize }))).toStrictEqual(
          expected,
        );
      },
    );
  });
});
