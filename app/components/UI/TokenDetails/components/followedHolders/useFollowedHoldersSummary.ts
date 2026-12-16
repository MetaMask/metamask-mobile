import { useMemo } from 'react';
import { parseCaipAssetType, type CaipAssetType } from '@metamask/utils';
import { useFollowedTokenPositions } from '../../../Charts/socialMarkers';

/** How many faces the social-proof line shows before the count alone. */
export const FOLLOWED_HOLDER_FACE_LIMIT = 3;

export interface FollowedHoldersSummary {
  /** Followed traders holding the token, one per trader. */
  count: number;
  /** Avatar URLs of the first followed holders, up to the face limit. */
  avatarUrls: string[];
  /**
   * True when the social-proof line and the following chip should show: at
   * least one followed trader holds the token and the positions loaded
   * without an error. Never true while loading, on error, or at zero.
   */
  isVisible: boolean;
}

/**
 * Social proof for the token details page: how many followed traders hold the
 * token. Reads the shared followed positions query, so it adds no request of
 * its own beside the chart markers and the Holders tab. Native assets have no
 * social holders data (ASSETS-4269), so they never show it.
 */
export const useFollowedHoldersSummary = (
  assetId: CaipAssetType | null,
  enabled: boolean,
): FollowedHoldersSummary => {
  const isNative =
    assetId !== null && parseCaipAssetType(assetId).assetNamespace === 'slip44';

  const { data, error } = useFollowedTokenPositions(assetId ?? '', {
    enabled: enabled && Boolean(assetId) && !isNative,
  });

  const items = data?.items;
  const count = items?.length ?? 0;

  const avatarUrls = useMemo(
    () =>
      (items ?? [])
        .map((item) => item.actor.imageUrl)
        .filter((url): url is string => typeof url === 'string' && url !== '')
        .slice(0, FOLLOWED_HOLDER_FACE_LIMIT),
    [items],
  );

  return {
    count,
    avatarUrls,
    isVisible: count > 0 && !error,
  };
};

export default useFollowedHoldersSummary;
