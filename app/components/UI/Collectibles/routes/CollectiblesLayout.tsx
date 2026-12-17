import React, { useEffect } from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { slideFromRightNativeOptions } from '../../../../constants/navigation/clearStackNavigatorOptions';
import {
  collectiblesRoutes,
  type CollectiblesStackParamList,
} from '../routeNames';
import { CollectiblesHomeScreen } from './CollectiblesHomeScreen';
import { CollectibleCard } from './CollectibleCard';
import { PackDetail } from './PackDetail';
import { registerCollectiblesDevMenu } from '#app/components/UI/Collectibles/utils/devMenu';

const Stack = createNativeStackNavigator<CollectiblesStackParamList>();

export function CollectiblesLayout() {
  useEffect(() => {
    if (__DEV__) {
      registerCollectiblesDevMenu();
    }
  }, []);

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
        name={collectiblesRoutes.packDetail}
        component={PackDetail}
        options={slideFromRightNativeOptions}
      />
    </Stack.Navigator>
  );
}
