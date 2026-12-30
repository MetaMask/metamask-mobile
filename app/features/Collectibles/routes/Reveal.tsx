import React from 'react';
import { useRoute, type RouteProp } from '@react-navigation/native';
import { RevealView } from '#app/features/Collectibles/views/RevealView';
import {
  collectiblesRoutes,
  type CollectiblesStackParamList,
} from '#app/features/Collectibles/navigation';

export function Reveal() {
  const { params } =
    useRoute<
      RouteProp<CollectiblesStackParamList, typeof collectiblesRoutes.reveal>
    >();

  return <RevealView cardId={params?.cardId} />;
}
