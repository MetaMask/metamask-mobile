import { useCallback } from 'react';
import { useQueries, type UseQueryResult } from '@tanstack/react-query';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';
import { collectiblesQueryPolicies } from '../../services/data-services/collectiblesQueryPolicies';
import { COLLECTIBLES_API_SCOPE } from '../../services/clients/collectiblesApiScope';
import type { CollectiblesBuyback } from '../../types/collectibles';

/**
 * Current buyback offers of several cards, by card ID, read through the same
 * `CollectiblesApiDataService` entries as `useCollectiblesBuybackOffer`. A card whose
 * offer is not read yet, or failed, is absent.
 *
 * @param cardIds - Card IDs, a stable array.
 * @param enabled - Whether the offers are shown.
 * @returns The offers read so far, by card ID.
 */
export const useCollectiblesBuybackOffers = (
  cardIds: readonly string[],
  enabled: boolean,
): Record<string, CollectiblesBuyback> => {
  const networkTier = useNetworkTier();
  const isEnabled = enabled && networkTier !== 'NONE';
  const combine = useCallback(
    (results: UseQueryResult[]) =>
      Object.fromEntries(
        cardIds.flatMap((cardId, index) => {
          // Typed by the data service action the key addresses.
          const result = results[index];
          const offer = result?.isSuccess
            ? (result.data as CollectiblesBuyback)
            : undefined;
          return offer ? [[cardId, offer] as const] : [];
        }),
      ),
    [cardIds],
  );
  return useQueries({
    queries: cardIds.map((cardId) => {
      const descriptor = collectiblesQueryPolicies.getBuybackOffer(
        COLLECTIBLES_API_SCOPE,
        cardId,
      );
      // Same defaults as react-data-query: freshness and retries belong to
      // the data service.
      return {
        queryKey: descriptor.queryKey,
        staleTime: 0,
        retry: false,
        enabled: isEnabled,
      };
    }),
    combine,
  });
};
