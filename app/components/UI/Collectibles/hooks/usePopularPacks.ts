import { useQuery } from '@tanstack/react-query';
import { collectiblesPopularPacksOptions } from '../queries/popularPacks';

export function usePopularPacks() {
  return useQuery(collectiblesPopularPacksOptions);
}
