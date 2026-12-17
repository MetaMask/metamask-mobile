import { useSelector } from 'react-redux';
import { selectIsUnlocked } from '#app/selectors/keyringController';

/**
 * Authenticated reads must wait for unlock. ReactQueryService can publish focus
 * before React commits the locked tree, so focus/reconnect refetches stay off.
 * Unlock enables the observer again; callers retain explicit refresh controls.
 */
export function useCollectiblesQueryOptions(enabled = true) {
  const isUnlocked = useSelector(selectIsUnlocked);
  return {
    enabled: enabled && isUnlocked,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    // ReactQueryService keeps unused queries for 24 hours; use react-query's default.
    gcTime: 5 * 60_000,
  };
}
