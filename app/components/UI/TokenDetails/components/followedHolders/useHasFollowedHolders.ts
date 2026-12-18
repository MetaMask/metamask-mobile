import { parseCaipAssetType, type CaipAssetType } from '@metamask/utils';
import { useFollowedTokenPositions } from '../../../Charts/socialMarkers';

/**
 * Whether at least one followed trader holds the token, which gates the
 * "People you follow" filter pills on the token details page. Reads the shared
 * followed positions query, so it adds no request of its own beside the chart
 * markers and the Holders tab. Native assets have no social holders data
 * (ASSETS-4269), so they never show the filter. False while loading, on error
 * and at zero: a failed fetch must not read as "nobody you follow holds this".
 */
export const useHasFollowedHolders = (
  assetId: CaipAssetType | null,
  enabled: boolean,
): boolean => {
  const isNative =
    assetId !== null && parseCaipAssetType(assetId).assetNamespace === 'slip44';

  const { data, error } = useFollowedTokenPositions(assetId ?? '', {
    enabled: enabled && Boolean(assetId) && !isNative,
  });

  return (data?.items.length ?? 0) > 0 && !error;
};

export default useHasFollowedHolders;
