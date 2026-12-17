import React from 'react';
import { useRoute, type RouteProp } from '@react-navigation/native';

import { strings } from '../../../../../locales/i18n';
import HeaderHubGlass from '../../../../component-library/components-temp/HeaderHubGlass';
import { useAccountGroupName } from '../../../hooks/multichainAccounts/useAccountGroupName';
import { useAccountName } from '../../../hooks/useAccountName';
import { View } from '../../primitives/View';
import { HomeView } from '../views/HomeView';
import {
  collectiblesRoutes,
  type CollectiblesStackParamList,
} from '../routeNames';
import { collectiblesTestIds } from '../Collectibles.testIds';

export function CollectiblesHomeScreen() {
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
      />
      <HomeView initialTab={params?.tab} />
    </View>
  );
}
