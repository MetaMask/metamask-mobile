import React from 'react';
import { useRoute, type RouteProp } from '@react-navigation/native';
import { PackDetailView } from '#app/features/Collectibles/views/PackDetailView';
import {
  collectiblesRoutes,
  type CollectiblesStackParamList,
} from '#app/features/Collectibles/navigation';

export function PackDetail() {
  const { params } =
    useRoute<
      RouteProp<
        CollectiblesStackParamList,
        typeof collectiblesRoutes.packDetail
      >
    >();

  return <PackDetailView packType={params.packType} />;
}
