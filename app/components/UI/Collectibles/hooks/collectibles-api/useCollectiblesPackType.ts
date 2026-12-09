import type { UseQueryResult } from '@tanstack/react-query';
import type { CataloguePack } from '../../services/clients/CollectiblesApi.types';
import type { CollectiblesQueryOptions } from './collectiblesApiQuery.types';
import { useCollectiblesApiQuery } from './useCollectiblesApiQuery';

/**
 * Read the pack's catalogue details independently of its activity.
 */
export function useCollectiblesPackType(
  packType: string,
  options?: CollectiblesQueryOptions,
): UseQueryResult<CataloguePack> {
  return useCollectiblesApiQuery('getPackType', { packType }, options);
}
