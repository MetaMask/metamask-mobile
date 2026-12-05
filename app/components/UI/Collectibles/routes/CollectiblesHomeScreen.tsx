import React from 'react';
import {
  useNavigation,
  useRoute,
  type RouteProp,
} from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import HeaderStandardGlass from '../../../../component-library/components-temp/HeaderStandardGlass';
import { useHeaderGlassInset } from '../../../../component-library/components-temp/HeaderGlass';
import { strings } from '../../../../../locales/i18n';
import { View } from '../../primitives/View';
import { HomeView } from '../views/HomeView';
import {
  collectiblesRoutes,
  type CollectiblesStackParamList,
} from '../routeNames';
import { collectiblesTestIds } from '../Collectibles.testIds';

export function CollectiblesHomeScreen() {
  const navigation = useNavigation();
  const { params } =
    useRoute<
      RouteProp<CollectiblesStackParamList, typeof collectiblesRoutes.home>
    >();

  const { top } = useSafeAreaInsets();
  const { inset, onLayout } = useHeaderGlassInset(true, top);

  return (
    <View className="flex-1 bg-default" testID={collectiblesTestIds.landing}>
      <HeaderStandardGlass
        title={strings('collectibles.title')}
        backButtonProps={{ testID: collectiblesTestIds.homeBackButton }}
        onBack={() => navigation.goBack()}
        includesTopInset
        onLayout={onLayout}
      />
      <View className="flex-1" style={{ paddingTop: inset }}>
        <HomeView initialTab={params?.tab} />
      </View>
    </View>
  );
}
