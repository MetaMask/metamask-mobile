import React, { useCallback } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../../core/NavigationService/types';
import VbaSplash from '../VbaSplash';
import { openAsOnlyOnboardingRoute } from '../hooks/useVbaOnboardingRouting';
import { VbaOnboardingRoutes } from '../routes';
import { endVbaCufJourney } from '../vbaCufTrace';
import { VBA_CUF_END_REASON } from '../vbaCufTags';

/**
 * `VbaSplash` as an onboarding route. Used when
 * `navigateToVbaOnboardingDestination` routes to `vendorTerms` while
 * `shouldShowVbaSplash()` is still true. Cold entry via `openVbaEntry` (and
 * the `get_started` Money home card) renders `VbaSplash` inside
 * `VbaOnboardingLoading` instead.
 */
const VbaSplashAdapter = (): React.JSX.Element => {
  const navigation = useNavigation<AppNavigationProp>();

  const handleGetStarted = useCallback(() => {
    openAsOnlyOnboardingRoute(navigation, VbaOnboardingRoutes.VENDOR_TERMS);
  }, [navigation]);

  const handleNotNow = useCallback(() => {
    endVbaCufJourney(false, VBA_CUF_END_REASON.BAILED);
    navigation.goBack();
  }, [navigation]);

  return <VbaSplash onGetStarted={handleGetStarted} onNotNow={handleNotNow} />;
};

export default VbaSplashAdapter;
