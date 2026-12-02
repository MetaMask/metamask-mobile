import { useCallback, useMemo, useRef } from 'react';
import { useStore } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import { toEvmCaipChainId } from '@metamask/multichain-network-controller';
import {
  TransactionStatus,
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import { strings } from '../../../../../locales/i18n';
import Routes from '../../../../constants/navigation/Routes';
import Engine from '../../../../core/Engine';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import type { RootState } from '../../../../reducers';
import { selectEvmAddress } from '../../../../selectors/accountsController';
import { isUserRejectedError } from '../../../../util/errorHandling/isUserRejectedError';
import { navigateToTransactionDetails } from '../../../../util/navigation/navigateToTransactionDetails';
import { useAppThemeFromContext } from '../../../../util/theme';
import type { ToastRef } from '../../../../component-library/components/Toast/Toast.types';
import type { ToastRegistration } from '../../../Nav/App/ControllerEventToastBridge';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): shared activity type-filter; route-isolation backlog
import { ActivityTypeFilter } from '../../../Views/ActivityScreen/types';
import { ConfirmationLoader } from '../../../Views/confirmations/components/confirm/confirm-component';
import { useConfirmNavigation } from '../../../Views/confirmations/hooks/useConfirmNavigation';
import { showDepositErrorToast } from '../../Predict/utils/predictErrorHandler';
import {
  showPendingToast,
  showSuccessToast,
} from '../../Predict/utils/predictToastHelpers';
import { KALSHI_VENUE_ID } from '../adapters/remote/KalshiRemoteAdapter';
import { selectPredictAvailability } from '../availability/selectPredictAvailability';
import {
  BASE_DEPOSIT_NETWORK,
  type PredictDepositNetwork,
} from '../config/depositEnvironment';
import { depositTransferRequestId } from '../funding/deposit/depositTransferExecutor';
import {
  findPayDepositNetworkClientId,
  getPayDepositSession,
  startPayDeposit,
} from '../funding/payDeposit';
import { selectActiveVenue } from '../implementation/activeVenue';
import type { PredictFundingServiceDepositResolvedEvent } from '../services/PredictFundingService';
import type {
  PredictDepositOperation,
  PredictHex,
  PredictVenueId,
} from '../types';
import { formatUsd } from '../utils/formatUsd';

type DepositResolvedPayload =
  PredictFundingServiceDepositResolvedEvent['payload'][0];

interface TransactionStatusUpdatedPayload {
  transactionMeta?: TransactionMeta;
}

interface ApprovedPayDeposit {
  venueId: PredictVenueId;
  from: PredictHex;
  network: PredictDepositNetwork;
  operationId?: string;
}

const DEPOSIT_REQUEST_ID_PREFIX = depositTransferRequestId('');

const parseDepositOperationId = (
  requestId: string | undefined,
): string | undefined => {
  if (!requestId?.startsWith(DEPOSIT_REQUEST_ID_PREFIX)) {
    return undefined;
  }
  const operationId = requestId.slice(DEPOSIT_REQUEST_ID_PREFIX.length);
  return operationId.length > 0 ? operationId : undefined;
};

const findSenderForResolvedDeposit = (
  deposit: PredictDepositOperation,
): string | undefined => {
  const transactions =
    Engine.context.TransactionController?.state?.transactions ?? [];
  const expectedRequestId = depositTransferRequestId(deposit.operationId);
  const normalizedHash = deposit.txHash?.toLowerCase();
  const matched = transactions.find(
    (tx) =>
      tx.requestId === expectedRequestId ||
      (normalizedHash !== undefined &&
        tx.hash?.toLowerCase() === normalizedHash),
  );
  return matched?.txParams?.from;
};

const canRetryPayDeposit = ({
  state,
  venueId,
  senderAddress,
  network,
}: {
  state: RootState;
  venueId: PredictVenueId;
  senderAddress?: string;
  network: PredictDepositNetwork;
}): PredictHex | undefined => {
  if (!selectPredictAvailability(state)) {
    return undefined;
  }
  const activeVenue = selectActiveVenue(state);
  if (activeVenue.status !== 'ready' || activeVenue.venue !== venueId) {
    return undefined;
  }
  const selectedAddress = selectEvmAddress(state) as PredictHex | undefined;
  if (!selectedAddress) {
    return undefined;
  }
  if (
    senderAddress !== undefined &&
    selectedAddress.toLowerCase() !== senderAddress.toLowerCase()
  ) {
    return undefined;
  }
  if (!findPayDepositNetworkClientId(network.chainId)) {
    return undefined;
  }
  return selectedAddress;
};

/**
 * PredictNext Deposit notifications, matching Predict Legacy's deposit toasts.
 * Mounted unconditionally in `App.tsx` next to `usePredictOrderToastRegistrations`,
 * outside the Predict navigator, so toasts fire on whichever screen is open.
 *
 * Pending fires on `TransactionController:transactionStatusUpdated` at
 * `approved` for a `predictKalshiDeposit` tracked in `payDepositSessions`,
 * covering both direct Base USDC and Relay routes right after confirm while
 * skipping resume after a relaunch. Success fires on
 * `PredictFundingService:depositResolved` when Kalshi credits (`completed`).
 * Failure fires on `failed` / `dropped` after approval (excluding wallet
 * rejections) or when `depositResolved` settles as `failed`.
 */
export const usePredictDepositToastRegistrations = (): ToastRegistration[] => {
  const store = useStore<RootState>();
  const navigation = useNavigation<AppNavigationProp>();
  const { navigateToConfirmation } = useConfirmNavigation();
  const theme = useAppThemeFromContext();

  const approvedDepositsRef = useRef(new Map<string, ApprovedPayDeposit>());
  const shownPendingTxIdsRef = useRef(new Set<string>());
  const shownFailureTxIdsRef = useRef(new Set<string>());
  const shownFailureOperationIdsRef = useRef(new Set<string>());

  const buildRetryAction = useCallback(
    ({
      venueId,
      senderAddress,
      network,
    }: {
      venueId: PredictVenueId;
      senderAddress?: string;
      network: PredictDepositNetwork;
    }): (() => void) | undefined => {
      if (
        !canRetryPayDeposit({
          state: store.getState(),
          venueId,
          senderAddress,
          network,
        })
      ) {
        return undefined;
      }
      return () => {
        const from = canRetryPayDeposit({
          state: store.getState(),
          venueId,
          senderAddress,
          network,
        });
        if (!from) {
          return;
        }
        startPayDeposit({
          venueId,
          from,
          network,
          presentConfirmation: () =>
            navigateToConfirmation({
              loader: ConfirmationLoader.CustomAmount,
              stack: Routes.PREDICT.ROOT,
            }),
          dismissConfirmation: () => navigation.goBack(),
        });
      };
    },
    [navigateToConfirmation, navigation, store],
  );

  const deleteApprovedByOperationId = useCallback((operationId: string) => {
    for (const [txId, approved] of approvedDepositsRef.current.entries()) {
      if (approved.operationId === operationId) {
        approvedDepositsRef.current.delete(txId);
      }
    }
  }, []);

  const handleTransactionStatusUpdated = useCallback(
    (payload: unknown, showToast: ToastRef['showToast']): void => {
      const { transactionMeta } =
        (payload as TransactionStatusUpdatedPayload | undefined) ?? {};
      if (
        !transactionMeta ||
        transactionMeta.type !== TransactionType.predictKalshiDeposit
      ) {
        return;
      }

      const { id: transactionId, status } = transactionMeta;

      if (status === TransactionStatus.approved) {
        const session = getPayDepositSession(transactionId);
        if (!session || shownPendingTxIdsRef.current.has(transactionId)) {
          return;
        }
        shownPendingTxIdsRef.current.add(transactionId);
        approvedDepositsRef.current.set(transactionId, {
          venueId: session.venueId,
          from: session.from,
          network: session.network,
          operationId:
            session.deposit?.operationId ??
            parseDepositOperationId(transactionMeta.requestId),
        });

        showPendingToast({
          showToast,
          title: strings('predict.deposit.adding_funds'),
          description: strings('predict.deposit.available_in_minutes', {
            minutes: 1,
          }),
          trackLabel: strings('predict.deposit.track'),
          onTrack: () => {
            navigateToTransactionDetails(navigation, {
              transactionId,
              initialTypeFilter: ActivityTypeFilter.Predictions,
              ...(transactionMeta.chainId
                ? { chainId: toEvmCaipChainId(transactionMeta.chainId) }
                : {}),
            });
          },
        });
        return;
      }

      if (
        status === TransactionStatus.failed ||
        status === TransactionStatus.dropped
      ) {
        const approved = approvedDepositsRef.current.get(transactionId);
        approvedDepositsRef.current.delete(transactionId);

        if (isUserRejectedError(transactionMeta.error, '')) {
          return;
        }

        const wasCommitted = Boolean(
          transactionMeta.hash ?? transactionMeta.submittedTime,
        );
        if (!approved && !wasCommitted) {
          return;
        }

        const operationId =
          approved?.operationId ??
          parseDepositOperationId(transactionMeta.requestId);
        if (
          shownFailureTxIdsRef.current.has(transactionId) ||
          (operationId !== undefined &&
            shownFailureOperationIdsRef.current.has(operationId))
        ) {
          return;
        }
        shownFailureTxIdsRef.current.add(transactionId);
        if (operationId !== undefined) {
          shownFailureOperationIdsRef.current.add(operationId);
        }

        const senderAddress = approved?.from ?? transactionMeta.txParams?.from;
        const onRetry = senderAddress
          ? buildRetryAction({
              venueId: approved?.venueId ?? KALSHI_VENUE_ID,
              senderAddress,
              network: approved?.network ?? BASE_DEPOSIT_NETWORK,
            })
          : undefined;
        showDepositErrorToast(onRetry);
      }
    },
    [buildRetryAction, navigation],
  );

  const handleDepositResolved = useCallback(
    (payload: unknown, showToast: ToastRef['showToast']): void => {
      const { venueId, deposit } = payload as DepositResolvedPayload;

      if (deposit.status === 'completed') {
        deleteApprovedByOperationId(deposit.operationId);
        const parsedAmount = Number(deposit.amount);
        const description =
          Number.isFinite(parsedAmount) && parsedAmount > 0
            ? strings('predict.deposit.account_ready_description', {
                amount: formatUsd(deposit.amount),
              })
            : strings('predict.deposit.account_ready');

        showSuccessToast({
          showToast,
          title: strings('predict.deposit.ready_to_trade'),
          description,
          iconColor: theme.colors.success.default,
        });
        return;
      }

      if (deposit.status === 'failed') {
        let matchedApproved: ApprovedPayDeposit | undefined;
        for (const [txId, approved] of approvedDepositsRef.current.entries()) {
          if (approved.operationId === deposit.operationId) {
            matchedApproved = approved;
            approvedDepositsRef.current.delete(txId);
          }
        }

        if (shownFailureOperationIdsRef.current.has(deposit.operationId)) {
          return;
        }
        shownFailureOperationIdsRef.current.add(deposit.operationId);

        const isProductionDeposit =
          matchedApproved !== undefined ||
          deposit.chainId === BASE_DEPOSIT_NETWORK.chainId;
        const onRetry = isProductionDeposit
          ? buildRetryAction({
              venueId: matchedApproved?.venueId ?? venueId,
              senderAddress:
                matchedApproved?.from ?? findSenderForResolvedDeposit(deposit),
              network: matchedApproved?.network ?? BASE_DEPOSIT_NETWORK,
            })
          : undefined;

        showDepositErrorToast(onRetry);
        return;
      }

      deleteApprovedByOperationId(deposit.operationId);
    },
    [
      buildRetryAction,
      deleteApprovedByOperationId,
      theme.colors.success.default,
    ],
  );

  return useMemo(
    () => [
      {
        eventName: 'TransactionController:transactionStatusUpdated',
        handler: handleTransactionStatusUpdated,
      },
      {
        eventName: 'PredictFundingService:depositResolved',
        handler: handleDepositResolved,
      },
    ],
    [handleDepositResolved, handleTransactionStatusUpdated],
  );
};
