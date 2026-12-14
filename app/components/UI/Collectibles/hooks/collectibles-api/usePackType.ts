import { useQuery } from '@metamask/react-data-query';
import { useQueryClient } from '@tanstack/react-query';
import type { PackCatalogue } from '../../services/clients/CollectiblesApi.types';
import {
  packTypeQuery,
  packTypesQuery,
} from '../../services/data-services/collectiblesQueryKeys';
import { useCollectiblesQueryOptions } from './useCollectiblesQueryOptions';

export function usePackType(packType: string) {
  const options = useCollectiblesQueryOptions();
  const queryClient = useQueryClient();

  const placeholderData = queryClient
    .getQueriesData<PackCatalogue>({ queryKey: packTypesQuery().queryKey })
    .flatMap(([, catalogue]) => catalogue?.items ?? [])
    .find(({ pack }) => pack.packType === packType)?.pack;

  return useQuery({ ...packTypeQuery(packType), ...options, placeholderData });
}
