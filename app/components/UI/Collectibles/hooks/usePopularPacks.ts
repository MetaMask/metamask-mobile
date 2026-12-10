import { usePackTypes } from './collectibles-api/usePackTypes';
import {
  featuredPackTypesRequest,
  homeCarouselPacksLimit,
} from '../Collectibles.constants';
import { homePackFrom, isPackAvailable } from '../utils/packTypes';

export function usePopularPacks() {
  const query = usePackTypes(featuredPackTypesRequest);

  return {
    ...query,
    data: query.data?.items
      .filter(isPackAvailable)
      .slice(0, homeCarouselPacksLimit)
      .map(homePackFrom),
  };
}
