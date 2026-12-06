import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import type { CaipAssetType } from '@metamask/utils';
import { selectIsChartSocialMarkersAvailable } from '../../../../selectors/featureFlagController/chartSocialMarkers';
import { selectIsUnlocked } from '../../../../selectors/keyringController';
import { getHardwareTier } from '../../../../util/deviceCapability';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import { useFeedChains } from '../../SocialFeed/data/supportedNetworks';
import {
  assetChainScope,
  isOpenPositionChain,
} from '../../TokenDetails/TraderPositionPnl/openPositionWallet';
import type { AvatarMarker } from '../AdvancedChart/AdvancedChart.types';
import { useFollowingTokenPositions } from './useFollowingTokenPositions';
import {
  mapFollowingPositionsToCandleAvatarMarkersWithLookup,
  type CandleAvatarMarkerLookup,
} from './mapFollowingPositionsToCandleAvatarMarkers';
import { useResolvedAvatarMarkers } from './useResolvedAvatarMarkers';
import { getSocialMarkersDevicePolicy } from './socialMarkersDevicePolicy';
import { EMPTY_CANDLE_AVATAR_MARKERS } from './constants';

/** Avatar markers for the chart overlay, their image table, and the id→trade
 * lookup a marker tap renders from. */
export interface FollowingTokenCandleAvatarMarkers {
  markers: AvatarMarker[];
  /** Marker `avatarUrl` key -> resolved `data:` URI (each image sent once). */
  avatars: Record<string, string>;
  byId: CandleAvatarMarkerLookup;
  /** True while the first positions page is in flight. */
  isLoading: boolean;
  /**
   * True once markers are on (flag, Social access, served chain) and the first
   * positions page has loaded, even with no trades. False when off, still
   * loading, offline with no cache, or the first page failed.
   */
  hasLoadedMarkers: boolean;
}

export interface UseFollowingTokenCandleAvatarMarkersOptions {
  /**
   * Whether a chart that draws the markers is on screen. When false nothing
   * is fetched or downloaded. Defaults to true.
   */
  enabled?: boolean;
}

/**
 * Chart entry point (candlestick and line): resolves the followed-traders
 * avatar markers for a token as timestamp-anchored {@link AvatarMarker}s,
 * gated behind the Chart Social Markers flag AND Social access (the sheets a
 * marker opens only exist then), the caller's `enabled`, and the asset's
 * chain being one social-api serves (other chains get a 400, so no request is
 * sent — same check as `useOpenPositionForAsset`).
 *
 * Device capability (see `getSocialMarkersDevicePolicy`): offline sends no
 * request, slow cellular loads page 1 with initials only, LOW hardware caps
 * pages and avatar downloads; unknown tiers use the default.
 *
 * Every fetched trade is returned (no global cap), ranked by position size:
 * the WebView draws one face per candle (lowest rank) with a count badge.
 * Also returns a `byId` lookup from marker id to its originating trade so a
 * marker tap can list every trade on that candle. Memoized so chart pan/zoom re-renders
 * don't re-map.
 */
export const useFollowingTokenCandleAvatarMarkers = (
  assetId: string,
  { enabled = true }: UseFollowingTokenCandleAvatarMarkersOptions = {},
): FollowingTokenCandleAvatarMarkers => {
  const isFlagEnabled = useSelector(selectIsChartSocialMarkersAvailable);
  const isUnlocked = useSelector(selectIsUnlocked);
  const wantsMarkers = isFlagEnabled && enabled;
  const supportedChains = useFeedChains(wantsMarkers && isUnlocked);
  const isServedChain = isOpenPositionChain(
    assetChainScope(assetId as CaipAssetType),
    supportedChains,
  );
  const isEnabled = wantsMarkers && isServedChain;

  const networkTier = useNetworkTier();
  const { canFetch, maxPages, canDownloadAvatars, maxAvatarImages } = useMemo(
    () => getSocialMarkersDevicePolicy(getHardwareTier(), networkTier),
    [networkTier],
  );

  const { data, isLoading } = useFollowingTokenPositions(assetId, {
    enabled: isEnabled,
    canFetch,
    maxPages,
  });

  const { markers, byId } = useMemo(() => {
    if (!isEnabled) return EMPTY_CANDLE_AVATAR_MARKERS;
    return mapFollowingPositionsToCandleAvatarMarkersWithLookup(data);
  }, [isEnabled, data]);

  // Resolve remote avatar URLs to data URIs on the RN side so the WebView never
  // fetches a remote host (keeps the chart CSP tight — no external img-src).
  // Offline / slow cellular: no downloads; cached images still apply.
  const { markers: resolvedMarkers, avatars } = useResolvedAvatarMarkers(
    markers,
    { maxImages: maxAvatarImages, allowDownloads: canDownloadAvatars },
  );

  const hasLoadedMarkers = isEnabled && data !== undefined;

  return useMemo(
    () => ({
      markers: resolvedMarkers,
      avatars,
      byId,
      isLoading,
      hasLoadedMarkers,
    }),
    [resolvedMarkers, avatars, byId, isLoading, hasLoadedMarkers],
  );
};

export default useFollowingTokenCandleAvatarMarkers;
