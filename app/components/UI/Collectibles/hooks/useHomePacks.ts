import { usePackTypes } from './collectibles-api/usePackTypes';
import { featuredPackTypesRequest } from '../Collectibles.constants';
import { homePackFrom } from '../utils/packTypes';

export function useHomePacks() {
  const query = usePackTypes(featuredPackTypesRequest);

  return { ...query, data: query.data?.items.map(homePackFrom) };
}
