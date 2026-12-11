import { useMutation } from '@tanstack/react-query';

export function useBuyPacks() {
  return useMutation({
    mutationFn: async () => ({ mockPurchase: true }) as const,
  });
}
