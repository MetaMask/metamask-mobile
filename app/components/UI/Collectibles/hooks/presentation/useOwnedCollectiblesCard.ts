import { useMemo } from 'react';
import type {
  CollectiblesCard,
  CollectiblesErrorState,
} from '../../types/collectibles';
import { useOwnedCollectiblesCards } from './useOwnedCollectiblesCards';

export interface UseOwnedCollectiblesCardResult {
  /** The card, or undefined when the account does not own it. */
  card: CollectiblesCard | undefined;
  /** No owned-cards read has completed yet: whether the card is owned is unknown. */
  isLoading: boolean;
  /** The owned-cards read failed before the card could be found. */
  error: CollectiblesErrorState | undefined;
  refetch: () => Promise<void>;
}

/**
 * One card the selected account owns, as last read from Collectibles API, with
 * the read state a screen needs before it can say the card is not owned.
 *
 * @param cardId - Card cardId.
 * @param options - Options.
 * @param options.enabled - Whether to read.
 * @returns The card and the owned-cards read state.
 */
export const useOwnedCollectiblesCard = (
  cardId: string,
  options?: { enabled?: boolean },
): UseOwnedCollectiblesCardResult => {
  const { cards, isLoading, error, refetch } =
    useOwnedCollectiblesCards(options);
  const card = useMemo(
    () => cards.find((entry) => entry.cardId === cardId),
    [cards, cardId],
  );
  return {
    card,
    isLoading: !card && isLoading,
    error: card ? undefined : error,
    refetch,
  };
};
