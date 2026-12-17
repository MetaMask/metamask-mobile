import React from 'react';
import {
  useNavigation,
  useRoute,
  type RouteProp,
} from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Icon, IconName, IconSize } from '@metamask/design-system-react-native';
import { strings } from '../../../../locales/i18n';
import HeaderHubGlass from '#app/component-library/components-temp/HeaderHubGlass';
import { useAccountGroupName } from '#app/components/hooks/multichainAccounts/useAccountGroupName';
import { useAccountName } from '#app/components/hooks/useAccountName';
import { View } from '#app/components/UI/primitives/View';
import { HomeView } from '../views/HomeView';
import {
  collectiblesRoutes,
  type CollectiblesStackParamList,
} from '../routeNames';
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
  const accountName = useAccountName();
  const accountGroupName = useAccountGroupName();
  const displayName = accountGroupName ?? accountName;

  return (
    <View className="flex-1 bg-default" testID={collectiblesTestIds.landing}>
      <HeaderHubGlass
        title={strings('collectibles.title')}
        titleMode="always"
        leadingItem="avatar"
        leadingAccessibilityLabel={displayName}
        isFloating={false}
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
