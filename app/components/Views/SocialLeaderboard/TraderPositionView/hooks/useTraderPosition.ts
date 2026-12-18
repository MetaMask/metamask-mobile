import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getSocialScope,
  isSocialReady,
  isTraderDataUnavailable,
  positionByIdOptions,
  useSocialReady,
  useSocialScope,
  type Position,
} from '#app/core/Social';
import { ensureError } from '#app/util/errorUtils';

export interface UseTraderPositionResult {
  position: Position | undefined;
  isLoading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

const POSITION_NOT_FOUND = 'Position not found';

/**
 * Social treats a missing position as a failed lookup. Other observers
 * (Token Details, shared links) need the same cached null as an empty result.
 */
export const useTraderPosition = (
  positionId: string | undefined,
  { enabled = true }: { enabled?: boolean } = {},
): UseTraderPositionResult => {
  const scope = useSocialScope();
  const ready = useSocialReady();
  const client = useQueryClient();
  const canFetch = Boolean(positionId) && ready;
  const { data, isLoading, error, refetch } = useQuery({
    ...positionByIdOptions(positionId ?? '', scope),
    enabled: canFetch && enabled,
  });

  // A live sheet disables automatic reads but explicitly catches up on reconnect.
  const refetchPosition = useCallback(async () => {
    if (!positionId || !isSocialReady() || scope !== getSocialScope()) {
      throw new Error('Social position unavailable');
    }
    await client.invalidateQueries({
      queryKey: positionByIdOptions(positionId, scope).queryKey,
      exact: true,
      refetchType: 'none',
    });
    if (scope !== getSocialScope()) {
      throw new Error('Social position unavailable');
    }
    const result = await refetch({ throwOnError: true });
    if (result.data === null) {
      throw new Error(POSITION_NOT_FOUND);
    }
  }, [positionId, client, refetch, scope]);

  return {
    position:
      canFetch && !isTraderDataUnavailable(error)
        ? (data ?? undefined)
        : undefined,
    isLoading: canFetch && enabled && isLoading,
    error: canFetch
      ? error
        ? ensureError(error).message
        : data === null
          ? POSITION_NOT_FOUND
          : null
      : null,
    refetch: refetchPosition,
  };
};

export default useTraderPosition;
