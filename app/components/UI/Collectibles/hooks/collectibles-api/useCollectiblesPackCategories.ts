import { useCollectiblesQueryOptions } from './useCollectiblesQueryOptions';
import type { UseQueryResult } from '@tanstack/react-query';
import { useQuery } from '@metamask/react-data-query';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';

import { collectiblesQueryKeys } from '../../services/data-services/collectiblesQueryKeys';
import { collectiblesQueryScope } from '../../services/data-services/collectiblesQueryScope';

import type {
  CollectiblesApiResult,
  CollectiblesQueryOptions,
} from './collectiblesApiQuery.types';

/** Category metadata and the pack-type/category mapping, without a catalogue request. */
export function useCollectiblesPackCategories({
  enabled = true,
}: CollectiblesQueryOptions = {}): UseQueryResult<
  CollectiblesApiResult<'getPackCategories'>
> {
  const online = useNetworkTier() !== 'NONE';
  const queryOptions = useCollectiblesQueryOptions(enabled && online);
  return useQuery<CollectiblesApiResult<'getPackCategories'>>({
    queryKey: collectiblesQueryKeys.api(
      'getPackCategories',
      collectiblesQueryScope(),
      undefined,
    ),
    ...queryOptions,
  });
}
