import { useQuery } from '@metamask/react-data-query';
import { packTypeQuery } from '../../services/data-services/collectiblesQueryKeys';
import { useCollectiblesQueryOptions } from './useCollectiblesQueryOptions';

export function usePackType(packType: string) {
  const options = useCollectiblesQueryOptions();
  return useQuery({ ...packTypeQuery(packType), ...options });
}
