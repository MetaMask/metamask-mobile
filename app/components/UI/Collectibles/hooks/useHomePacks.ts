import { usePackTypes } from './collectibles-api/usePackTypes';
import { featuredPackTypesRequest } from '../Collectibles.constants';
import { homePackFrom, isPackAvailable } from '../utils/packTypes';

interface Options {
  availableOnly?: boolean;
  limit?: number;
}

export function useHomePacks({ availableOnly, limit }: Options = {}) {
  const query = usePackTypes(featuredPackTypesRequest);
  const items = availableOnly
    ? query.data?.items.filter(isPackAvailable)
    : query.data?.items;

  return { ...query, data: items?.slice(0, limit).map(homePackFrom) };
}
