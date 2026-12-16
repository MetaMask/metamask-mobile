import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import type { CaipAssetType } from '@metamask/utils';
import { selectIsUnlocked } from '../../../../selectors/keyringController';
import { getHardwareTier } from '../../../../util/deviceCapability';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import { useFeedChains } from '../../SocialFeed/data/supportedNetworks';
import {
  assetChainScope,
  isOpenPositionChain,
} from '../../TokenDetails/TraderPositionPnl/openPositionWallet';
import { useFollowingTokenPositions } from './useFollowingTokenPositions';
import { getSocialMarkersDevicePolicy } from './socialMarkersDevicePolicy';
import type { FollowingTokenPositionsResponse } from './types';

export interface UseFollowedTokenPositionsOptions {
  /**
   * Whether a surface that reads the followed traders' positions is on screen.
   * When false nothing is fetched. Defaults to true.
   */
  enabled?: boolean;
}

export interface FollowedTokenPositions {
  /**
   * The followed traders' open positions, flattened across the loaded pages.
   * Undefined when the positions are not wanted or the first page has not
   * landed.
   */
  data: FollowingTokenPositionsResponse | undefined;
  /** True while the first positions page is in flight. */
  isLoading: boolean;
  /** True while any positions request is in flight. */
  isFetching: boolean;
  /** The first page's error, or null. A failed page never reads as zero. */
  error: Error | null;
  /** Whether the positions are wanted here: enabled, unlocked, served chain. */
  isEnabled: boolean;
  /** Whether new avatar images may be downloaded on this device + network. */
  canDownloadAvatars: boolean;
  /** Max distinct avatar images to resolve for this device. */
  maxAvatarImages: number;
}

/**
 * The followed traders' open positions in one token, gated on the unlock
 * state, the chain social-api serves (other chains get a 400, so no request is
 * sent) and the device policy. Shared by every surface that reads
 * `followed-by-me`, so they all read one query entry per asset: the chart
 * markers and the token details page's Holders list and social-proof line.
 */
export const useFollowedTokenPositions = (
  assetId: string,
  { enabled = true }: UseFollowedTokenPositionsOptions = {},
): FollowedTokenPositions => {
  const isUnlocked = useSelector(selectIsUnlocked);
  const supportedChains = useFeedChains(enabled && isUnlocked);
  const isServedChain = isOpenPositionChain(
    assetChainScope(assetId as CaipAssetType),
    supportedChains,
  );
  const isEnabled = enabled && isServedChain;

  const networkTier = useNetworkTier();
  const { canFetch, maxPages, canDownloadAvatars, maxAvatarImages } = useMemo(
    () => getSocialMarkersDevicePolicy(getHardwareTier(), networkTier),
    [networkTier],
  );

  const { data, isLoading, isFetching, error } = useFollowingTokenPositions(
    assetId,
    { enabled: isEnabled, canFetch, maxPages },
  );

  return useMemo(
    () => ({
      data,
      isLoading,
      isFetching,
      error,
      isEnabled,
      canDownloadAvatars,
      maxAvatarImages,
    }),
    [
      data,
      isLoading,
      isFetching,
      error,
      isEnabled,
      canDownloadAvatars,
      maxAvatarImages,
    ],
  );
};

export default useFollowedTokenPositions;
