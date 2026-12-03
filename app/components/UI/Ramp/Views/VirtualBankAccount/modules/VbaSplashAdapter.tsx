import React, { useCallback, useEffect } from 'react';
import { useDispatch } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../../core/NavigationService/types';
import { setVbaSplashSeen } from '../../../../../../actions/user';
import VbaSplash from '../VbaSplash';
import { openAsOnlyOnboardingRoute } from '../hooks/useVbaOnboardingRouting';
import { VbaOnboardingRoutes } from '../routes';
import { endVbaCufJourney } from '../vbaCufTrace';
import { VBA_CUF_END_REASON } from '../vbaCufTags';

/**
 * `VbaSplash` as an onboarding route. Used when onboarding opens without the
 * loading screen, for example from the Money home card, which resolves status
 * in place and only then navigates.
 */
const VbaSplashAdapter = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const dispatch = useDispatch();

  // Shown once: marked seen when the splash first appears.
  useEffect(() => {
    dispatch(setVbaSplashSeen(true));
  }, [dispatch]);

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
