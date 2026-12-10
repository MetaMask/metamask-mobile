import {
  mockClosedPerpsFeedItem,
  mockClosedSpotFeedItem,
  mockOpenPerpsFeedItem,
  mockOpenSpotFeedItem,
} from '../../../../UI/SocialFeed/mocks/socialV1Feed.mock';
import { mockSpotFeedItem } from '../../../../UI/SocialFeed/mocks/coreFeed.mock';
import type {
  SocialV1FeedPost,
  SocialV1SpotShareFeedItem,
} from '../../../../UI/SocialFeed/types';
import { DEFAULT_FILTERS } from './filterDefaults';
import { filterSocialV1FeedPosts } from './filterSocialV1FeedPosts';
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

describe('filterSocialV1FeedPosts', () => {
  const spot = post({
    id: 'spot',
    marketCapUsd: 5_200_000_000,
    item: mockOpenSpotFeedItem({
      id: 'spot-item',
      author: {
        id: 'spot-trader',
        username: 'spot',
        winRatePercent: 50,
        pnl30d: 50_000,
      },
    }),
  });
  const perp = post({
    id: 'perp',
    marketCapUsd: null,
    item: mockOpenPerpsFeedItem({
      id: 'perp-item',
      author: {
        id: 'perp-trader',
        username: 'perp',
        winRatePercent: 50,
        pnl30d: 50_000,
      },
    }),
  });
  const shrimp = post({
    id: 'shrimp',
    marketCapUsd: 5_200_000_000,
    item: mockOpenSpotFeedItem({
      id: 'shrimp-item',
      author: {
        id: 'shrimp-trader',
        username: 'shrimp',
        winRatePercent: 40,
        pnl30d: 2_500,
      },
    }),
  });

  const all = [spot, perp, shrimp];

  it('returns every post for default filters', () => {
    const result = filterSocialV1FeedPosts(all, DEFAULT_FILTERS);

    expect(result.map((item) => item.id)).toStrictEqual([
      'spot',
      'perp',
      'shrimp',
    ]);
  });

  it('keeps only spot posts for the tokens chip', () => {
    const result = filterSocialV1FeedPosts(all, filters({ type: 'tokens' }));

    expect(result.map((item) => item.id)).toStrictEqual(['spot', 'shrimp']);
  });

  it('keeps only perp posts for the perps chip', () => {
    const result = filterSocialV1FeedPosts(all, filters({ type: 'perps' }));

    expect(result.map((item) => item.id)).toStrictEqual(['perp']);
  });

  it('keeps shrimp-band authors from 30-day PnL', () => {
    const result = filterSocialV1FeedPosts(
      all,
      filters({ traderCohort: 'shrimp' }),
    );

    expect(result.map((item) => item.id)).toStrictEqual(['shrimp']);
  });

  it('keeps posts when a leftover market cap range is set', () => {
    const result = filterSocialV1FeedPosts(
      all,
      filters({ marketCap: { min: 0, max: 1 } }),
    );

    expect(result.map((item) => item.id)).toStrictEqual([
      'spot',
      'perp',
      'shrimp',
    ]);
  });

  it('keeps only open posts for the open position chip', () => {
    const closed = post({
      id: 'closed',
      item: mockClosedSpotFeedItem({ id: 'closed-item' }),
    });

    const result = filterSocialV1FeedPosts(
      [...all, closed],
      filters({ positionStatus: 'open' }),
    );

    expect(result.map((item) => item.id)).toStrictEqual([
      'spot',
      'perp',
      'shrimp',
    ]);
  });

  it('keeps only closed posts for the closed position chip', () => {
    const closedPerp = post({
      id: 'closed-perp',
      item: mockClosedPerpsFeedItem({ id: 'closed-perp-item' }),
    });
    const closedSpot = post({
      id: 'closed-spot',
      item: mockClosedSpotFeedItem({ id: 'closed-spot-item' }),
    });

    const result = filterSocialV1FeedPosts(
      [...all, closedPerp, closedSpot],
      filters({ positionStatus: 'closed' }),
    );

    expect(result.map((item) => item.id)).toStrictEqual([
      'closed-perp',
      'closed-spot',
    ]);
  });

  it('drops a composer share from both open and closed', () => {
    const open = mockOpenSpotFeedItem({ id: 'share-source' });
    const shareItem: SocialV1SpotShareFeedItem = {
      id: 'share-item',
      variant: 'spotShare',
      author: open.author,
      timestamp: open.timestamp,
      asset: open.asset,
      side: open.side,
      valueLabel: open.valueLabel,
      pnlLabel: open.pnlLabel,
      isPnlPositive: open.isPnlPositive,
    };
    const share = post({ id: 'share', item: shareItem });

    expect(
      filterSocialV1FeedPosts([share], filters({ positionStatus: 'open' })),
    ).toStrictEqual([]);
    expect(
      filterSocialV1FeedPosts([share], filters({ positionStatus: 'closed' })),
    ).toStrictEqual([]);
    expect(
      filterSocialV1FeedPosts([share], filters({ positionStatus: 'all' })),
    ).toHaveLength(1);
  });

  it('ignores leftover verification and 24h volume', () => {
    const result = filterSocialV1FeedPosts(
      all,
      filters({
        verification: 'verified',
        volume24h: { min: 10, max: 20 },
      }),
    );

    expect(result).toHaveLength(3);
  });

  describe('minimum win rate and position size', () => {
    const candidate = (
      id: string,
      winRatePercent: number | null,
      boughtUsd: number | null,
    ) =>
      post({
        id,
        item: mockOpenSpotFeedItem({
          id: `${id}-item`,
          author: { id, username: id, winRatePercent },
        }),
        position: mockSpotFeedItem({ positionId: id, boughtUsd }),
      });
    const candidates = [
      candidate('weak-small', 30, 500),
      candidate('strong-small', 80, 500),
      candidate('strong-large', 80, 20_000),
      candidate('unknown', null, null),
    ];
    const ids = (applied: SocialShellFilters) =>
      filterSocialV1FeedPosts(candidates, applied).map((p) => p.id);

    it('keeps every post when both are All', () => {
      expect(ids(filters())).toStrictEqual([
        'weak-small',
        'strong-small',
        'strong-large',
        'unknown',
      ]);
    });

    it('drops traders below the minimum win rate', () => {
      expect(ids(filters({ minWinRate: '75' }))).toStrictEqual([
        'strong-small',
        'strong-large',
      ]);
    });

    it('drops positions whose cost or margin is below the minimum', () => {
      expect(ids(filters({ minPositionSize: '1000' }))).toStrictEqual([
        'strong-large',
      ]);
    });

    it('compares the win rate as shown, rounded to a whole percent', () => {
      const shownAtFifty = candidate('shown-at-50', 49.6, 500);
      const shownAtFortyNine = candidate('shown-at-49', 49.4, 500);

      expect(
        filterSocialV1FeedPosts(
          [shownAtFifty, shownAtFortyNine],
          filters({ minWinRate: '50' }),
        ).map((p) => p.id),
      ).toStrictEqual(['shown-at-50']);
    });

    it('combines both thresholds', () => {
      expect(
        ids(filters({ minWinRate: '25', minPositionSize: '100' })),
      ).toStrictEqual(['weak-small', 'strong-small', 'strong-large']);
    });
  });
});
