import { toast, ToastSeverity } from '@metamask/design-system-react-native';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import { useCallback } from 'react';
import { useSelector } from 'react-redux';
import { strings } from '../../../../../locales/i18n';
import Engine from '../../../../core/Engine';
import Logger from '../../../../util/Logger';
import { selectSelectedAccountGroupId } from '../../../../selectors/multichainAccounts/accountTreeController';
import { useConfirmNavigation } from '../../../Views/confirmations/hooks/useConfirmNavigation';
import {
  PredictEventValues,
  PredictTradeStatus,
} from '../constants/eventNames';
import { PREDICT_CONSTANTS, PREDICT_ERROR_CODES } from '../constants/errors';
import { selectPredictPendingClaimByAddress } from '../selectors/predictController';
import type { PredictTradeAnalyticsProperties } from '../types';
import { getEvmAccountFromSelectedAccountGroup } from '../utils/accounts';
import {
  getClaimErrorMessage,
  mapClaimFailureReason,
  sanitizePredictFailureReason,
} from '../utils/analytics';
import { ensureError } from '../utils/predictErrorHandler';
import { usePredictTrading } from './usePredictTrading';
import { PREDICT_INFO_TOAST_ACCESSORY } from '../utils/predictToasts';
import { ConfirmationLoader } from '../../../Views/confirmations/components/confirm/confirm-component';
import Routes from '../../../../constants/navigation/Routes';
import { RootState } from '../../../../reducers';

export const usePredictClaim = () => {
  const { navigateToConfirmation } = useConfirmNavigation();
  const { claim: claimWinnings } = usePredictTrading();
  const navigation = useNavigation<AppNavigationProp>();

  useSelector(selectSelectedAccountGroupId);
  const evmAccount = getEvmAccountFromSelectedAccountGroup();
  const selectedAddress = evmAccount?.address ?? '';

  const claimBatchId = useSelector((state: RootState) =>
    selectPredictPendingClaimByAddress(state, selectedAddress),
  );
  const isClaimPending = !!claimBatchId;

  const claim = useCallback(
    async (analyticsContext?: PredictTradeAnalyticsProperties) => {
      const analyticsProperties: PredictTradeAnalyticsProperties = {
        ...analyticsContext,
        transactionType: PredictEventValues.TRANSACTION_TYPE.MM_PREDICT_CLAIM,
      };

      if (isClaimPending) {
        toast({
          title: strings('predict.claim.toasts.in_progress.title'),
          startAccessory: PREDICT_INFO_TOAST_ACCESSORY,
          hasNoTimeout: false,
          showCloseButton: false,
        });
        return;
      }

      // Fire the `attempted` (initiated) event once for every claim entry point.
      Engine.context.PredictController.trackPredictOrderEvent({
        status: PredictTradeStatus.INITIATED,
        analyticsProperties,
      });

      try {
        navigateToConfirmation({
          headerShown: false,
          loader: ConfirmationLoader.PredictClaim,
          // TODO: remove once navigation stack is fixed properly
          stack: Routes.PREDICT.ROOT,
        });
        await claimWinnings({ analyticsProperties });
      } catch (err) {
        // Synchronous/submission failures occur before any on-chain
        // transaction is created, so the controller's terminal-status handler
        // never runs. Track the failure here so pre-tx failures are measured.
        const rawErrorMessage = getClaimErrorMessage(err);
        Engine.context.PredictController.trackPredictOrderEvent({
          status: PredictTradeStatus.FAILED,
          analyticsProperties,
          failureReason: mapClaimFailureReason(err),
          ...(rawErrorMessage.length > 0 && {
            errorMessage: sanitizePredictFailureReason(rawErrorMessage),
          }),
        });

        Logger.error(ensureError(err), {
          tags: {
            feature: PREDICT_CONSTANTS.FEATURE_NAME,
            component: 'usePredictClaim',
          },
          context: {
            name: 'usePredictClaim',
            data: {
              method: 'claim',
              action: 'claim_winnings',
              operation: 'position_management',
            },
          },
        });

        navigation.goBack();

        // The Protocol V2 kill switch left nothing to claim: explain it with
        // the Market unavailable sheet instead of a retryable error toast.
        if (
          ensureError(err).message === PREDICT_ERROR_CODES.MARKET_UNAVAILABLE
        ) {
          navigation.navigate(Routes.PREDICT.MODALS.ROOT, {
            screen: Routes.PREDICT.MODALS.MARKET_UNAVAILABLE,
          });
          return;
        }

        toast({
          title: strings('predict.claim.toasts.error.title'),
          description: strings('predict.claim.toasts.error.description'),
          severity: ToastSeverity.Danger,
          hasNoTimeout: false,
          showCloseButton: false,
          actionButtonLabel: strings('predict.claim.toasts.error.try_again'),
          actionButtonOnPress: () => {
            void claim(analyticsContext);
          },
        });
      }
    },
    [isClaimPending, navigateToConfirmation, claimWinnings, navigation],
  );

  return {
    claim,
    isClaimPending,
  };
};
