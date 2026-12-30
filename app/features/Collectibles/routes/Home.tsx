import React from 'react';
import {
  useNavigation,
  useRoute,
  type RouteProp,
} from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { View } from '#app/components/UI/primitives/View';
import { HomeView } from '../views/HomeView';
import {
  collectiblesRoutes,
  type CollectiblesStackParamList,
} from '#app/features/Collectibles/navigation';

export function CollectiblesHomeScreen() {
  const navigation =
    useNavigation<
      NativeStackNavigationProp<
        CollectiblesStackParamList,
        typeof collectiblesRoutes.home
      >
    >();
  const { params } =
    useRoute<
      RouteProp<CollectiblesStackParamList, typeof collectiblesRoutes.home>
    >();

  return (
    <View className="flex-1 bg-default">
      <HomeView
        tab={params?.tab}
        onTabChange={(tab) => navigation.setParams({ tab })}
      />
    </View>
  );
}
