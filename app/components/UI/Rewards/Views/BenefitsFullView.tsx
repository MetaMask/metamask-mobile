import { Text, TextVariant } from '@metamask/design-system-react-native';
import React, { useState } from 'react';
import useTrackRewardsPageView from '../hooks/useTrackRewardsPageView';
import { strings } from '../../../../../locales/i18n';
import { REWARDS_VIEW_SELECTORS } from './RewardsView.constants.ts';
import { useSelector } from 'react-redux';
import { View, FlatList, ListRenderItem, RefreshControl } from 'react-native';

import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { selectBenefits } from '../../../../reducers/rewards/selectors.ts';
import { useBenefits } from '../hooks/useBenefits.ts';
import { SubscriptionBenefitDto } from '../../../../core/Engine/controllers/rewards-controller/types.ts';
import BenefitCard from '../components/Benefits/BenefitCard.tsx';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import ErrorBoundary from '../../../Views/ErrorBoundary';
import TheMiracleFooter from '../components/Benefits/TheMiracleFooter.tsx';
import BenefitEmptyList from '../components/Benefits/BenefitEmptyList.tsx';
import HeaderStandardGlass from '../../../../component-library/components-temp/HeaderStandardGlass';
import { selectGlassHeadersEnabled } from '../../../../selectors/featureFlagController/glassHeaders';

const BenefitsFullView = () => {
  const { bottom: bottomInset } = useSafeAreaInsets();
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const tw = useTailwind();
  const navigation = useNavigation<AppNavigationProp>();

  useTrackRewardsPageView({ page_type: 'benefits' });

  const benefits = useSelector(selectBenefits);
  const [refreshing, setRefreshing] = useState(false);

  const { getAllBenefits } = useBenefits();

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await getAllBenefits();
    } finally {
      setRefreshing(false);
    }
  };

  const hasBenefits = benefits.length > 0;

  const renderBenefitItem: ListRenderItem<SubscriptionBenefitDto> = ({
    item,
  }) => <BenefitCard benefit={item} />;

  const renderListFooter = hasBenefits ? <TheMiracleFooter /> : undefined;

  const renderListHeader = hasBenefits ? (
    <Text twClassName="py-3" variant={TextVariant.HeadingMd}>
      {strings('rewards.benefits.list_header')}
    </Text>
  ) : undefined;

  return (
    <ErrorBoundary navigation={navigation} view="BenefitsFullView">
      <View
        style={tw.style('flex-1 bg-default')}
        testID={REWARDS_VIEW_SELECTORS.LIST_BENEFIT_VIEW}
      >
        <HeaderStandardGlass
          isGlass={isGlassHeader}
          isFloating={false}
          title={strings('rewards.benefits.title')}
          onBack={() => navigation.goBack()}
          backButtonProps={{ testID: 'header-back-button' }}
          includesTopInset
        />
        <FlatList
          data={benefits}
          renderItem={renderBenefitItem}
          keyExtractor={(item) => item.id.toString()}
          ListFooterComponent={renderListFooter}
          ListEmptyComponent={<BenefitEmptyList />}
          ListHeaderComponent={renderListHeader}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
          }
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            tw.style('px-4 gap-3 pb-4'),
            { paddingBottom: bottomInset + 16 },
          ]}
          style={tw.style('flex-1')}
        />
      </View>
    </ErrorBoundary>
  );
};
export default BenefitsFullView;
