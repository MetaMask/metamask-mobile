import React, { useEffect } from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { slideFromRightNativeOptions } from '#app/constants/navigation/clearStackNavigatorOptions';
import {
  collectiblesRoutes,
  type CollectiblesStackParamList,
} from '#app/features/Collectibles/routeNames';
import { CollectiblesHomeScreen } from '#app/features/Collectibles/routes/CollectiblesHomeScreen';
import { CollectibleCard } from '#app/features/Collectibles/routes/CollectibleCard';
import { CardDetailsScreen } from '#app/features/Collectibles/routes/CardDetails';
import { PackDetail } from '#app/features/Collectibles/routes/PackDetail';
import { registerCollectiblesDevMenu } from '#app/features/Collectibles/utils/devMenu';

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
