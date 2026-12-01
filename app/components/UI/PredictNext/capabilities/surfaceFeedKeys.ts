import type { PredictFeedKey } from '../types';

/**
 * The one table from each surface's sections and tabs to Feed keys. A section
 * renders only when the Active Venue's descriptor has its key
 * (`resolveSurfaceFeeds`); a missing key never falls back to another Feed or
 * Venue. Surfaces own their section IDs; this table owns which Feed each one
 * shows. Feed Screens and PredictNext Home are not here: the Venue catalog
 * serves them (`screens`, PRED-1525; `home`, PRED-1527).
 */
export const PREDICT_SURFACE_FEED_KEYS = {
  /**
   * Wallet Homepage Predictions section slots (PRED-1406). The pinned
   * championship slots name Events, not Feeds, so they are not listed.
   */
  homepageSlots: {
    'trending-carousel': 'trending',
    'btc-up-down': 'crypto-up-down-live',
    'world-cup': 'world-cup',
    'nfl-games': 'nfl-games',
    'college-football-games': 'college-football-games',
  },
  /** Prediction sections on the Explore (Trending) tabs (PRED-1408). */
  exploreTabs: {
    now: 'trending',
    rwas: 'politics',
    crypto: 'crypto',
    sports: 'sports',
  },
  /**
   * The live Up/Down Feed that goes with a standard Feed, by the standard
   * Feed's key (PRED-1600). The Crypto Feed Screen puts the live cards above
   * the standard Feed's list when the Venue catalog serves the companion key.
   * Home has no Crypto section: it reads the key only as a Live now source.
   * The catalog still decides: no key, no cards, and the flag decides too.
   */
  liveCompanions: {
    crypto: 'crypto-up-down-live',
  },
} as const satisfies {
  homepageSlots: Record<string, PredictFeedKey>;
  exploreTabs: Record<string, PredictFeedKey>;
  liveCompanions: Record<string, PredictFeedKey>;
};
