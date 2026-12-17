import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { slideFromRightNativeOptions } from '../../../../constants/navigation/clearStackNavigatorOptions';
import {
  collectiblesRoutes,
  type CollectiblesStackParamList,
} from '../routeNames';
import { CollectiblesHomeScreen } from './CollectiblesHomeScreen';
import { CollectibleCard } from './CollectibleCard';
import { CardDetailsScreen } from './CardDetails';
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
        name={collectiblesRoutes.card}
        component={CollectibleCard}
        options={slideFromRightNativeOptions}
      />
      <Stack.Screen
        name={collectiblesRoutes.cardDetails}
        component={CardDetailsScreen}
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
