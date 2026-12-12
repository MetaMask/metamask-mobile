import { useMutation } from '@tanstack/react-query';
import { mockRevealedCard } from '../mocks/revealedCard';

export function useBuyPacks() {
  return useMutation({
    mutationFn: async () => ({ cardId: mockRevealedCard.cardId }),
  });
}
