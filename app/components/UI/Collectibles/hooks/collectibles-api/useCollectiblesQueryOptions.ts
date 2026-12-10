import { useSelector } from 'react-redux';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';
import { selectIsUnlocked } from '../../../../../selectors/keyringController';

/**
 * Authenticated reads must wait for unlock. ReactQueryService can publish focus
 * before React commits the locked tree, so focus/reconnect refetches stay off.
 * Unlock enables the observer again; callers retain explicit refresh controls.
 */
export function useCollectiblesQueryOptions(enabled = true) {
  const isUnlocked = useSelector(selectIsUnlocked);
  const isOnline = useNetworkTier() !== 'NONE';
  return {
    enabled: enabled && isUnlocked && isOnline,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  };
}
