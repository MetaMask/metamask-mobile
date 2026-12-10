import { useQuery } from '@metamask/react-data-query';
import type { OpenedPacksRequest } from '../../services/clients/CollectiblesApi.types';
import { openedPacksQuery } from '../../services/data-services/collectiblesQueryKeys';
import { useCollectiblesQueryOptions } from './useCollectiblesQueryOptions';

export function useOpenedPacks(
  request: OpenedPacksRequest,
  { enabled = true } = {},
) {
  const options = useCollectiblesQueryOptions(enabled);
  return useQuery({ ...openedPacksQuery(request), ...options });
}
