import React, { useState } from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import KycEmailAdapter from '../../../KYC/Views/EmailAdapter';
import {
  VbaAccountProvisioningErrorAdapter,
  VbaErrorAdapter,
  VbaIdentityVerificationAdapter,
  VbaIdentityVerifiedAdapter,
  VbaKycPendingAdapter,
  VbaKycRejectedAdapter,
} from './modules/VbaStatusAdapters';
import VbaAccountCreateErrorAdapter from './modules/AccountCreateErrorAdapter';
import VbaVendorTermsAdapter from './modules/VbaVendorTermsAdapter';
import VbaSplashAdapter from './modules/VbaSplashAdapter';
import VbaOnboardingLoading from './VbaOnboardingLoading';
import VbaChooseCurrency from './VbaChooseCurrency';
import {
  VbaOnboardingRoutes,
  type VbaOnboardingParamList,
  type VbaOnboardingRootParams,
} from './routes';
import { useFocusMoneyTabBelow } from './hooks/useFocusMoneyTabBelow';
import { withScreenPerformance } from '../../../../../hooks/useScreenPerformance';
import {
  VBA_SCREEN_CONTENT_STATE,
  VBA_SCREEN_ID,
  VBA_SCREEN_PERFORMANCE_CONFIG,
} from './vbaScreenPerformance';

const Stack = createNativeStackNavigator<VbaOnboardingParamList>();

const InstrumentedSplash = withScreenPerformance(
  VbaSplashAdapter,
  VBA_SCREEN_PERFORMANCE_CONFIG,
  VBA_SCREEN_ID.SPLASH,
);
const InstrumentedLoading = withScreenPerformance(
  VbaOnboardingLoading,
  VBA_SCREEN_PERFORMANCE_CONFIG,
  VBA_SCREEN_ID.ONBOARDING_LOADING,
);
const InstrumentedEmail = withScreenPerformance(
  KycEmailAdapter,
  VBA_SCREEN_PERFORMANCE_CONFIG,
  VBA_SCREEN_ID.EMAIL_VERIFICATION,
);
const InstrumentedKycPending = withScreenPerformance(
  VbaKycPendingAdapter,
  VBA_SCREEN_PERFORMANCE_CONFIG,
  VBA_SCREEN_ID.KYC_PENDING,
);
const InstrumentedIdentityVerified = withScreenPerformance(
  VbaIdentityVerifiedAdapter,
  VBA_SCREEN_PERFORMANCE_CONFIG,
  VBA_SCREEN_ID.IDENTITY_VERIFIED,
);
const InstrumentedChooseCurrency = withScreenPerformance(
  VbaChooseCurrency,
  VBA_SCREEN_PERFORMANCE_CONFIG,
  VBA_SCREEN_ID.CHOOSE_CURRENCY,
);
const InstrumentedKycRejected = withScreenPerformance(
  VbaKycRejectedAdapter,
  VBA_SCREEN_PERFORMANCE_CONFIG,
  VBA_SCREEN_ID.KYC_REJECTED,
);
const InstrumentedAccountProvisioningError = withScreenPerformance(
  VbaAccountProvisioningErrorAdapter,
  VBA_SCREEN_PERFORMANCE_CONFIG,
  VBA_SCREEN_ID.ACCOUNT_PROVISIONING_ERROR,
  VBA_SCREEN_CONTENT_STATE.ERROR,
);
const InstrumentedOnboardingError = withScreenPerformance(
  VbaErrorAdapter,
  VBA_SCREEN_PERFORMANCE_CONFIG,
  VBA_SCREEN_ID.ONBOARDING_ERROR,
  VBA_SCREEN_CONTENT_STATE.ERROR,
);

const VbaOnboardingStack = () => (
  <Stack.Navigator
    initialRouteName={VbaOnboardingRoutes.LOADING}
    screenOptions={{ headerShown: false, animation: 'none' }}
  >
    <Stack.Screen
      name={VbaOnboardingRoutes.SPLASH}
      component={InstrumentedSplash}
    />
    <Stack.Screen
      name={VbaOnboardingRoutes.VENDOR_TERMS}
      component={VbaVendorTermsAdapter}
    />
    <Stack.Screen
      name={VbaOnboardingRoutes.LOADING}
      component={InstrumentedLoading}
    />
    <Stack.Screen
      name={VbaOnboardingRoutes.EMAIL}
      component={InstrumentedEmail}
    />
    <Stack.Screen
      name={VbaOnboardingRoutes.IDENTITY_VERIFICATION}
      component={VbaIdentityVerificationAdapter}
    />
    <Stack.Screen
      name={VbaOnboardingRoutes.KYC_PENDING}
      component={InstrumentedKycPending}
    />
    <Stack.Screen
      name={VbaOnboardingRoutes.IDENTITY_VERIFIED}
      component={InstrumentedIdentityVerified}
    />
    <Stack.Screen
      name={VbaOnboardingRoutes.CHOOSE_CURRENCY}
      component={InstrumentedChooseCurrency}
    />
    <Stack.Screen
      name={VbaOnboardingRoutes.KYC_REJECTED}
      component={InstrumentedKycRejected}
    />
    <Stack.Screen
      name={VbaOnboardingRoutes.ACCOUNT_PROVISIONING_ERROR}
      component={InstrumentedAccountProvisioningError}
    />
    <Stack.Screen
      name={VbaOnboardingRoutes.ACCOUNT_CREATE_ERROR}
      component={VbaAccountCreateErrorAdapter}
    />
    <Stack.Screen
      name={VbaOnboardingRoutes.ERROR}
      component={InstrumentedOnboardingError}
    />
  </Stack.Navigator>
);

const FocusMoneyTabBelow = () => {
  useFocusMoneyTabBelow();
  return null;
};

interface VbaOnboardingNavigatorProps {
  route?: { params?: VbaOnboardingRootParams };
}

const VbaOnboardingNavigator = ({ route }: VbaOnboardingNavigatorProps) => {
  // Read once on open, so a later reset of this route cannot drop the request.
  const [focusMoneyTabBelow] = useState(
    Boolean(route?.params?.focusMoneyTabBelow),
  );

  return (
    <>
      {focusMoneyTabBelow ? <FocusMoneyTabBelow /> : null}
      <VbaOnboardingStack />
    </>
  );
};

export default VbaOnboardingNavigator;
