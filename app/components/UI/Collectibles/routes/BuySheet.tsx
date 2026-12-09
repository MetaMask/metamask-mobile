import React from 'react';
import {
  useNavigation,
  useRoute,
  type RouteProp,
} from '@react-navigation/native';
import { BuySheetView } from '../views/BuySheetView';
import { usePackBuybackPercent } from '../hooks/usePackBuybackPercent';
import { collectiblesRoutes, type BuySheetParams } from '../routeNames';

export function BuySheet() {
  const navigation = useNavigation();
  const { packCode, name, priceUsd } =
    useRoute<
      RouteProp<
        Record<typeof collectiblesRoutes.buySheet, BuySheetParams>,
        typeof collectiblesRoutes.buySheet
      >
    >().params;
  const buybackPercent = usePackBuybackPercent(packCode);

  return (
    <BuySheetView
      name={name}
      priceUsd={priceUsd}
      buybackPercent={buybackPercent}
      onDismiss={() => navigation.goBack()}
    />
  );
}
