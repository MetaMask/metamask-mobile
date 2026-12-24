import React, { useState } from 'react';
import { ScrollView } from 'react-native';
import { useSelector } from 'react-redux';
import { strings } from '../../../../../locales/i18n';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import NetworkDetailsCheckSettings from '../../Settings/NetworkDetailsCheckSettings';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import MetaMetricsAndDataCollectionSection from '../../Settings/SecuritySettings/Sections/MetaMetricsAndDataCollectionSection/MetaMetricsAndDataCollectionSection';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import DeleteMetaMetricsData from '../../Settings/SecuritySettings/Sections/DeleteMetaMetricsData';
import { selectSeedlessOnboardingLoginFlow } from '../../../../selectors/seedlessOnboardingController';
import { useAnalytics } from '../../../hooks/useAnalytics/useAnalytics';
import { SEEDLESS_ONBOARDING_ENABLED } from '../../../../core/OAuthService/OAuthLoginHandlers/constants';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import HeaderStandardGlass from '../../../../component-library/components-temp/HeaderStandardGlass';
import {
  useSafeAreaInsets,
  SafeAreaView,
} from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import { selectMobileUxBftcConsolidationFlagEnabled } from '../../../../selectors/featureFlagController/basicFunctionalityConsolidation';

const SecuritySettings = () => {
  const { bottom: bottomInset } = useSafeAreaInsets();
  const tw = useTailwind();
  const [headerInset, setHeaderInset] = useState(0);
  const { isEnabled } = useAnalytics();
  const analyticsEnabled = isEnabled();
  const navigation = useNavigation<AppNavigationProp>();
  const isSocialLogin = useSelector(selectSeedlessOnboardingLoginFlow);
  const isBasicFunctionalityConsolidationEnabled = useSelector(
    selectMobileUxBftcConsolidationFlagEnabled,
  );

  const shouldShowSocialLoginFeatures =
    SEEDLESS_ONBOARDING_ENABLED && isSocialLogin;

  return (
    <SafeAreaView
      edges={['left', 'right']}
      style={tw.style('flex-1 bg-default')}
    >
      <HeaderStandardGlass
        isFloating={false}
        isNativeHeaderEnabled
        onNativeHeaderInset={setHeaderInset}
        includesTopInset
        title={strings('default_settings.drawer_security_title')}
        onBack={() => navigation.goBack()}
      />
      <ScrollView
        style={tw.style('flex-1 pt-4 px-4')}
        contentContainerStyle={[
          { paddingTop: headerInset },
          { paddingBottom: bottomInset },
        ]}
      >
        {!isBasicFunctionalityConsolidationEnabled && (
          <NetworkDetailsCheckSettings />
        )}
        {shouldShowSocialLoginFeatures && (
          <>
            <MetaMetricsAndDataCollectionSection
              hideMarketingSection
              analyticsLocation="onboarding_default_settings"
            />
            <DeleteMetaMetricsData metricsOptin={analyticsEnabled} />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

export default SecuritySettings;
