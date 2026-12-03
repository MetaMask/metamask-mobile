import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';
import { collectiblesQueryPolicies } from '../../services/data-services/collectiblesQueryPolicies';
import { COLLECTIBLES_API_SCOPE } from '../../services/clients/collectiblesApiScope';
import { usePackPartnerAccount } from '../../providers/pack-partner/hooks/usePackPartnerAccount';

/** Refresh the shared owned collection without mounting another query observer. */
export const useRefreshOwnedCollectiblesCards = (
  enabled = true,
): (() => Promise<void>) => {
  const queryClient = useQueryClient();
  const networkTier = useNetworkTier();
  const account = usePackPartnerAccount();
  const address = account?.address;

  return useCallback(async (): Promise<void> => {
    if (enabled && networkTier !== 'NONE' && address) {
      await Promise.all(
        [
          collectiblesQueryPolicies.getWalletCards(
            COLLECTIBLES_API_SCOPE,
            address,
          ).queryKey,
          [
            'CollectiblesApiDataService:getWalletCardsBalance',
            COLLECTIBLES_API_SCOPE,
            address,
          ],
        ].map(async (queryKey) =>
          queryClient.invalidateQueries({ queryKey, exact: true }),
        ),
      );
    }
  }, [enabled, networkTier, queryClient, address]);
};
