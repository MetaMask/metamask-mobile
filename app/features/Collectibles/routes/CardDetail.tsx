import React from 'react';
import { useRoute, type RouteProp } from '@react-navigation/native';
import { CardDetailView } from '#app/features/Collectibles/views/CardDetailView';
import {
  collectiblesRoutes,
  type CollectiblesStackParamList,
} from '#app/features/Collectibles/navigation';

export function CardDetail() {
  const { params } =
    useRoute<
      RouteProp<
        CollectiblesStackParamList,
        typeof collectiblesRoutes.cardDetail
      >
    >();

  return <CardDetailView cardId={params.cardId} />;
}
