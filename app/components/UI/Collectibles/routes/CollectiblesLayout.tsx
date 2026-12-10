import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import {
  slideFromRightNativeOptions,
  transparentModalStackOptions,
} from '../../../../constants/navigation/clearStackNavigatorOptions';
import {
  collectiblesRoutes,
  type CollectiblesStackParamList,
} from '../routeNames';
import { CollectiblesHomeScreen } from './CollectiblesHomeScreen';
import { BuySheet } from './BuySheet';
import { RevealedCard } from './RevealedCard';
import { SoldCard } from './SoldCard';
import { PackDetail } from './PackDetail';

const Stack = createNativeStackNavigator<CollectiblesStackParamList>();

export function CollectiblesLayout() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen
        name={collectiblesRoutes.home}
        component={CollectiblesHomeScreen}
      />
      <Stack.Screen
        name={collectiblesRoutes.buySheet}
        component={BuySheet}
        options={transparentModalStackOptions}
      />
      <Stack.Screen
        name={collectiblesRoutes.revealedCard}
        component={RevealedCard}
        options={slideFromRightNativeOptions}
      />
      <Stack.Screen
        name={collectiblesRoutes.soldCard}
        component={SoldCard}
        options={slideFromRightNativeOptions}
      />
      <Stack.Screen
        name={collectiblesRoutes.packDetail}
        component={PackDetail}
        options={slideFromRightNativeOptions}
      />
    </Stack.Navigator>
  );
}
