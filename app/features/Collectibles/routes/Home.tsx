import React from 'react';
import {
  useNavigation,
  useRoute,
  type RouteProp,
} from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  HeaderStandard,
  Icon,
  IconName,
  IconSize,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../locales/i18n';
import { View } from '#app/components/UI/primitives/View';
import { HomeView } from '../views/HomeView';
import {
  collectiblesRoutes,
  type CollectiblesStackParamList,
} from '#app/features/Collectibles/navigation';
import { collectiblesTestIds } from '../Collectibles.testIds';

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
    <View className="flex-1 bg-default" testID={collectiblesTestIds.landing}>
      <HeaderStandard
        title={strings('collectibles.title')}
        backButtonProps={{ testID: collectiblesTestIds.homeBackButton }}
        onBack={() => navigation.goBack()}
        includesTopInset
        endAccessory={
          params?.tab === 'collection' ? (
            <Icon
              name={IconName.Clock}
              size={IconSize.Lg}
              accessibilityLabel={strings('collectibles.history')}
              testID={collectiblesTestIds.historyIcon}
            />
          ) : undefined
        }
      />
      <HomeView
        tab={params?.tab}
        onTabChange={(tab) => navigation.setParams({ tab })}
      />
    </View>
  );
}
