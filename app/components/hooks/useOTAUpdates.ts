import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { checkForUpdateAsync, fetchUpdateAsync } from 'expo-updates';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../core/NavigationService/types';
import Logger from '../../util/Logger';
import { rethrowDeferredError } from '../../util/rethrowDeferredError';
import { createOTAUpdatesModalNavDetails } from '../UI/OTAUpdatesModal/OTAUpdatesModal';
import { selectOtaUpdatesEnabledFlag } from '../../selectors/featureFlagController/otaUpdates';
import { selectCompletedOnboarding } from '../../selectors/onboarding';
import { navigateWithDetails } from '../../util/navigation/navUtils';
import Routes from '../../constants/navigation/Routes';

interface FocusableNavigationState {
  index?: number;
  routes: readonly { name: string; state?: FocusableNavigationState }[];
}

const isHomeFocused = (
  state: FocusableNavigationState | undefined,
): boolean => {
  const route = state?.routes[state.index ?? state.routes.length - 1];
  if (!route) {
    return false;
  }
  return (
    route.name === Routes.ONBOARDING.HOME_NAV || isHomeFocused(route.state)
  );
};

/**
 * Hook to manage OTA updates based on a feature flag.
 *
 * Behavior:
 * - Runs once when the app initially opens.
 * - If the `otaUpdatesEnabled` flag is on and the app is not in development, checks for an OTA update via `checkForUpdateAsync`.
 * - When a new OTA update is downloaded (`fetchUpdateAsync().isNew === true`):
 * - If the user has not completed onboarding (e.g. fresh install, onboarding screen): the update is already fetched and will apply silently on next app launch (no reload, no modal).
 * - If the user has completed onboarding: navigates to the `OTAUpdatesModal` bottom sheet once Home is on the focused route path; the modal calls `reloadAsync` when the user confirms.
 * - If no update is available or the fetched update is not new, logs and continues with the current version without blocking startup.
 */
export const useOTAUpdates = () => {
  const otaUpdatesEnabled = useSelector(selectOtaUpdatesEnabledFlag);
  const completedOnboarding = useSelector(selectCompletedOnboarding);
  const navigation = useNavigation<AppNavigationProp>();
  const [isUpdateReady, setIsUpdateReady] = useState(false);

  // Unlock ends with `navigation.reset` to Home, which drops any modal pushed
  // while Login or the fox loader was focused, so wait for Home to be focused.
  useEffect(() => {
    if (!isUpdateReady) {
      return;
    }

    const showModalWhenHomeIsFocused = () => {
      if (!isHomeFocused(navigation.getState())) {
        return;
      }
      setIsUpdateReady(false);
      navigateWithDetails(navigation, createOTAUpdatesModalNavDetails());
    };

    showModalWhenHomeIsFocused();
    return navigation.addListener('state', showModalWhenHomeIsFocused);
  }, [isUpdateReady, navigation]);

  useEffect(() => {
    const hadCompletedOnboarding = completedOnboarding;

    const checkForUpdates = async () => {
      if (!otaUpdatesEnabled || __DEV__) {
        return;
      }

      try {
        const update = await checkForUpdateAsync();

        if (update.isAvailable) {
          const fetchResult = await fetchUpdateAsync();

          if (fetchResult.isNew) {
            setImmediate(() => {
              try {
                if (hadCompletedOnboarding) {
                  setIsUpdateReady(true);
                } else {
                  Logger.log(
                    'OTA Updates: New update available on onboarding, will apply on next launch',
                  );
                }
              } catch (error) {
                rethrowDeferredError(error);
              }
            });
          } else {
            Logger.log('OTA Updates: Update fetched but not new');
          }
        } else {
          Logger.log('OTA Updates: No updates available');
        }
      } catch (error) {
        Logger.error(
          error as Error,
          'OTA Updates: Error checking for updates, continuing with current version',
        );
      }
    };

    checkForUpdates();
    // Intentionally omit completedOnboarding: we use its value at check start time
    // so that finishing onboarding in the same session does not re-run the check
    // and show the modal (update stays deferred to next launch).
    // (exhaustive-deps disabled for this file via .eslintrc.js override.)
  }, [navigation, otaUpdatesEnabled]);
};
