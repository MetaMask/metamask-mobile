import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { slideFromRightNativeOptions } from '#app/constants/navigation/clearStackNavigatorOptions';
import {
  collectiblesRoutes,
  type CollectiblesStackParamList,
} from '#app/features/Collectibles/navigation';
import { CollectiblesHomeScreen } from './Home';
import { Reveal } from './Reveal';
import { CardDetail } from './CardDetail';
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
        name={collectiblesRoutes.reveal}
        component={Reveal}
        options={slideFromRightNativeOptions}
      />
      <Stack.Screen
        name={collectiblesRoutes.cardDetail}
        component={CardDetail}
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
