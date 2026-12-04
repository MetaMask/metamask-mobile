import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';

import { useSelector } from 'react-redux';
import Engine from '../../../../core/Engine';
import Logger from '../../../../util/Logger';
import { DevLogger } from '../../../../core/SDKConnect/utils/DevLogger';
import { ImpactMoment, playImpact } from '../../../../util/haptics';
import Routes from '../../../../constants/navigation/Routes';
import { selectPerpsEligibility } from '../selectors/perpsController';
import usePerpsToasts from './usePerpsToasts';
import { usePerpsTrading } from './usePerpsTrading';
import type {
  ConfirmationLaunchSource,
  ConfirmationLoader,
} from '../../../Views/confirmations/components/confirm/confirm-component';
import { useConfirmNavigation } from '../../../Views/confirmations/hooks/useConfirmNavigation';
import {
  PERPS_CONSTANTS,
  PERPS_EVENT_VALUE,
  PERPS_EVENT_PROPERTY,
} from '@metamask/perps-controller';
import { ensureError } from '../../../../util/errorUtils';
import { usePerpsEventTracking } from './usePerpsEventTracking';
import { MetaMetricsEvents } from '../../../../core/Analytics/MetaMetrics.events';
import { selectPayQuoteConfig } from '../../../../selectors/featureFlagController/confirmations';
import { RootState } from '../../../../reducers';
import { usePerpsWithdrawConfirmation } from './usePerpsWithdrawConfirmation';
import { isUserRejectedError } from '../utils/isUserRejectedError';
import { useComplianceGate } from '../../Compliance';
import { selectSelectedInternalAccountAddress } from '../../../../selectors/accountsController';
import {
  createDepositConfirmationGuard,
  createDepositPrepSession,
  type DepositConfirmationNavigation,
  type DepositPrepSession,
} from '../utils/depositConfirmationGuard';
import {
  usePerpsAccountSupport,
  type UsePerpsAccountSupportReturn,
} from './usePerpsAccountSupport';

export type PerpsHomeActionType = 'deposit' | 'withdraw';

export interface UsePerpsHomeActionsOptions {
  /** Screen presenting an unsupported-account explanation. */
  source?: string;
  /** Callback invoked when add funds succeeds */
  onAddFundsSuccess?: () => void;
  /** Callback invoked when withdraw succeeds */
  onWithdrawSuccess?: () => void;
  /** Callback invoked when an error occurs */
  onError?: (error: Error, action: PerpsHomeActionType) => void;
  /** Button location for tracking deposit entry point */
  buttonLocation?: string;
  /**
   * Skip the account-support prefetch. For callers whose actions never sign
   * (deposit-only sheets), where only the action-time check matters.
   */
  skipSupportPrefetch?: boolean;
  /**
   * Push the deposit confirmation on the current navigator instead of
   * re-targeting the Perps root. The adjust-margin sheet uses this so the
   * confirmation covers that sheet and dismissing it returns there.
   */
  openConfirmationInPlace?: boolean;
  /**
   * Runs immediately before the in-place confirmation is pushed, so the
   * caller can paint over the sheet it is leaving visible underneath.
   */
  onBeforeOpenConfirmation?: () => void;
}

export interface UsePerpsHomeActionsReturn {
  /** Whether user is eligible for perps trading */
  isEligible: boolean;
  /** Whether eligibility modal is visible */
  isEligibilityModalVisible: boolean;
  /** Content for the visible unsupported-account explanation, or null. */
  unsupportedContentKey: UsePerpsAccountSupportReturn['unsupportedContentKey'];
  /** Whether an action is currently processing */
  isProcessing: boolean;
  /** Last error that occurred */
  error: Error | null;
  /** Handler for add funds button */
  handleAddFunds: () => Promise<void>;
  /** Handler for withdraw button */
  handleWithdraw: () => Promise<void>;
  /**
   * Opens the geo-block eligibility modal and tracks the screen view
   * with the supplied analytics source.
   */
  showEligibilityModal: (source: string) => void;
  /** Close eligibility modal */
  closeEligibilityModal: () => void;
  /** Close unsupported-account modal */
  closeAccountUnsupportedModal: () => void;
  /** Check whether the active account can submit provider actions */
  checkAccountSupport: UsePerpsAccountSupportReturn['checkAccountSupport'];
}

/**
 * Hook for managing Perps home screen action business logic
 *
 * Handles:
 * - Eligibility checks and modal display
 * - Network validation (Arbitrum)
 * - Add funds flow: haptic + skeleton immediately, then fire-and-forget deposit prep
 * - Withdraw navigation
 * - Error handling with Sentry tracking
 * - Loading state management
 *
 * @param options - Configuration options for callbacks
 * @returns Home actions state and handlers
 */
export const usePerpsHomeActions = (
  options?: UsePerpsHomeActionsOptions,
): UsePerpsHomeActionsReturn => {
  const navigation = useNavigation<AppNavigationProp>();
  const isEligible = useSelector(selectPerpsEligibility);
  const selectedAddress = useSelector(selectSelectedInternalAccountAddress);
  const { depositWithConfirmation } = usePerpsTrading();
  const { navigateToConfirmation } = useConfirmNavigation();
  const perpsWithdrawConfig = useSelector((state: RootState) =>
    selectPayQuoteConfig(state, 'perpsWithdraw'),
  );
  const { withdrawWithConfirmation } = usePerpsWithdrawConfirmation();
  const { gate } = useComplianceGate(selectedAddress);
  const {
    unsupportedContentKey,
    readContextKey,
    checkAccountSupport,
    closeAccountUnsupportedModal,
  } = usePerpsAccountSupport(
    options?.source ?? PERPS_EVENT_VALUE.SOURCE.PERPS_HOME,
    undefined,
    { skipPrefetch: options?.skipSupportPrefetch },
  );
  const { showToast, PerpsToastOptions } = usePerpsToasts();

  const [isEligibilityModalVisible, setIsEligibilityModalVisible] =
    useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const { track } = usePerpsEventTracking();

  const {
    onAddFundsSuccess,
    onWithdrawSuccess,
    onError,
    buttonLocation,
    openConfirmationInPlace,
    onBeforeOpenConfirmation,
  } = options || {};
  const depositPrepSessionRef = useRef<DepositPrepSession | null>(null);
  // Blocks a second in-place push until this screen is focused again.
  // StackActions.push always adds a route, and dismissing the deposit only
  // goes back once.
  const inPlaceConfirmationOpenRef = useRef(false);
  const isWithdrawInFlightRef = useRef(false);

  useEffect(() => {
    if (!openConfirmationInPlace) {
      return undefined;
    }

    return navigation.addListener('focus', () => {
      inPlaceConfirmationOpenRef.current = false;
    });
  }, [navigation, openConfirmationInPlace]);

  const clearDepositPrepSession = useCallback(() => {
    depositPrepSessionRef.current?.dispose();
    depositPrepSessionRef.current = null;
  }, []);

  useEffect(() => clearDepositPrepSession, [clearDepositPrepSession]);

  const showEligibilityModal = useCallback(
    (source: string) => {
      DevLogger.log('[usePerpsHomeActions] Showing eligibility modal', {
        source,
      });
      track(MetaMetricsEvents.PERPS_SCREEN_VIEWED, {
        [PERPS_EVENT_PROPERTY.SCREEN_TYPE]:
          PERPS_EVENT_VALUE.SCREEN_TYPE.GEO_BLOCK_NOTIF,
        [PERPS_EVENT_PROPERTY.SOURCE]: source,
      });
      setIsEligibilityModalVisible(true);
    },
    [track],
  );

  const handleAddFunds = useCallback(() => {
    // Set this before `gate` awaits, so a second tap during compliance or
    // the paint delay cannot push another confirmation.
    if (openConfirmationInPlace) {
      if (inPlaceConfirmationOpenRef.current) {
        return Promise.resolve();
      }
      inPlaceConfirmationOpenRef.current = true;
    }

    playImpact(ImpactMoment.PrimaryCTA).catch(() => undefined);

    let didOpenConfirmation = false;

    return gate(async () => {
      track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
        [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
          PERPS_EVENT_VALUE.INTERACTION_TYPE.BUTTON_CLICKED,
        [PERPS_EVENT_PROPERTY.BUTTON_CLICKED]:
          PERPS_EVENT_VALUE.BUTTON_CLICKED.DEPOSIT,
        [PERPS_EVENT_PROPERTY.BUTTON_LOCATION]:
          buttonLocation || PERPS_EVENT_VALUE.BUTTON_LOCATION.PERPS_HOME,
      });

      if (!isEligible) {
        DevLogger.log('[usePerpsHomeActions] User not eligible for deposit');
        showEligibilityModal(PERPS_EVENT_VALUE.SOURCE.DEPOSIT_BUTTON);
        return;
      }

      setError(null);

      DevLogger.log('[usePerpsHomeActions] Starting add funds flow');

      if (openConfirmationInPlace) {
        onBeforeOpenConfirmation?.();
        // Let the caller paint over the sheet before the confirmation opens.
        // A page sheet would otherwise show that sheet's top in the gap.
        if (onBeforeOpenConfirmation) {
          await new Promise<void>((resolve) => {
            requestAnimationFrame(() => {
              requestAnimationFrame(() => resolve());
            });
          });
        }
        navigateToConfirmation({
          loader: 'customAmount' as ConfirmationLoader,
          launchedFrom: 'perps-adjust-margin' as ConfirmationLaunchSource,
          pushOnCurrentStack: true,
        });
        didOpenConfirmation = true;
      } else {
        navigateToConfirmation({
          loader: 'customAmount' as ConfirmationLoader,
          stack: Routes.PERPS.ROOT,
        });
      }

      if (!depositPrepSessionRef.current) {
        depositPrepSessionRef.current = createDepositPrepSession();
      }
      depositPrepSessionRef.current.attachGuard(
        createDepositConfirmationGuard(
          navigation as unknown as DepositConfirmationNavigation,
        ),
      );
      // Yield so the confirmation skeleton can paint before deposit prep.
      // A second tap reuses this session so stale prep cannot clear the new guard.
      depositPrepSessionRef.current.ensureScheduled(
        () => depositWithConfirmation(),
        {
          onSuccess: () => {
            DevLogger.log(
              '[usePerpsHomeActions] Add funds flow completed successfully',
            );
            depositPrepSessionRef.current = null;
            onAddFundsSuccess?.();
          },
          onFailure: (err) => {
            const errorObj = ensureError(
              err,
              'usePerpsHomeActions.handleAddFunds',
            );
            setError(errorObj);

            // User cancelling the confirmation is expected, not an error worth reporting
            if (!isUserRejectedError(err, errorObj.message)) {
              Logger.error(errorObj, {
                tags: {
                  feature: PERPS_CONSTANTS.FeatureName,
                  component: 'usePerpsHomeActions',
                  action: 'financial_deposit',
                  operation: 'financial_operations',
                },
              });
            }

            onError?.(errorObj, 'deposit');
          },
        },
      );
    }).finally(() => {
      if (openConfirmationInPlace && !didOpenConfirmation) {
        inPlaceConfirmationOpenRef.current = false;
      }
    });
  }, [
    gate,
    isEligible,
    navigation,
    navigateToConfirmation,
    depositWithConfirmation,
    onAddFundsSuccess,
    onError,
    track,
    buttonLocation,
    openConfirmationInPlace,
    onBeforeOpenConfirmation,
    showEligibilityModal,
  ]);

  /** Bind support to Core's withdrawal route and reject a live venue switch before signing. */
  const withdrawRetry = useRef<(() => Promise<void>) | null>(null);
  const handleWithdraw = useCallback(async () => {
    // The support check is async, so a second tap would otherwise start a
    // second withdrawal while the first is still waiting on it.
    if (isWithdrawInFlightRef.current) {
      return;
    }
    isWithdrawInFlightRef.current = true;

    // Track withdrawal button click with geo-block status for monitoring (TAT-2337)
    track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
      [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
        PERPS_EVENT_VALUE.INTERACTION_TYPE.BUTTON_CLICKED,
      [PERPS_EVENT_PROPERTY.BUTTON_CLICKED]:
        PERPS_EVENT_VALUE.BUTTON_CLICKED.WITHDRAW,
      [PERPS_EVENT_PROPERTY.BUTTON_LOCATION]:
        buttonLocation || PERPS_EVENT_VALUE.BUTTON_LOCATION.PERPS_HOME,
      [PERPS_EVENT_PROPERTY.IS_GEO_BLOCKED]: !isEligible,
    });

    // Note: Withdrawals are intentionally NOT geo-blocked (TAT-2337)
    // Users in restricted regions can withdraw their funds but cannot deposit or trade
    // We track IS_GEO_BLOCKED property above to monitor geo-blocked withdrawals

    setIsProcessing(true);
    setError(null);

    DevLogger.log('[usePerpsHomeActions] Starting withdraw flow', {
      isGeoBlocked: !isEligible,
    });

    try {
      const signingContext = readContextKey();
      const route =
        await Engine.context.PerpsController.resolveWithdrawalRoute();
      if (!navigation.isFocused() || readContextKey() !== signingContext)
        return;
      if (route.status !== 'resolved') {
        const routeError = new Error(route.error);
        setError(routeError);
        onError?.(routeError, 'withdraw');
        showToast(
          PerpsToastOptions.accountManagement.withdrawal.withdrawalFailed(
            route.error,
          ),
        );
        return;
      }
      const support = await checkAccountSupport(route.providerId, {
        bindActiveProvider: true,
      });
      if (
        support !== 'supported' ||
        !navigation.isFocused() ||
        readContextKey() !== signingContext
      ) {
        return;
      }

      if (perpsWithdrawConfig.enabled) {
        await withdrawWithConfirmation(async () => {
          if (navigation.isFocused()) await withdrawRetry.current?.();
        });
        DevLogger.log(
          '[usePerpsHomeActions] Started withdraw-to-any-token flow',
        );
      } else {
        navigation.navigate(Routes.PERPS.ROOT, {
          screen: Routes.PERPS.WITHDRAW,
        });
        DevLogger.log(
          '[usePerpsHomeActions] Navigated to legacy withdraw screen',
        );
      }

      if (onWithdrawSuccess) {
        onWithdrawSuccess();
      }
    } catch (err) {
      const errorObj = ensureError(err, 'usePerpsHomeActions.handleWithdraw');
      setError(errorObj);

      // User cancelling the confirmation is expected, not an error worth reporting
      if (!isUserRejectedError(err, errorObj.message)) {
        Logger.error(errorObj, {
          tags: {
            feature: PERPS_CONSTANTS.FeatureName,
            component: 'usePerpsHomeActions',
            action: 'financial_withdrawal',
            operation: 'financial_operations',
          },
        });
      }

      if (onError) {
        onError(errorObj, 'withdraw');
      }
    } finally {
      isWithdrawInFlightRef.current = false;
      setIsProcessing(false);
    }
  }, [
    isEligible,
    navigation,
    perpsWithdrawConfig.enabled,
    withdrawWithConfirmation,
    PerpsToastOptions,
    showToast,
    onWithdrawSuccess,
    onError,
    track,
    buttonLocation,
    readContextKey,
    checkAccountSupport,
  ]);

  useLayoutEffect(() => {
    withdrawRetry.current = handleWithdraw;
    return () => {
      withdrawRetry.current = null;
    };
  }, [handleWithdraw]);

  const closeEligibilityModal = useCallback(() => {
    DevLogger.log('[usePerpsHomeActions] Closing eligibility modal');
    setIsEligibilityModalVisible(false);
  }, []);

  return {
    isEligible,
    isEligibilityModalVisible,
    unsupportedContentKey,
    isProcessing,
    error,
    handleAddFunds,
    handleWithdraw,
    showEligibilityModal,
    closeEligibilityModal,
    closeAccountUnsupportedModal,
    checkAccountSupport,
  };
};
