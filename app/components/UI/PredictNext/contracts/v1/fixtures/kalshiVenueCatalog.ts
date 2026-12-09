/**
 * A test fixture in the Kalshi catalog wire shape: discovery Feeds, the
 * Politics topic Feeds (Trump, Congress, Iran), the Categories Sports and
 * Politics, the Feed Screens, Home's sections and the first-release location
 * rule (allow US only). It mirrors what the Predict API serves
 * (`venue-catalogs.ts` in va-mmcx-predict-api, PRED-1525, PRED-1527 and
 * PRED-1686), except `withdraw`. No production code reads it; Kalshi's adapter serves the Predict
 * API catalog, which alone decides which actions a deployment supports.
 * Tests that need a catalog use this shape instead of inventing one. Withdraw
 * is listed here only so fixtures can exercise the UI path; it is not a claim
 * that a deployment serves it.
 */
export const KALSHI_STATIC_VENUE_CATALOG = {
  venueId: 'kalshi',
  environment: 'production',
  actions: ['buy', 'sell', 'deposit', 'withdraw'],
  feeds: {
    sports: 'sports-football-nfl-games',
    'nfl-games': 'sports-football-nfl-games',
    'nfl-props': 'sports-football-nfl-win-totals',
    'college-football-games': 'sports-football-ncaa-games',
    'college-football-props': 'sports-football-ncaa-win-totals',
    politics: 'politics-trump',
    'politics-trump': 'politics-trump',
    'politics-congress': 'politics-congress',
    'politics-iran': 'politics-iran',
  },
  categories: ['sports', 'politics'],
  searchSupported: true,
  screens: [
    {
      id: 'sports-football-nfl',
      title: 'Sports',
      subtitle: 'NFL',
      tabs: [
        { id: 'games', title: 'Games', feed: 'nfl-games' },
        { id: 'props', title: 'Props', feed: 'nfl-props' },
      ],
    },
    {
      id: 'sports-football-ncaa',
      title: 'Sports',
      subtitle: 'NCAAF',
      tabs: [
        { id: 'games', title: 'Games', feed: 'college-football-games' },
        { id: 'props', title: 'Props', feed: 'college-football-props' },
      ],
    },
    {
      id: 'sports',
      title: 'Sports',
      tabs: [
        { id: 'nfl', title: 'NFL', feed: 'nfl-games' },
        { id: 'ncaaf', title: 'NCAAF', feed: 'college-football-games' },
      ],
    },
    {
      id: 'politics',
      title: 'Politics',
      tabs: [
        { id: 'trump', title: 'Trump', feed: 'politics-trump' },
        { id: 'congress', title: 'Congress', feed: 'politics-congress' },
        { id: 'iran', title: 'Iran', feed: 'politics-iran' },
      ],
    },
  ],
  home: {
    sections: [
      {
        kind: 'trending',
        sources: ['nfl-games', 'college-football-games'],
        screen: 'sports',
      },
      {
        kind: 'games-row',
        id: 'sports',
        title: 'Sports',
        feed: 'nfl-games',
        screen: 'sports-football-nfl',
      },
      { kind: 'categories' },
      {
        kind: 'feed-preview',
        id: 'politics',
        title: 'Politics',
        feed: 'politics-trump',
        screen: 'politics',
      },
    ],
  },
  restrictions: [{ effect: 'allow', country: 'US' }],
} as const;

/**
 * The Kalshi catalog once the API serves the crypto Up/Down Feed (PRED-1600,
 * va-mmcx-predict-api PR #123). Home has no Crypto section: Live now reads
 * `crypto-up-down-live` then `live-games`, so the 15-minute windows show
 * first, then the live Games, and the Categories add `crypto`, whose Feed Screen (with
 * the `Coin` icon) shows the live windows above the standard `crypto` Feed.
 * Kept apart from `KALSHI_STATIC_VENUE_CATALOG`, whose Home sections tests
 * read by position.
 */
export const KALSHI_CRYPTO_UP_DOWN_CATALOG = {
  ...KALSHI_STATIC_VENUE_CATALOG,
  feeds: {
    ...KALSHI_STATIC_VENUE_CATALOG.feeds,
    'live-games': 'sports-live-games',
    trending: 'trending',
    crypto: 'crypto',
    'crypto-up-down-live': 'crypto-up-down-live',
  },
  categories: [...KALSHI_STATIC_VENUE_CATALOG.categories, 'crypto'],
  screens: [
    ...KALSHI_STATIC_VENUE_CATALOG.screens,
    {
      id: 'trending',
      title: 'Trending',
      tabs: [{ id: 'all', title: 'All', feed: 'trending' }],
    },
    {
      id: 'crypto',
      title: 'Crypto',
      icon: 'Coin',
      tabs: [{ id: 'all', title: 'All', feed: 'crypto' }],
    },
  ],
  home: {
    sections: [
      {
        kind: 'trending',
        sources: ['crypto-up-down-live', 'live-games'],
        title: 'Live now',
        limit: 5,
        screen: 'sports',
      },
      { kind: 'categories' },
      {
        kind: 'feed-preview',
        id: 'trending',
        title: 'Trending',
        feed: 'trending',
        limit: 5,
        screen: 'trending',
      },
    ],
  },
} as const;
