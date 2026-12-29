import { useMemo } from 'react';
import { usePackTypes } from './collectibles-api/usePackTypes';
import { buildPacksCatalog } from '../utils/packsCatalog';
import { featuredPackTypesRequest } from '../Collectibles.constants';

export function usePacksCatalog() {
  const {
    data: catalogue,
    isLoading,
    isError,
  } = usePackTypes(featuredPackTypesRequest);
  const catalog = useMemo(
    () =>
      buildPacksCatalog(catalogue?.items ?? [], catalogue?.categories ?? []),
    [catalogue],
  );

  return {
    ...catalog,
    isLoading,
    isError: !catalogue && isError,
  };
}
