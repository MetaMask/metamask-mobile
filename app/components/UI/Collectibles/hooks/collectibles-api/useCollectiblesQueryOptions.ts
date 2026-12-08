import { useSelector } from 'react-redux';
import { selectIsUnlocked } from '../../../../../selectors/keyringController';

/**
 * Authenticated reads must wait for unlock. ReactQueryService can publish focus
 * before React commits the locked tree, so focus/reconnect refetches stay off.
 * Unlock enables the observer again; callers retain explicit refresh controls.
 */
export function useCollectiblesQueryOptions(enabled: boolean): {
  enabled: boolean;
  refetchOnWindowFocus: false;
  refetchOnReconnect: false;
} {
  const isUnlocked = useSelector(selectIsUnlocked);
  return {
    enabled: enabled && isUnlocked,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  } as const;
}
