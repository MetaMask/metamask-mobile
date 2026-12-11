import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';

import { useSelector } from 'react-redux';
import Logger from '../../../../util/Logger';
import { DevLogger } from '../../../../core/SDKConnect/utils/DevLogger';
import { ImpactMoment, playImpact } from '../../../../util/haptics';
import Routes from '../../../../constants/navigation/Routes';
import {
  selectPerpsDefaultProvider,
  selectPerpsEligibility,
  selectPerpsProvider,
} from '../selectors/perpsController';
import { usePerpsTrading } from './usePerpsTrading';
import { usePerpsLighterAvailable } from './usePerpsLighterAvailable';
import { PROVIDER_CONFIG } from '../constants/perpsConfig';
import { resolveDepositOrderProvider } from '../utils/prewarmedDepositOrder';
import { isVenueBalanceFunded } from '../utils/venueFunding';
import type {
  ConfirmationLaunchSource,
  ConfirmationLoader,
} from '../../../Views/confirmations/components/confirm/confirm-component';
import { useConfirmNavigation } from '../../../Views/confirmations/hooks/useConfirmNavigation';
import {
  PERPS_CONSTANTS,
  PERPS_EVENT_VALUE,
  PERPS_EVENT_PROPERTY,
  type PerpsProviderType,
} from '@metamask/perps-controller';
import { ensureError } from '../../../../util/errorUtils';
import { usePerpsEventTracking } from './usePerpsEventTracking';
import { MetaMetricsEvents } from '../../../../core/Analytics/MetaMetrics.events';
import { selectPayQuoteConfig } from '../../../../selectors/featureFlagController/confirmations';
import { RootState } from '../../../../reducers';
import { usePerpsWithdrawConfirmation } from './usePerpsWithdrawConfirmation';
import { isUserRejectedError } from '../utils/isUserRejectedError';
import { useComplianceGate } from '../../Compliance';
import { useWatchOnlyGuard } from '../../../hooks/useWatchOnlyGuard';
import { selectSelectedInternalAccountAddress } from '../../../../selectors/accountsController';
import {
  createDepositConfirmationGuard,
  createDepositPrepSession,
  type DepositConfirmationNavigation,
  type DepositPrepSession,
} from '../utils/depositConfirmationGuard';

export type PerpsHomeActionType = 'deposit' | 'withdraw';

export interface UsePerpsHomeActionsOptions {
  /** Callback invoked when add funds succeeds */
  onAddFundsSuccess?: () => void;
  /** Callback invoked when withdraw succeeds */
  onWithdrawSuccess?: () => void;
  /** Callback invoked when an error occurs */
  onError?: (error: Error, action: PerpsHomeActionType) => void;
  /** Button location for tracking deposit entry point */
  buttonLocation?: string;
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
  /** Whether an action is currently processing */
  isProcessing: boolean;
  /** Last error that occurred */
  error: Error | null;
  /** Handler for add funds button */
  handleAddFunds: () => Promise<void>;
  /** Deposit confirmation already on one exchange. */
  handleDepositToProvider: (providerId: PerpsProviderType) => Promise<void>;
  /** Handler for withdraw button */
  handleWithdraw: () => Promise<void>;
  /** Withdraw confirmation already on one exchange. */
  handleWithdrawFromProvider: (providerId: PerpsProviderType) => Promise<void>;
  /**
   * Opens the geo-block eligibility modal and tracks the screen view
   * with the supplied analytics source.
   */
  showEligibilityModal: (source: string) => void;
  /** Close eligibility modal */
  closeEligibilityModal: () => void;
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
  const activeProvider = useSelector(selectPerpsProvider);
  const savedDefaultProvider = useSelector(selectPerpsDefaultProvider);
  const isLighterAvailable = usePerpsLighterAvailable();
  // Home actions with no explicit venue follow the user's default exchange.
  // Hyperliquid is the controller's own routing, so only Lighter needs a venue.
  const resolvedDefaultVenue = resolveDepositOrderProvider(
    activeProvider,
    savedDefaultProvider,
    isLighterAvailable,
  );
  const defaultVenue: PerpsProviderType | undefined = isVenueBalanceFunded(
    resolvedDefaultVenue,
  )
    ? resolvedDefaultVenue
    : undefined;
  const { gate } = useComplianceGate(selectedAddress);
  // Withdraw skips the compliance gate, so it checks watch-only on its own.
  const { guard: guardWatchOnly } = useWatchOnlyGuard();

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

  const startAddFunds = useCallback(
    async (explicitProviderId?: PerpsProviderType) => {
      const providerId = explicitProviderId ?? defaultVenue;
      // Lighter has no deposit route, so the transaction is created on
      // Hyperliquid and the confirmation switches it to the Lighter deposit.
      const depositTransactionProvider = isVenueBalanceFunded(providerId)
        ? PROVIDER_CONFIG.DefaultProvider
        : providerId;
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
            ...(providerId ? { perpsProvider: providerId } : {}),
          });
          didOpenConfirmation = true;
        } else {
          navigateToConfirmation({
            loader: 'customAmount' as ConfirmationLoader,
            stack: Routes.PERPS.ROOT,
            ...(providerId ? { perpsProvider: providerId } : {}),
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
          async () =>
            depositWithConfirmation(
              undefined,
              depositTransactionProvider
                ? { providerId: depositTransactionProvider }
                : undefined,
            ),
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
    },
    [
      defaultVenue,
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
    ],
  );

  const handleAddFunds = useCallback(async () => {
    await startAddFunds();
  }, [startAddFunds]);

  const handleDepositToProvider = useCallback(
    async (providerId: PerpsProviderType) => {
      await startAddFunds(providerId);
    },
    [startAddFunds],
  );

  const startWithdraw = useCallback(
    async (explicitProviderId?: PerpsProviderType) => {
      const providerId = explicitProviderId ?? defaultVenue;
      if (guardWatchOnly()) {
        return;
      }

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
        // The legacy screen cannot target a venue, so a venue-row withdraw
        // always takes the confirmation flow.
        if (perpsWithdrawConfig.enabled || providerId) {
          await withdrawWithConfirmation(providerId);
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
        setIsProcessing(false);
      }
    },
    [
      defaultVenue,
      guardWatchOnly,
      isEligible,
      navigation,
      perpsWithdrawConfig.enabled,
      withdrawWithConfirmation,
      onWithdrawSuccess,
      onError,
      track,
      buttonLocation,
    ],
  );

  const handleWithdraw = useCallback(async () => {
    await startWithdraw();
  }, [startWithdraw]);

  const handleWithdrawFromProvider = useCallback(
    async (providerId: PerpsProviderType) => {
      await startWithdraw(providerId);
    },
    [startWithdraw],
  );

  const closeEligibilityModal = useCallback(() => {
    DevLogger.log('[usePerpsHomeActions] Closing eligibility modal');
    setIsEligibilityModalVisible(false);
  }, []);

  return {
    isEligible,
    isEligibilityModalVisible,
    isProcessing,
    error,
    handleAddFunds,
    handleDepositToProvider,
    handleWithdraw,
    handleWithdrawFromProvider,
    showEligibilityModal,
    closeEligibilityModal,
  };
};
