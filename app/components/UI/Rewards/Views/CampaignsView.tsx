import React from 'react';
import { View } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { useNavigation } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import useTrackRewardsPageView from '../hooks/useTrackRewardsPageView';
import { useRewardsCampaignOutcomeToasts } from '../hooks/useRewardsCampaignOutcomeToasts';
import ErrorBoundary from '../../../Views/ErrorBoundary';
import { REWARDS_VIEW_SELECTORS } from './RewardsView.constants';
import CampaignsList from '../components/Campaigns/CampaignsList';
import { strings } from '../../../../../locales/i18n';
import HeaderStandardGlass from '../../../../component-library/components-temp/HeaderStandardGlass';
import { selectGlassHeadersEnabled } from '../../../../selectors/featureFlagController/glassHeaders';

/**
 * CampaignsView displays all campaigns organized by status:
 * - Active
 * - Upcoming
 * - Previous (complete)
 */
const CampaignsView: React.FC = () => {
  const { bottom: bottomInset } = useSafeAreaInsets();
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const tw = useTailwind();
  const navigation = useNavigation<AppNavigationProp>();

  useTrackRewardsPageView({ page_type: 'campaigns_overview' });
  useRewardsCampaignOutcomeToasts();

  return (
    <ErrorBoundary navigation={navigation} view="CampaignsView">
      <View
        style={tw.style('flex-1 bg-default')}
        testID={REWARDS_VIEW_SELECTORS.CAMPAIGNS_VIEW}
      >
        <HeaderStandardGlass
          isGlass={isGlassHeader}
          isFloating={false}
          title={strings('rewards.campaigns_view.title')}
          onBack={() => navigation.goBack()}
          backButtonProps={{ testID: 'header-back-button' }}
          includesTopInset
        />
        <ScrollView
          contentContainerStyle={[
            tw.style('flex-grow px-4 pt-4'),
            { paddingBottom: bottomInset + 16 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <CampaignsList />
        </ScrollView>
      </View>
    </ErrorBoundary>
  );
};

export default CampaignsView;
