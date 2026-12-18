import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { useSelector } from 'react-redux';
import { selectSelectedInternalAccountAddress } from '../../../../../../selectors/accountsController';
import { useSocialProfileId } from '#app/components/UI/SocialLeaderboard/hooks/useSocialProfileId';
import {
  DEFAULT_LEADERBOARD_SORT,
  DEFAULT_TIMEFRAME,
  SPOT_CHAINS,
} from '../../../../shared/top-traders-constants';
import { rankTradersByMetric } from '../../../TopTradersView/traderMetric';
/* eslint-disable import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog */
import {
  useTopTraders,
  type UseTopTradersResult,
} from '../../../../Homepage/Sections/TopTraders/hooks';
import type { TopTrader } from '../../../../Homepage/Sections/TopTraders/types';
/* eslint-enable import-x/no-restricted-paths */
import {
  clearPopularTraderDismissals,
  getPopularTraderDismissals,
  subscribePopularTraderDismissals,
} from './popularTraderSessionDismiss';
import {
  buildPopularTraderListIds,
  selectPopularTraderCohort,
  POPULAR_TRADERS_DISPLAY_COUNT,
} from './selectPopularTraderCohort';

export { POPULAR_TRADERS_DISPLAY_COUNT };
export const POPULAR_TRADERS_FETCH_LIMIT = 50;

export type UsePopularTradersResult = UseTopTradersResult & {
  /** Rail of up to 10 traders the viewer does not follow yet this session. */
  carouselTraders: TopTrader[];
};

interface FrozenCohort {
  fetchedAtKey: string;
  followingSignature: string;
  listIds: string[];
}

const followingSignatureFor = (ranked: readonly TopTrader[]): string =>
  ranked
    .filter((trader) => trader.isFollowing)
    .map((trader) => trader.id)
    .join('\0');

/**
 * Leaderboard suggestions for Social V1. Fetches 50 spot-chain rows, re-ranks
 * by 7-day PnL, and drops the viewer plus anyone already followed.
 *
 * `traders` is that first 10, frozen until the leaderboard payload reloads, so
 * a follow in this session can stay on Following suggestions.
 * `carouselTraders` refills from the rest of the 50 as soon as someone is
 * followed. The Popular traders rail and Profiles to follow both use it.
 */
export const usePopularTraders = (enabled = true): UsePopularTradersResult => {
  const { traders: allTraders, ...rest } = useTopTraders({
    limit: POPULAR_TRADERS_FETCH_LIMIT,
    chains: SPOT_CHAINS,
    sort: DEFAULT_LEADERBOARD_SORT,
    timeframe: DEFAULT_TIMEFRAME,
    enabled,
  });
  const { profileId: viewerProfileId } = useSocialProfileId();
  const viewerAddress = useSelector(selectSelectedInternalAccountAddress);
  const dismissed = useSyncExternalStore(
    subscribePopularTraderDismissals,
    getPopularTraderDismissals,
    getPopularTraderDismissals,
  );

  const ranked = useMemo(
    () =>
      rankTradersByMetric(allTraders, DEFAULT_LEADERBOARD_SORT).filter(
        (trader) => trader.isFollowReady,
      ),
    [allTraders],
  );

  // A partially loaded following list cannot establish negative membership.
  // Freeze suggestions only once that evidence arrives.
  const membershipResolved = allTraders.every((trader) => trader.isFollowReady);
  const fetchedAtKey = `${rest.leaderboardFetchedAt}|${viewerProfileId ?? ''}|${viewerAddress ?? ''}|${membershipResolved}`;
  const followingSignature = followingSignatureFor(ranked);
  const freezeRef = useRef<FrozenCohort | null>(null);
  const stored = freezeRef.current;
  const shouldRefreeze =
    !stored ||
    stored.fetchedAtKey !== fetchedAtKey ||
    (dismissed.size === 0 && stored.followingSignature !== followingSignature);
  const activeFreeze: FrozenCohort =
    shouldRefreeze || !stored
      ? {
          fetchedAtKey,
          followingSignature,
          listIds: buildPopularTraderListIds(
            ranked,
            viewerProfileId,
            viewerAddress,
          ),
        }
      : stored;
  if (activeFreeze !== stored) {
    freezeRef.current = activeFreeze;
  }
  const { listIds } = activeFreeze;

  const { traders, carouselTraders } = useMemo(
    () =>
      selectPopularTraderCohort(
        ranked,
        viewerProfileId,
        viewerAddress,
        dismissed,
        listIds,
      ),
    [dismissed, listIds, ranked, viewerAddress, viewerProfileId],
  );

  const sessionKeyRef = useRef<{
    fetchedAt: number;
    viewerProfileId: string | undefined;
  } | null>(null);

  useEffect(() => {
    const previous = sessionKeyRef.current;
    const next = {
      fetchedAt: rest.leaderboardFetchedAt,
      viewerProfileId,
    };
    sessionKeyRef.current = next;
    if (!previous) {
      return;
    }
    const fetchAdvanced =
      previous.fetchedAt > 0 &&
      next.fetchedAt > 0 &&
      previous.fetchedAt !== next.fetchedAt;
    const viewerChanged =
      previous.viewerProfileId !== undefined &&
      next.viewerProfileId !== undefined &&
      previous.viewerProfileId !== next.viewerProfileId;
    if (fetchAdvanced || viewerChanged) {
      clearPopularTraderDismissals();
    }
  }, [rest.leaderboardFetchedAt, viewerProfileId]);

  return { ...rest, traders, carouselTraders };
};
