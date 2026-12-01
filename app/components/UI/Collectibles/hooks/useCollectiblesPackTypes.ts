import { useCallback } from 'react';
import { useQuery } from '@metamask/react-data-query';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import {
  normalizePackCatalogueRequest,
  type PackCatalogue,
  type PackCatalogueRequest,
} from '../services/clients/CollectiblesApiClient';
import { collectiblesQueries } from '../services/data/collectiblesQueries';
import { collectiblesDataScope } from '../services/data/queryKeys';

const EMPTY_PACKS: PackCatalogue['items'] = [];
const EMPTY_CATEGORIES: PackCatalogue['categories'] = [];
const OFFLINE = new Error('Catalogue unavailable offline');

/** Backend-owned pack discovery. A failed or offline read cannot display stale eligibility. */
export function useCollectiblesPackTypes(
  request: PackCatalogueRequest = {},
  { enabled = true }: { enabled?: boolean } = {},
) {
  const isOffline = useNetworkTier() === 'NONE';
  const query = useQuery<PackCatalogue>({
    queryKey: collectiblesQueries.api(
      'getPackTypes',
      collectiblesDataScope(),
      normalizePackCatalogueRequest(request),
    ),
    enabled: enabled && !isOffline,
    gcTime: 0,
  });
  const { refetch: read } = query;
  const refetch = useCallback(async () => {
    if (!enabled || isOffline) return;
    return (await read({ cancelRefetch: false })).error;
  }, [enabled, isOffline, read]);

  const catalogue =
    enabled && !isOffline && !query.isFetching && !query.error
      ? query.data
      : undefined;
  return {
    packs: catalogue?.items ?? EMPTY_PACKS,
    categories: catalogue?.categories ?? EMPTY_CATEGORIES,
    from: catalogue?.from ?? null,
    to: catalogue?.to ?? null,
    isLoading: enabled && !isOffline && query.isFetching,
    isOffline,
    error: enabled ? (isOffline ? OFFLINE : query.error) : null,
    refetch,
  };
}
