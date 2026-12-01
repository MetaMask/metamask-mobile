import React, { useEffect } from 'react';
import { ScrollView } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import { Box, Skeleton } from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  useSafeAreaInsets,
  SafeAreaView,
} from 'react-native-safe-area-context';
import { useSelector } from 'react-redux';
import { strings } from '../../../../../locales/i18n';
import {
  selectIsCurrentSubscriptionVipEnabled,
  selectRewardsSubscriptionId,
} from '../../../../selectors/rewards';
import { exitRewardsFlow } from '../utils';
import { selectVipProgramEnabled } from '../../../../selectors/featureFlagController/vipProgram';
import ErrorBoundary from '../../../Views/ErrorBoundary';
import useTrackRewardsPageView from '../hooks/useTrackRewardsPageView';
import { useVipDashboard } from '../hooks/useVipDashboard';
import RewardsErrorBanner from '../components/RewardsErrorBanner';
import ForcedDarkThemeProvider from '../components/ForcedDarkThemeProvider/ForcedDarkThemeProvider';
import VipTierRow from '../components/Vip/VipTierRow';
import HeaderStandardGlass from '../../../../component-library/components-temp/HeaderStandardGlass';
import { selectGlassHeadersEnabled } from '../../../../selectors/featureFlagController/glassHeaders';

export const REWARDS_VIP_TIERS_VIEW_TEST_IDS = {
  ROOT: 'rewards-vip-tiers-view',
  LIST: 'rewards-vip-tiers-list',
  SKELETON: 'rewards-vip-tiers-skeleton',
  ERROR: 'rewards-vip-tiers-error',
} as const;

const RewardsVipTiersViewContent: React.FC = () => {
  const { bottom: bottomInset } = useSafeAreaInsets();
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const tw = useTailwind();
  const navigation = useNavigation<AppNavigationProp>();
  const subscriptionId = useSelector(selectRewardsSubscriptionId);
  const isVipProgramEnabled = useSelector(selectVipProgramEnabled);
  const isVipEnabled = useSelector(selectIsCurrentSubscriptionVipEnabled);
  const canViewVip = Boolean(
    isVipProgramEnabled && subscriptionId && isVipEnabled,
  );

  const {
    dashboard,
    isLoading,
    hasError,
    hasAttemptedFetch,
    fetchVipDashboard,
  } = useVipDashboard();

  useTrackRewardsPageView({
    page_type: 'vip_tiers',
    enabled: canViewVip,
  });

  useEffect(() => {
    if (!canViewVip) {
      exitRewardsFlow(navigation);
    }
  }, [canViewVip, navigation]);

  if (!canViewVip) {
    return null;
  }

  const showSkeleton = (!hasAttemptedFetch || isLoading) && !dashboard;
  const showError = hasError && !dashboard;
  const tiers = dashboard?.tiers.filter((tier) => tier.tier > 0) ?? [];
  const nextTierId = dashboard?.nextTier?.id;

  return (
    <ErrorBoundary navigation={navigation} view="RewardsVipTiersView">
      <SafeAreaView
        edges={{ top: 'additive' }}
        style={tw.style('flex-1 bg-default')}
        testID={REWARDS_VIP_TIERS_VIEW_TEST_IDS.ROOT}
      >
        <HeaderStandardGlass
          isGlass={isGlassHeader}
          isFloating={false}
          title={strings('rewards.vip.tiers_title')}
          onBack={() => navigation.goBack()}
          backButtonProps={{ testID: 'header-back-button' }}
        />
        <ScrollView
          contentContainerStyle={[
            tw.style('py-4 gap-2 pb-8'),
            { paddingBottom: bottomInset + 32 },
          ]}
        >
          {showSkeleton ? (
            <Box
              twClassName="gap-2 px-4"
              testID={REWARDS_VIP_TIERS_VIEW_TEST_IDS.SKELETON}
            >
              {[0, 1, 2, 3, 4].map((i) => (
                <Skeleton key={i} style={tw.style('h-16 rounded-xl')} />
              ))}
            </Box>
          ) : showError ? (
            <Box twClassName="px-4">
              <RewardsErrorBanner
                title={strings('rewards.vip.error_title')}
                description={strings('rewards.vip.error_description')}
                onConfirm={fetchVipDashboard}
                confirmButtonLabel={strings('rewards.vip.retry_button')}
                testID={REWARDS_VIP_TIERS_VIEW_TEST_IDS.ERROR}
              />
            </Box>
          ) : dashboard ? (
            <Box
              twClassName="mx-4 rounded-2xl overflow-hidden bg-section"
              testID={REWARDS_VIP_TIERS_VIEW_TEST_IDS.LIST}
            >
              {tiers.map((tier) => (
                <VipTierRow
                  key={tier.id}
                  tier={tier}
                  localizedText={dashboard.localizedText}
                  isNext={tier.id === nextTierId}
                  isLast={tier.id === tiers[tiers.length - 1]?.id}
                />
              ))}
            </Box>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </ErrorBoundary>
  );
};

const RewardsVipTiersView: React.FC = () => (
  <ForcedDarkThemeProvider>
    <RewardsVipTiersViewContent />
  </ForcedDarkThemeProvider>
);

export default RewardsVipTiersView;
