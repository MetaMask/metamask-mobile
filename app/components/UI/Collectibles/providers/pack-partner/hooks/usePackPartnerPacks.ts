import { useNetworkTier } from '../../../../../../hooks/useNetworkTier';
import { useCallback, useMemo } from 'react';
import { useQuery } from '@metamask/react-data-query';
import { packPartnerQueries } from '../../../services/data/packPartnerQueries';
import { PACK_PARTNER_ENVIRONMENT } from '../constants/environment';
import { toErrorState } from '../services/errors';
import type {
  PackPartnerErrorState,
  PackPartnerPack,
} from '../types/packPartner';

const EMPTY_PACKS: PackPartnerPack[] = [];
const OFFLINE_ERROR: PackPartnerErrorState = { code: 'NETWORK_ERROR' };

export interface UsePackPartnerPacksResult {
  packs: PackPartnerPack[];
  isOffline: boolean;
  /** Catalogue refresh; prior packs are not displayed during loading. */
  isLoading: boolean;
  error: PackPartnerErrorState | undefined;
  refetch: () => Promise<void>;
}

/** Open PackPartner packs, read through `PackPartnerDataService`. */
export const usePackPartnerPacks = ({
  enabled = true,
}: { enabled?: boolean } = {}): UsePackPartnerPacksResult => {
  const networkTier = useNetworkTier();
  const query = useQuery<PackPartnerPack[]>({
    queryKey: packPartnerQueries.getPacks(PACK_PARTNER_ENVIRONMENT).queryKey,
    enabled: enabled && networkTier !== 'NONE',
    gcTime: 0,
  });

  const { refetch: readCatalogue } = query;
  const refetch = useCallback(async (): Promise<void> => {
    if (enabled && networkTier !== 'NONE') {
      // Each catalogue read is fresh; concurrent refreshes share the same request.
      await readCatalogue({ cancelRefetch: false });
    }
  }, [enabled, networkTier, readCatalogue]);

  const isOffline = networkTier === 'NONE';
  const error = useMemo(
    () =>
      query.error
        ? toErrorState(query.error)
        : isOffline
          ? OFFLINE_ERROR
          : undefined,
    [query.error, isOffline],
  );

  return {
    packs:
      isOffline || query.isFetching || query.error
        ? EMPTY_PACKS
        : (query.data ?? EMPTY_PACKS),
    isOffline,
    isLoading: enabled && !isOffline && query.isFetching,
    error: enabled ? error : undefined,
    refetch,
  };
};
