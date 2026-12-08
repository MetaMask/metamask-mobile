import { useCollectiblesPackTypes } from './collectibles-api/useCollectiblesPackTypes';
import { homePackFrom } from '../utils/packTypes';

export function useHomePacks() {
  const query = useCollectiblesPackTypes();

  return { ...query, data: query.data?.items.map(homePackFrom) };
}
