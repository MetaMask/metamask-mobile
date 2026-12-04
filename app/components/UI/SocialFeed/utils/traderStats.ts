import { strings } from '../../../../../locales/i18n';
import {
  formatAbbreviatedCount,
  formatAbbreviatedUsd,
  formatPercent,
  formatSignedAbbreviatedUsd,
} from './formatters';
import type { SocialV1FeedAuthor } from '../types';

/**
 * Leaderboard trader-cohort chip. `following` stays on the Live sheet.
 */
export type LeaderboardTraderCohort =
  | 'all'
  | 'shrimp'
  | 'dolphin'
  | 'whale'
  | 'kol';

/** Emoji prefixes for cohort rows in the Trader cohort sheet (Leaderboard). */
export const LEADERBOARD_COHORT_LEADING_EMOJI: Partial<
  Record<LeaderboardTraderCohort, string>
> = {
  shrimp: '🦐',
  dolphin: '🐬',
  whale: '🐳',
};

/** How long each stat holds the line before the next one takes over. */
export const TRADER_STAT_ROTATION_MS = 5000;

/**
 * 30-day PnL thresholds behind the cohort, mirroring the social-api ranking
 * tag defaults (`RANKING_TAG_DOLPHIN_MIN_PNL_30D` / `..._WHALE_...`). The feed
 * actor carries `pnl30d` but not the tag itself, so the band is resolved here
 * until the API sends it.
 */
export const COHORT_DOLPHIN_MIN_PNL_30D = 10_000;
export const COHORT_WHALE_MIN_PNL_30D = 100_000;

/**
 * The trader's cohort band, or `null` when there is no 30-day PnL to place
 * them with. A loss is still a shrimp — the band is about size, and leaving a
 * losing trader unbadged would read as missing data rather than a low tier.
 */
export function resolveTraderCohort(
  pnl30d: number | null | undefined,
): LeaderboardTraderCohort | null {
  if (pnl30d == null || !Number.isFinite(pnl30d)) {
    return null;
  }
  if (pnl30d >= COHORT_WHALE_MIN_PNL_30D) {
    return 'whale';
  }
  if (pnl30d >= COHORT_DOLPHIN_MIN_PNL_30D) {
    return 'dolphin';
  }
  return 'shrimp';
}

/** The cohort's emoji, sharing the leaderboard filter's mapping. */
export function traderCohortEmoji(
  cohort: LeaderboardTraderCohort | null,
): string | undefined {
  return cohort ? LEADERBOARD_COHORT_LEADING_EMOJI[cohort] : undefined;
}

/** Separator between stats on a single inline line. */
export const TRADER_STAT_INLINE_SEPARATOR = ' · ';

/** 30-day P&L label, or `null` when the API did not report it. */
function pnl30dLabel(author: SocialV1FeedAuthor): string | null {
  if (author.pnl30d == null || !Number.isFinite(author.pnl30d)) {
    return null;
  }
  return strings('social_leaderboard.feed.trader_stats.pnl_30d', {
    // "P&L" already names the value, so a winning trader reads `$50K`
    // rather than `+$50K`. A loss keeps its sign, where it carries meaning.
    pnl:
      author.pnl30d < 0
        ? formatSignedAbbreviatedUsd(author.pnl30d)
        : formatAbbreviatedUsd(author.pnl30d),
  });
}

/** Follower label, or `null` when there are no followers to show. */
function followersLabel(author: SocialV1FeedAuthor): string | null {
  if (author.followerCount == null || author.followerCount <= 0) {
    return null;
  }
  return strings('social_leaderboard.feed.trader_stats.followers', {
    count: formatAbbreviatedCount(author.followerCount),
  });
}

/** Win-rate label, or `null` when the API did not report it. */
function winRateLabel(author: SocialV1FeedAuthor): string | null {
  if (author.winRatePercent == null) {
    return null;
  }
  return strings('social_leaderboard.feed.trader_stats.win_rate', {
    winRate: formatPercent(author.winRatePercent, {
      showSign: false,
      decimals: 0,
    }),
  });
}

/**
 * The stat line under a trader's name, as an ordered list the header rotates
 * through: 30-day PnL, followers, then win rate.
 *
 * Only stats the API actually reported are included, so a trader with no
 * history shows nothing rather than a row of dashes. A single stat is returned
 * as a one-item list, which the rotator renders as a static label.
 */
export function buildTraderStatLabels(author: SocialV1FeedAuthor): string[] {
  return [
    pnl30dLabel(author),
    followersLabel(author),
    winRateLabel(author),
  ].filter((label): label is string => label !== null);
}

/**
 * The same stats as a single static line for the Live tab, ordered 30-day
 * P&L, win rate, then followers, so the most telling stats survive when the
 * line is truncated on a narrow screen. Missing stats are left out, and the
 * result is empty when the trader has no stats at all.
 */
export function buildInlineTraderStatLine(author: SocialV1FeedAuthor): string {
  return [pnl30dLabel(author), winRateLabel(author), followersLabel(author)]
    .filter((label): label is string => label !== null)
    .join(TRADER_STAT_INLINE_SEPARATOR);
}
