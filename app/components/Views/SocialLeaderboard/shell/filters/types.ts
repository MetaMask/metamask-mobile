/**
 * Asset-class filter for the unified Filters sheet. Extends
 * `SocialTypeFilter` (`components/Filters/types`) with `predictions` (per TSA-1115 designs).
 */
export type SocialFilterType = 'all' | 'tokens' | 'perps' | 'predictions';

/**
 * Trader cohort filter. `following` is tab-specific; `verified` is a
 * Leaderboard Traders chip (Following / Live use `verification`).
 */
export type SocialTraderCohort =
  | 'all'
  | 'following'
  | 'shrimp'
  | 'dolphin'
  | 'whale'
  | 'verified';

export type SocialFilterVerification = 'all' | 'verified' | 'unverified';

/**
 * Open versus closed positions. `all` leaves both in the feed. Composer
 * `spotShare` cards match neither Open nor Closed.
 */
export type SocialFilterPositionStatus = 'all' | 'open' | 'closed';

/** Feed-tab minimum 30-day win rate, as a whole percent. */
export type SocialFilterMinWinRate = 'all' | '25' | '50' | '75';

/** Feed-tab minimum position size, in USD put into the position. */
export type SocialFilterMinPositionSize = 'all' | '100' | '1000' | '10000';

/**
 * Trailing window for the unified Filters sheet. TSA-1115 adds `1h` / `24h`
 * to the `7d` / `30d` windows to match the new designs.
 */
export type SocialFilterTimeframe = '1h' | '24h' | '7d' | '30d';

/**
 * Network filter. Values mirror the chain ids used by the social service
 * (`robinhood`, `bnb` (bsc), `solana`, `base`). `all` is the default and
 * resolves to "no chain filter" when mapped to API params.
 */
export type SocialFilterNetwork =
  | 'all'
  | 'robinhood'
  | 'bnb'
  | 'solana'
  | 'base';

/**
 * Dual-thumb range filter (market cap, 24h volume). Values are in the unit
 * shown in the sheet (e.g. USD billions for market cap, USD millions for
 * 24h volume) — the API param mapper scales them before forwarding.
 */
export interface SocialRangeFilter {
  min: number;
  max: number;
}

/**
 * Full filter state for a single tab. Every field is present on the model
 * regardless of tab; the sheet hides sections per tab and the param mapper
 * ignores fields that are not relevant for the active tab.
 */
export interface SocialShellFilters {
  type: SocialFilterType;
  traderCohort: SocialTraderCohort;
  verification: SocialFilterVerification;
  /**
   * Trending-only. Other tabs keep the default and the sheet does not show
   * the section, so a leftover value must not light their filter icon.
   */
  positionStatus: SocialFilterPositionStatus;
  /**
   * Trending, Following, and Live. Applied on the client to posts already
   * loaded. The Leaderboard does not show the section.
   */
  minWinRate: SocialFilterMinWinRate;
  /** Same tabs and behavior as `minWinRate`. */
  minPositionSize: SocialFilterMinPositionSize;
  timeframe: SocialFilterTimeframe;
  network: SocialFilterNetwork;
  marketCap: SocialRangeFilter;
  volume24h: SocialRangeFilter;
}

/**
 * Per-tab filter state. The draft is what the user is editing inside the
 * sheet; `applied` is what was committed by the last Apply tap.
 * `hasActiveFilters` compares visible fields on `applied` against defaults.
 */
export interface SocialShellTabFilterState {
  applied: SocialShellFilters;
  draft: SocialShellFilters;
}

/**
 * API-ready params derived from a tab's `applied` filters. The fields are
 * shaped to drop into the existing `useTopTraders` / `useTraderFeed` hooks
 * once the V1 lists land. `chains` reuses the `TYPE_CHAINS` sets; the range
 * fields are forwarded verbatim so the future endpoint can scale them.
 */
export interface SocialFilterApiParams {
  chains: readonly string[];
  timeframe: SocialFilterTimeframe;
  network: SocialFilterNetwork;
  traderCohort: SocialTraderCohort;
  verification: SocialFilterVerification;
  marketCap: SocialRangeFilter;
  volume24h: SocialRangeFilter;
}
