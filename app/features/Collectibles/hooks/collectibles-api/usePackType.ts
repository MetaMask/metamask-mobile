import { useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import type {
  CataloguePack,
  PackCatalogue,
} from '../../services/clients/CollectiblesApi.types';
import { collectiblesQueryKeys } from '../../services/data-services/collectiblesQueryKeys';
import { collectiblesQueryScope } from '../../services/data-services/collectiblesQueryScope';
import type { CollectiblesQueryOptions } from './collectiblesApiQuery.types';
import { useCollectiblesApiQuery } from './useCollectiblesApiQuery';

/**
 * Read the pack's catalogue details independently of its activity.
 */
export function usePackType(
  packType: string,
  options?: CollectiblesQueryOptions,
): UseQueryResult<CataloguePack> {
  const placeholderData = useQueryClient()
    .getQueriesData<PackCatalogue>({
      queryKey: collectiblesQueryKeys.api(
        'getPackTypes',
        collectiblesQueryScope(),
        {},
      ),
    })
    .flatMap(([, catalogue]) => catalogue?.items ?? [])
    .find(({ pack }) => pack.packType === packType)?.pack;

  return useCollectiblesApiQuery(
    'getPackType',
    { packType },
    { ...options, placeholderData },
  );
}
