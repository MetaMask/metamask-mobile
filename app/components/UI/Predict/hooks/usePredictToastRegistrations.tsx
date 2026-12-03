import { toast, ToastSeverity } from '@metamask/design-system-react-native';
import { useNavigation } from '@react-navigation/native';
import { toEvmCaipChainId } from '@metamask/multichain-network-controller';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { useSelector } from 'react-redux';
import type { Hex } from '@metamask/utils';
import { strings } from '../../../../../locales/i18n';
import { navigateToTransactionDetails } from '../../../../util/navigation/navigateToTransactionDetails';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): shared activity type-filter; route-isolation backlog
import { ActivityTypeFilter } from '../../../Views/ActivityScreen/types';
import type { ToastRegistration } from '../../../Nav/App/ControllerEventToastBridge';
import { PredictEventValues } from '../constants/eventNames';
import type { PredictTransactionStatusChangedPayload } from '../controllers/PredictController';
import { getEvmAccountFromSelectedAccountGroup } from '../utils/accounts';
import { formatPrice } from '../utils/format';
import { predictQueries } from '../queries';
import { selectSelectedAccountGroupId } from '../../../../selectors/multichainAccounts/accountTreeController';
import { usePredictClaim } from './usePredictClaim';
import { usePredictDeposit } from './usePredictDeposit';
import { usePredictWithdraw } from './usePredictWithdraw';
import { store } from '../../../../store';
import { selectTransactionMetadataById } from '../../../../selectors/transactionController';
import {
  isPerpsPredictMoneyDeposit,
  isPerpsPredictMoneyWithdraw,
} from '../../Money/utils/moneyTransactionGuards';
import { resolveWithdrawTokenInfo } from '../../../Views/confirmations/utils/withdraw-token-resolution';
import { selectPredictBottomSheetEnabledFlag } from '../selectors/featureFlags';
import { shouldSuppressLegacyOrderFailureToast } from '../contexts/PredictPreviewSheetContext';
import { showDepositErrorToast } from '../utils/predictErrorHandler';
import {
  buildPredictInlineToastAction,
  PREDICT_INFO_TOAST_ACCESSORY,
  PREDICT_PENDING_TOAST_ACCESSORY,
} from '../utils/predictToasts';

const showPendingToast = ({
  title,
  description,
  trackLabel,
  onTrack,
}: {
  title: string;
  description: string;
  trackLabel?: string;
  onTrack?: () => void;
}) =>
  toast({
    title,
    description,
    startAccessory: PREDICT_PENDING_TOAST_ACCESSORY,
    hasNoTimeout: false,
    showCloseButton: false,
    ...(trackLabel && onTrack
      ? buildPredictInlineToastAction(trackLabel, onTrack)
      : {}),
  });

const showSuccessToast = ({
  title,
  description,
}: {
  title: string;
  description: string;
}) =>
  toast({
    title,
    description,
    severity: ToastSeverity.Success,
    hasNoTimeout: false,
    showCloseButton: false,
  });

const showInfoToast = ({
  title,
  description,
}: {
  title: string;
  description: string;
}) =>
  toast({
    title,
    description,
    startAccessory: PREDICT_INFO_TOAST_ACCESSORY,
    hasNoTimeout: false,
    showCloseButton: false,
  });

const showErrorToast = ({
  title,
  description,
  retryLabel,
  onRetry,
}: {
  title: string;
  description: string;
  retryLabel?: string;
  onRetry?: () => void;
}) =>
  toast({
    title,
    description,
    severity: ToastSeverity.Danger,
    hasNoTimeout: false,
    showCloseButton: false,
    ...(retryLabel && onRetry
      ? {
          actionButtonLabel: retryLabel,
          actionButtonOnPress: onRetry,
        }
      : {}),
  });

type TransactionStatusPayload = PredictTransactionStatusChangedPayload;

interface ToastHandlerContext {
  payload: TransactionStatusPayload;
  canRetry: boolean;
  bottomSheetEnabled: boolean;
  navigation: AppNavigationProp;
  queryClient: QueryClient;
  deposit: ReturnType<typeof usePredictDeposit>['deposit'];
  claim: ReturnType<typeof usePredictClaim>['claim'];
  withdraw: ReturnType<typeof usePredictWithdraw>['withdraw'];
  withdrawTransactionAmount: number | undefined;
}

const ignoreError = (): undefined => undefined;

const invalidateOnConfirmed = (
  queryClient: QueryClient,
  type: TransactionStatusPayload['type'],
): void => {
  queryClient.invalidateQueries({
    queryKey: predictQueries.balance.keys.all(),
  });

  queryClient.invalidateQueries({
    queryKey: predictQueries.unrealizedPnL.keys.all(),
  });

  // Deposit/Withdraw should not invalidate positions/activity
  if (type === 'claim' || type === 'order') {
    queryClient.invalidateQueries({
      queryKey: predictQueries.positions.keys.all(),
    });

    queryClient.invalidateQueries({
      queryKey: predictQueries.activity.keys.all(),
    });
  }
};

const showDepositApprovedToast = (
  navigation: AppNavigationProp,
  transactionId: string | undefined,
  chainId: Hex | undefined,
): void => {
  showPendingToast({
    title: strings('predict.deposit.adding_funds'),
    description: strings('predict.deposit.available_in_minutes', {
      minutes: 1,
    }),
    trackLabel: strings('predict.deposit.track'),
    onTrack: () => {
      navigateToTransactionDetails(navigation, {
        transactionId,
        initialTypeFilter: ActivityTypeFilter.Predictions,
        ...(chainId ? { chainId: toEvmCaipChainId(chainId) } : {}),
      });
    },
  });
};

const showDepositConfirmedToast = (amount: number | undefined): void => {
  const depositAmount =
    typeof amount === 'number' && amount > 0
      ? formatPrice(amount, { maximumDecimals: 2 })
      : strings('predict.deposit.account_ready');

  showSuccessToast({
    title: strings('predict.deposit.ready_to_trade'),
    description: strings('predict.deposit.account_ready_description', {
      amount: depositAmount,
    }),
  });
};

const handleDepositStatus = (ctx: ToastHandlerContext): void => {
  const { status, transactionId, amount } = ctx.payload;
  const depositMeta = transactionId
    ? selectTransactionMetadataById(store.getState(), transactionId)
    : undefined;
  if (depositMeta && isPerpsPredictMoneyDeposit(depositMeta)) {
    return;
  }

  if (status === 'approved') {
    showDepositApprovedToast(
      ctx.navigation,
      transactionId,
      depositMeta?.chainId,
    );
  } else if (status === 'confirmed') {
    showDepositConfirmedToast(amount);
  } else if (status === 'failed') {
    showDepositErrorToast(
      ctx.canRetry
        ? () => {
            ctx.deposit().catch(ignoreError);
          }
        : undefined,
    );
  }
};

const showClaimConfirmedToast = (
  amount: number | undefined,
  formattedAmount: string,
): void => {
  if ((amount ?? 0) <= 0) {
    showInfoToast({
      title: strings('predict.claim.toasts.redeemed.title'),
      description: strings('predict.claim.toasts.redeemed.description'),
    });
    return;
  }

  showSuccessToast({
    title: strings('predict.claim.toasts.confirmed.title'),
    description: strings('predict.claim.toasts.confirmed.description', {
      amount: formattedAmount,
    }),
  });
};

const showClaimFailedToast = (ctx: ToastHandlerContext): void => {
  showErrorToast({
    title: strings('predict.claim.toasts.error.title'),
    description: strings('predict.claim.toasts.error.description'),
    ...(ctx.canRetry
      ? {
          retryLabel: strings('predict.claim.toasts.error.try_again'),
          onRetry: () => {
            ctx
              .claim({ entryPoint: PredictEventValues.ENTRY_POINT.BACKGROUND })
              .catch(ignoreError);
          },
        }
      : {}),
  });
};

const handleClaimStatus = (ctx: ToastHandlerContext): void => {
  const { status, amount } = ctx.payload;
  const formattedClaimAmount = formatPrice(amount ?? 0, {
    maximumDecimals: 2,
  });

  if (status === 'approved') {
    showPendingToast({
      title: strings('predict.claim.toasts.pending.title', {
        amount: formattedClaimAmount,
      }),
      description: strings('predict.claim.toasts.pending.description', {
        time: 5,
      }),
    });
  } else if (status === 'confirmed') {
    showClaimConfirmedToast(amount, formattedClaimAmount);
  } else if (status === 'failed') {
    showClaimFailedToast(ctx);
  }
};

const showWithdrawConfirmedToast = (ctx: ToastHandlerContext): void => {
  const { transactionId, amount } = ctx.payload;
  const withdrawMeta = transactionId
    ? selectTransactionMetadataById(store.getState(), transactionId)
    : undefined;
  if (withdrawMeta && isPerpsPredictMoneyWithdraw(withdrawMeta)) {
    return;
  }

  const fallbackAmount = amount ?? ctx.withdrawTransactionAmount ?? 0;
  const { title, description } = getWithdrawConfirmedMessage(
    transactionId,
    fallbackAmount,
  );

  showSuccessToast({ title, description });
};

const handleWithdrawStatus = (ctx: ToastHandlerContext): void => {
  const { status } = ctx.payload;

  if (status === 'approved') {
    showPendingToast({
      title: strings('predict.withdraw.withdrawing'),
      description: strings('predict.withdraw.withdrawing_subtitle'),
    });
  } else if (status === 'confirmed') {
    showWithdrawConfirmedToast(ctx);
  } else if (status === 'failed') {
    showErrorToast({
      title: strings('predict.withdraw.error_title'),
      description: strings('predict.withdraw.error_description'),
      ...(ctx.canRetry
        ? {
            retryLabel: strings('predict.withdraw.try_again'),
            onRetry: () => {
              ctx.withdraw().catch(ignoreError);
            },
          }
        : {}),
    });
  }
};

const showPostDepositOrderFailedToast = (amount: number | undefined): void => {
  const description =
    typeof amount === 'number' && amount > 0
      ? strings('predict.order.post_deposit_order_failed', {
          amount: formatPrice(amount, {
            minimumDecimals: 2,
            maximumDecimals: 2,
          }),
        })
      : strings('predict.order.post_deposit_order_failed_fallback');

  toast({
    title: strings('predict.order.prediction_not_placed'),
    description,
    severity: ToastSeverity.Danger,
    hasNoTimeout: true,
    showCloseButton: false,
  });
};

const handleOrderFailed = (ctx: ToastHandlerContext): void => {
  const { amount, isPostDepositOrderFailure } = ctx.payload;

  if (isPostDepositOrderFailure) {
    showPostDepositOrderFailedToast(amount);
    return;
  }

  // When the bottom-sheet flow is on and the provider is mounted,
  // the provider's state-based trigger (in PredictPreviewSheetContext)
  // surfaces a persistent Retry toast for the same error. Skip here
  // to avoid double-firing.
  if (ctx.bottomSheetEnabled && shouldSuppressLegacyOrderFailureToast()) {
    return;
  }

  showErrorToast({
    title: strings('predict.order.prediction_failed'),
    description: strings('predict.order.order_failed_generic'),
  });
};

const handleOrderStatus = (ctx: ToastHandlerContext): void => {
  const { status } = ctx.payload;

  if (status === 'depositing') {
    ctx.queryClient.invalidateQueries({
      queryKey: predictQueries.positions.keys.all(),
    });

    showPendingToast({
      title: strings('predict.order.prediction_in_progress'),
      description: strings('predict.order.prediction_in_progress_description'),
    });
  } else if (status === 'confirmed') {
    toast({
      title: strings('predict.order.prediction_placed'),
      severity: ToastSeverity.Success,
      hasNoTimeout: false,
      showCloseButton: false,
    });
  } else if (status === 'failed') {
    handleOrderFailed(ctx);
  }
};

const STATUS_HANDLERS: Partial<
  Record<TransactionStatusPayload['type'], (ctx: ToastHandlerContext) => void>
> = {
  deposit: handleDepositStatus,
  claim: handleClaimStatus,
  withdraw: handleWithdrawStatus,
  order: handleOrderStatus,
};

export const usePredictToastRegistrations = (): ToastRegistration[] => {
  const queryClient = useQueryClient();
  const { deposit } = usePredictDeposit();
  const { claim } = usePredictClaim();
  const { withdraw, withdrawTransaction } = usePredictWithdraw();
  const navigation = useNavigation<AppNavigationProp>();

  // Subscribe to account group changes so the hook re-renders when the user switches accounts
  useSelector(selectSelectedAccountGroupId);
  const bottomSheetEnabled = useSelector(selectPredictBottomSheetEnabledFlag);
  const selectedAddress = getEvmAccountFromSelectedAccountGroup()?.address;
  const normalizedSelectedAddress = selectedAddress?.toLowerCase() ?? '';
  const withdrawTransactionAmount = withdrawTransaction?.amount;
  const handleTransactionStatusChanged = useCallback(
    (rawPayload: unknown): void => {
      const payload = rawPayload as TransactionStatusPayload;
      const { type, status, senderAddress } = payload;

      if (status === 'confirmed') {
        invalidateOnConfirmed(queryClient, type);
      }

      STATUS_HANDLERS[type]?.({
        payload,
        canRetry:
          Boolean(senderAddress) && senderAddress === normalizedSelectedAddress,
        bottomSheetEnabled,
        navigation,
        queryClient,
        deposit,
        claim,
        withdraw,
        withdrawTransactionAmount,
      });
    },
    [
      bottomSheetEnabled,
      claim,
      deposit,
      navigation,
      normalizedSelectedAddress,
      queryClient,
      withdraw,
      withdrawTransactionAmount,
    ],
  );

  return useMemo(
    () => [
      {
        eventName: 'PredictController:transactionStatusChanged',
        handler: handleTransactionStatusChanged,
      },
    ],
    [handleTransactionStatusChanged],
  );
};

/**
 * Derives the withdraw-confirmed toast message from transaction metadata.
 *
 * For post-quote withdrawals with valid metamaskPay data, displays the
 * resolved token symbol and targetFiat amount. Otherwise falls back to the
 * original USDC-only message.
 */
function getWithdrawConfirmedMessage(
  transactionId: string | undefined,
  fallbackAmount: number,
): { title: string; description: string } {
  const title = strings('predict.withdraw.withdraw_completed');

  const { isPostQuote, targetFiat, tokenSymbol } = resolveWithdrawTokenInfo(
    store.getState(),
    transactionId,
  );

  if (!isPostQuote) {
    return {
      title,
      description: strings('predict.withdraw.withdraw_completed_subtitle', {
        amount: formatPrice(fallbackAmount),
      }),
    };
  }

  const withdrawAmount = targetFiat ?? fallbackAmount;

  return {
    title,
    description: strings(
      'predict.withdraw.withdraw_any_token_completed_subtitle',
      { amount: formatPrice(withdrawAmount), token: tokenSymbol },
    ),
  };
}
