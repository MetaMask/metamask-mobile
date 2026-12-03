import { useMemo } from 'react';
import type { CollectiblesCard } from '../../types/collectibles';
import { useCollectiblesBuybackOffers } from './useCollectiblesBuybackOffers';

/**
 * Enriches only the supplied cards with their current buyback offers. A
 * collection can pass all cards for its eligibility counter and filter;
 * previews without buyback information need no offer reads at all.
 *
 * @param cards - Cards whose offers the consumer needs.
 * @param enabled - Whether the consumer is active.
 * @returns Cards with the latest cached offers, preserving sale receipts.
 */
export const useCollectiblesCardOffers = (
  cards: CollectiblesCard[],
  enabled: boolean,
): CollectiblesCard[] => {
  const cardIds = useMemo(
    () =>
      cards
        .filter(
          (card) =>
            (!card.buyback || card.buyback.status === 'unknown') && !card.sale,
        )
        .map((card) => card.cardId),
    [cards],
  );
  const offers = useCollectiblesBuybackOffers(cardIds, enabled);
  return useMemo(
    () =>
      cards.map((card) =>
        !card.sale && offers[card.cardId]
          ? { ...card, buyback: offers[card.cardId] }
          : card,
      ),
    [cards, offers],
  );
};
