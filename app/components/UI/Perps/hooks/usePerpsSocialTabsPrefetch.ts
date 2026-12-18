import { useEffect } from 'react';
import { useSelector } from 'react-redux';
import { useQueryClient } from '@tanstack/react-query';
import type { CaipAssetType } from '@metamask/utils';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import { getHardwareTier } from '../../../../util/deviceCapability';
import { selectIsUnlocked } from '../../../../selectors/keyringController';
import {
  selectSocialLeaderboardEnabled,
  selectSocialLeaderboardPerpsEnabled,
} from '../../../../selectors/featureFlagController/socialLeaderboard';
import {
  HYPERLIQUID_CAIP2_CHAIN_ID,
  useSocialScope,
  useSocialRealtimeActive,
  socialFeedOptions,
  tokenHoldersOptions,
  toSocialFeedRequest,
} from '#app/core/Social';
import { resolveSocialLeaderboardSource } from '../../SocialLeaderboard/data/socialLeaderboardSource';

/** Chains of the Perps Feed query, shared by the tab and this prefetch. */
export const PERPS_FEED_CHAINS = [HYPERLIQUID_CAIP2_CHAIN_ID];

interface UsePerpsSocialTabsPrefetchParams {
  symbol: string | undefined;
  /** Asset ids of the Perps feed query. `null` when the market has no feed. */
  feedAssetIds: readonly CaipAssetType[] | null;
  /** Social tabs are mounted and the screen is ready. */
  enabled: boolean;
}

/**
 * Warms the first page of the Feed and Holders tabs while the user is on
 * Overview, so opening either tab shows rows instead of a skeleton.
 *
 * Runs once per market when enabled, fetches page 1 only, and writes into the
 * same cache entries the tabs read. A failed prefetch is ignored: the tab
 * fetches when it opens.
 *
 * Skipped on `LOW` hardware and on `NONE` / `SLOW_CELLULAR` networks; unknown
 * (`null`) tiers prefetch.
 */
export const usePerpsSocialTabsPrefetch = ({
  symbol,
  feedAssetIds,
  enabled,
}: UsePerpsSocialTabsPrefetchParams): void => {
  const queryClient = useQueryClient();
  const scope = useSocialScope();
  const active = useSocialRealtimeActive();
  const isUnlocked = useSelector(selectIsUnlocked);
  const isLeaderboardEnabled = useSelector(selectSocialLeaderboardEnabled);
  const isLeaderboardPerpsEnabled = useSelector(
    selectSocialLeaderboardPerpsEnabled,
  );
  const networkTier = useNetworkTier();

  useEffect(() => {
    if (
      !enabled ||
      !active ||
      !isUnlocked ||
      !symbol ||
      getHardwareTier() === 'LOW' ||
      networkTier === 'NONE' ||
      networkTier === 'SLOW_CELLULAR'
    ) {
      return;
    }

    const feedRequest = feedAssetIds
      ? toSocialFeedRequest({
          scope: 'all',
          chains: PERPS_FEED_CHAINS,
          assetIds: feedAssetIds,
        })
      : null;
    if (feedRequest) {
      queryClient
        .infiniteQuery(socialFeedOptions(feedRequest, undefined, scope))
        .catch(() => undefined);
    }

    const holders = resolveSocialLeaderboardSource(
      { kind: 'perp', symbol },
      { isPerpsEnabled: isLeaderboardPerpsEnabled },
    );
    const holdersAssetId =
      isLeaderboardEnabled && holders.status === 'holders'
        ? holders.assetId
        : null;
    if (holdersAssetId) {
      queryClient
        .infiniteQuery({
          ...tokenHoldersOptions(holdersAssetId, scope),
          pages: 1,
        })
        .catch(() => undefined);
    }
  }, [
    active,
    scope,
    enabled,
    feedAssetIds,
    isLeaderboardEnabled,
    isLeaderboardPerpsEnabled,
    isUnlocked,
    networkTier,
    queryClient,
    symbol,
  ]);
};
