import { OPTIN_META_METRICS_UI_SEEN } from '../../constants/storage';
import Routes from '../../constants/navigation/Routes';
import { analytics } from '../../util/analytics/analytics';
import StorageWrapper from '../../store/storage-wrapper';
import { navigateToPostUnlockHome } from '../DeeplinkManager/utils/startupDeeplinkNavigation';
import NavigationService from '../NavigationService';
import { cancelDeeplinkNavigatedTrace } from '../Performance/DeeplinkPerformance';
import { cancelHomepageReadyTrace } from '../Performance/HomepageReady';
import {
  clearUnlockAppStartType,
  getUnlockAppStartType,
  resumeUnlockDeeplinkNavigatedAfterOptIn,
} from '../Performance/unlockTraces';

/**
 * After unlock / rehydration: opt-in metrics if unseen and analytics off, else home.
 * Shared by {@link Authentication.unlockWallet} and {@link completeRehydration}.
 */
export const navigateHomeOrOptInMetrics = async (): Promise<void> => {
  const isMetricsEnabled = analytics.isEnabled();
  const isOptinMetaMetricsUISeen = await StorageWrapper.getItem(
    OPTIN_META_METRICS_UI_SEEN,
  );
  if (!isOptinMetaMetricsUISeen && !isMetricsEnabled) {
    const deeplinkAppStartType = getUnlockAppStartType();
    cancelDeeplinkNavigatedTrace({ reason: 'metrics_opt_in' });
    // Unlock / rehydration start Homepage Ready via startUnlockTraces.
    cancelHomepageReadyTrace({ reason: 'metrics_opt_in' });
    clearUnlockAppStartType();

    NavigationService.navigation?.reset({
      routes: [
        {
          name: Routes.ONBOARDING.ROOT_NAV,
          params: {
            screen: Routes.ONBOARDING.NAV,
            params: {
              screen: Routes.ONBOARDING.OPTIN_METRICS,
              params: {
                onContinue: async () => {
                  resumeUnlockDeeplinkNavigatedAfterOptIn({
                    appStartType: deeplinkAppStartType,
                  });
                  await navigateToPostUnlockHome();
                },
              },
            },
          },
        },
      ],
    });
    return;
  }

  await navigateToPostUnlockHome();
};
