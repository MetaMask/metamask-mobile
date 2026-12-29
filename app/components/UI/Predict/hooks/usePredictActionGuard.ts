import { toast, ToastSeverity } from '@metamask/design-system-react-native';
import { useCallback, useRef } from 'react';
import { strings } from '../../../../../locales/i18n';
import Routes from '../../../../constants/navigation/Routes';
import Engine from '../../../../core/Engine';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import Logger from '../../../../util/Logger';
import { PREDICT_CONSTANTS } from '../constants/errors';
import type { PredictEligibility } from '../types';
import { ensureError } from '../utils/predictErrorHandler';
import { usePredictEligibility } from './usePredictEligibility';

interface UsePredictActionGuardOptions {
  navigation: AppNavigationProp;
}

interface ExecuteGuardedActionOptions {
  attemptedAction?: string;
}

interface UsePredictActionGuardResult {
  executeGuardedAction: (
    action: () => void | Promise<void>,
    options?: ExecuteGuardedActionOptions,
  ) => void | Promise<void>;
  isEligible: boolean;
}

export const usePredictActionGuard = ({
  navigation,
}: UsePredictActionGuardOptions): UsePredictActionGuardResult => {
  const { isEligible, isIneligible, country, refreshEligibility } =
    usePredictEligibility();
  const retryInFlightRef = useRef(false);
  const retryGuardedActionRef = useRef<
    (
      action: () => void | Promise<void>,
      attemptedAction?: string,
    ) => Promise<void>
  >(async () => undefined);

  const handleIneligible = useCallback(
    (attemptedAction?: string) => {
      if (attemptedAction) {
        Engine.context.PredictController.trackGeoBlockTriggered({
          attemptedAction,
        });
      }

      navigation.navigate(Routes.PREDICT.MODALS.ROOT, {
        screen: Routes.PREDICT.MODALS.UNAVAILABLE,
      });
    },
    [navigation],
  );

  const showConnectionErrorToast = useCallback(
    (action: () => void | Promise<void>, attemptedAction?: string) => {
      toast({
        title: strings('predict.error.title'),
        description: strings('predict.error.description'),
        severity: ToastSeverity.Danger,
        hasNoTimeout: true,
        showCloseButton: false,
        actionButtonLabel: strings('predict.error.retry'),
        actionButtonOnPress: () => {
          retryGuardedActionRef
            .current(action, attemptedAction)
            .catch((error: unknown) => {
              Logger.error(ensureError(error), {
                tags: {
                  feature: PREDICT_CONSTANTS.FEATURE_NAME,
                  component: 'usePredictActionGuard',
                },
                context: {
                  name: 'usePredictActionGuard',
                  data: {
                    method: 'retryGuardedAction',
                    action: attemptedAction,
                  },
                },
              });
            });
        },
      });
    },
    [],
  );

  const applyEligibilityResult = useCallback(
    async (
      result: PredictEligibility,
      action: () => void | Promise<void>,
      attemptedAction?: string,
    ) => {
      // The connection toast is persistent (hasNoTimeout), so a definitive
      // retry result must dismiss it before the action runs or the regional
      // sheet opens. An unavailable result re-shows it instead.
      if (result.status === 'eligible') {
        toast.dismiss();
        await action();
        return;
      }
      if (result.status === 'ineligible') {
        toast.dismiss();
        handleIneligible(attemptedAction);
        return;
      }
      showConnectionErrorToast(action, attemptedAction);
    },
    [handleIneligible, showConnectionErrorToast],
  );

  const retryGuardedAction = useCallback(
    async (action: () => void | Promise<void>, attemptedAction?: string) => {
      if (retryInFlightRef.current) {
        return;
      }
      retryInFlightRef.current = true;
      try {
        const result = await refreshEligibility();
        await applyEligibilityResult(result, action, attemptedAction);
      } finally {
        retryInFlightRef.current = false;
      }
    },
    [applyEligibilityResult, refreshEligibility],
  );
  retryGuardedActionRef.current = retryGuardedAction;

  const executeGuardedAction = useCallback(
    (
      action: () => void | Promise<void>,
      options: ExecuteGuardedActionOptions = {},
    ) => {
      const { attemptedAction } = options;

      if (isEligible) {
        return action();
      }

      if (isIneligible) {
        // An edge block settles as `ineligible` with `country: 'UNKNOWN'`.
        // Re-check on action so leaving the region (VPN off, travel) recovers
        // without waiting for the latch to expire or app foregrounding.
        if (country === 'UNKNOWN') {
          return retryGuardedAction(action, attemptedAction);
        }
        handleIneligible(attemptedAction);
        return;
      }

      showConnectionErrorToast(action, attemptedAction);
    },
    [
      country,
      handleIneligible,
      isEligible,
      isIneligible,
      retryGuardedAction,
      showConnectionErrorToast,
    ],
  );

  return {
    executeGuardedAction,
    isEligible,
  };
};
