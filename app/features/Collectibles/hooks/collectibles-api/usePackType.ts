import { useQuery } from '@metamask/react-data-query';
import { useQueryClient } from '@tanstack/react-query';
import type { PackCatalogue } from '#app/features/Collectibles/services/clients/CollectiblesApi.types';
import {
  packTypeQuery,
  packTypesQuery,
} from '#app/features/Collectibles/services/data-services/collectiblesQueryKeys';
import { useCollectiblesQueryOptions } from '#app/features/Collectibles/hooks/collectibles-api/useCollectiblesQueryOptions';

export function usePackType(packType: string, { enabled = true } = {}) {
  const options = useCollectiblesQueryOptions(enabled);
  const queryClient = useQueryClient();

  const placeholderData = queryClient
    .getQueriesData<PackCatalogue>({ queryKey: packTypesQuery().queryKey })
    .flatMap(([, catalogue]) => catalogue?.items ?? [])
    .find(({ pack }) => pack.packType === packType)?.pack;

  return useQuery({ ...packTypeQuery(packType), ...options, placeholderData });
}
