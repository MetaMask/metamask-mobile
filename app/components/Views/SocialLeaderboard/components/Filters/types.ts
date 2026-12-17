import type { FetchLeaderboardOptions } from '#app/core/Social';

/**
 * Position-type filter shared by the leaderboard (`TopTradersView`) and the
 * activity feed (`FeedView`): everything, spot tokens, or perps.
 */
export type SocialTypeFilter = 'all' | 'tokens' | 'perps';

/**
 * Trailing window the leaderboard and feed are scoped to. Matches the two
 * windows the social API reports per trader (`*7d` / `*30d`).
 */
export type SocialTimeframe = '7d' | '30d';

/** Ranking metric sent verbatim to the leaderboard. */
export type LeaderboardSort = NonNullable<FetchLeaderboardOptions['sort']>;
