import { useCallback } from 'react';
import { useCollectiblesPackTypes } from '../collectibles-api/useCollectiblesPackTypes';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';
import {
  type PackCatalogue,
  type PackCatalogueRequest,
} from '../../services/clients/CollectiblesApi.types';

const EMPTY_PACKS: PackCatalogue['items'] = [];
const EMPTY_CATEGORIES: PackCatalogue['categories'] = [];
const OFFLINE = new Error('Catalogue unavailable offline');

interface PackTypesResult {
  packs: PackCatalogue['items'];
  categories: PackCatalogue['categories'];
  from: string | null;
  to: string | null;
  isLoading: boolean;
  isOffline: boolean;
  error: Error | null;
  refetch: () => Promise<Error | null | undefined>;
}

/** Backend-owned pack discovery. A failed or offline read cannot display stale eligibility. */
export function useAvailableCollectiblesPackTypes(
  request: PackCatalogueRequest = {},
  { enabled = true }: { enabled?: boolean } = {},
): PackTypesResult {
  const isOffline = useNetworkTier() === 'NONE';
  const query = useCollectiblesPackTypes(request, { enabled });
  const { refetch: read } = query;
  const refetch = useCallback(async () => {
    if (!enabled || isOffline) return;
    return (await read({ cancelRefetch: false })).error;
  }, [enabled, isOffline, read]);

  const catalogue =
    enabled && !isOffline && !query.isFetching && !query.error
      ? query.data
      : undefined;
  const readError = isOffline ? OFFLINE : query.error;
  return {
    packs: catalogue?.items ?? EMPTY_PACKS,
    categories: catalogue?.categories ?? EMPTY_CATEGORIES,
    from: catalogue?.from ?? null,
    to: catalogue?.to ?? null,
    isLoading: enabled && !isOffline && query.isFetching,
    isOffline,
    error: enabled ? readError : null,
    refetch,
  };
}
