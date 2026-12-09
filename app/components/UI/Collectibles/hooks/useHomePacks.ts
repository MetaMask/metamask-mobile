import { usePackTypes } from './collectibles-api/usePackTypes';
import { featuredPackTypesRequest, homePackFrom } from '../utils/packTypes';

export function useHomePacks() {
  const query = usePackTypes(featuredPackTypesRequest);

  return { ...query, data: query.data?.items.map(homePackFrom) };
}
