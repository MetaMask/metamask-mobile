import { useMutation } from '@tanstack/react-query';
import { useRoute, type RouteProp } from '@react-navigation/native';
import type {
  collectiblesRoutes,
  CollectiblesStackParamList,
} from '../routeNames';

export function useBuyPacks() {
  const { packType } =
    useRoute<
      RouteProp<CollectiblesStackParamList, typeof collectiblesRoutes.buySheet>
    >().params;

  return useMutation({
    mutationFn: async () => ({ mockPurchase: true, packType }) as const,
  });
}
