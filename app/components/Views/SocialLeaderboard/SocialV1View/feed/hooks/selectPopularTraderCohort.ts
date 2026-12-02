/* eslint-disable import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog */
import type { TopTrader } from '../../../../Homepage/Sections/TopTraders/types';
/* eslint-enable import-x/no-restricted-paths */

/** Cards shown on the Popular traders rail and the two suggestion lists. */
export const POPULAR_TRADERS_DISPLAY_COUNT = 10;

const addressesMatch = (left: string, right: string | undefined): boolean =>
  Boolean(left && right && left.toLowerCase() === right.toLowerCase());

/** The signed-in viewer, matched by profile id or selected account address. */
export const isViewerTrader = (
  trader: TopTrader,
  viewerProfileId: string | undefined,
  viewerAddress: string | undefined,
): boolean =>
  (viewerProfileId !== undefined && trader.id === viewerProfileId) ||
  addressesMatch(trader.address, viewerAddress);

/** True when this trader was followed earlier in the current leaderboard session. */
export const isPopularTraderDismissed = (
  trader: TopTrader,
  dismissed: ReadonlySet<string>,
): boolean => {
  if (dismissed.has(trader.id)) {
    return true;
  }
  if (!trader.address) {
    return false;
  }
  return (
    dismissed.has(trader.address) || dismissed.has(trader.address.toLowerCase())
  );
};

/**
 * The suggestion cohort frozen when the leaderboard payload (or the viewer's
 * already-followed set) settles. Session follows stay on Following suggestions.
 */
export const buildPopularTraderListIds = (
  ranked: readonly TopTrader[],
  viewerProfileId: string | undefined,
  viewerAddress: string | undefined,
): string[] =>
  ranked
    .filter(
      (trader) =>
        !isViewerTrader(trader, viewerProfileId, viewerAddress) &&
        !trader.isFollowing,
    )
    .slice(0, POPULAR_TRADERS_DISPLAY_COUNT)
    .map((trader) => trader.id);

export interface PopularTraderCohort {
  /** Frozen suggestions for Following. Profiles to follow uses the rail. */
  traders: TopTrader[];
  /** Rail and Profiles to follow: the pool minus session dismissals, capped at 10. */
  carouselTraders: TopTrader[];
}

/**
 * Splits one ranked leaderboard into the list cohort and the carousel rail.
 *
 * `listIds` is the frozen suggestion set. Traders followed before that freeze
 * stay out of both. Traders followed after it stay on Following suggestions
 * and leave the rail and Profiles to follow once they are in `dismissed`.
 */
export const selectPopularTraderCohort = (
  ranked: readonly TopTrader[],
  viewerProfileId: string | undefined,
  viewerAddress: string | undefined,
  dismissed: ReadonlySet<string>,
  listIds: readonly string[],
): PopularTraderCohort => {
  const byId = new Map<string, TopTrader>();
  ranked.forEach((trader) => {
    if (!isViewerTrader(trader, viewerProfileId, viewerAddress)) {
      byId.set(trader.id, trader);
    }
  });

  const frozen = new Set(listIds);
  const traders = listIds.flatMap((id) => {
    const trader = byId.get(id);
    return trader ? [trader] : [];
  });

  const carouselTraders = ranked
    .filter((trader) => {
      if (isViewerTrader(trader, viewerProfileId, viewerAddress)) {
        return false;
      }
      if (isPopularTraderDismissed(trader, dismissed)) {
        return false;
      }
      // Already followed when the cohort froze, and not one of its rows.
      if (trader.isFollowing && !frozen.has(trader.id)) {
        return false;
      }
      return true;
    })
    .slice(0, POPULAR_TRADERS_DISPLAY_COUNT);

  return { traders, carouselTraders };
};
