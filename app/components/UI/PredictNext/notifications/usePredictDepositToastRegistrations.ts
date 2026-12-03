import { useCallback, useContext, useMemo, useRef } from 'react';
import { useStore } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import { toEvmCaipChainId } from '@metamask/multichain-network-controller';
import {
  TransactionStatus,
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import Routes from '../../../../constants/navigation/Routes';
import Engine from '../../../../core/Engine';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import type { RootState } from '../../../../reducers';
import { selectEvmAddress } from '../../../../selectors/accountsController';
import { isUserRejectedError } from '../../../../util/errorHandling/isUserRejectedError';
import { navigateToTransactionDetails } from '../../../../util/navigation/navigateToTransactionDetails';
import { useAppThemeFromContext } from '../../../../util/theme';
import { ToastContext } from '../../../../component-library/components/Toast';
import type { ToastRef } from '../../../../component-library/components/Toast/Toast.types';
import type { ToastRegistration } from '../../../Nav/App/ControllerEventToastBridge';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): shared activity type-filter; route-isolation backlog
import { ActivityTypeFilter } from '../../../Views/ActivityScreen/types';
import { ConfirmationLoader } from '../../../Views/confirmations/components/confirm/confirm-component';
import { useConfirmNavigation } from '../../../Views/confirmations/hooks/useConfirmNavigation';
import { KALSHI_VENUE_ID } from '../adapters/remote/KalshiRemoteAdapter';
import { selectPredictAvailability } from '../availability/selectPredictAvailability';
import {
  BASE_DEPOSIT_NETWORK,
  type PredictDepositNetwork,
} from '../config/depositEnvironment';
import { depositTransferRequestId } from '../funding/deposit/depositTransferExecutor';
import { hasDispatchedPayRoute } from '../funding/deposit/reconcileDepositTransfer';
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
import { markDepositAnnouncedByToast } from './depositAnnouncements';
import {
  showDepositCompletedToast,
  showDepositFailedToast,
  showDepositPendingToast,
  showDepositUnknownToast,
  type DepositToastHost,
} from './depositToasts';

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
 * PredictNext Deposit notifications. Mounted unconditionally in `App.tsx`
 * next to `usePredictOrderToastRegistrations`, outside the Predict
 * navigator, so toasts fire on whichever screen is open.
 *
 * Every toast goes through the injected toast host, so the newest deposit
 * event replaces the toast on screen (or the one still waiting to mount) and
 * two deposit toasts never show together.
 *
 * Pending shows on `TransactionController:transactionStatusUpdated` at
 * `approved` for a `predictKalshiDeposit` tracked in `payDepositSessions`,
 * for direct Base USDC and Relay routes. Resume after a relaunch has no
 * session, so it shows nothing.
 *
 * Failed, with Try again, shows when the transfer failed before it had a
 * hash and before its MetaMask Pay route went out (no funds left the wallet
 * and `startPayDeposit` cancels the deposit), or when Kalshi resolves the
 * deposit as `failed`.
 *
 * Unknown outcome, with Track and no retry, shows when a submitted transfer,
 * or one whose Pay route went out, reports `failed` or `dropped`. A tracker
 * timeout also reports `failed`, and Kalshi may still credit the transfer,
 * so a retry could fund twice.
 *
 * Completed shows when Kalshi resolves the deposit as `completed`.
 *
 * Which operations notify: a deposit whose transfer the user approved keeps
 * notifying after the deposit screen closes, on any screen and after a venue
 * switch, because the user asked for it and the money has moved or may
 * have. A deposit the user abandoned never notifies again, even if the
 * funding service later advances it: its transaction was rejected or closed
 * before approval, or Kalshi resolved it as `cancelled` with no transfer
 * approved here. Wallet events for a deposit already settled here
 * (completed, or failed with Try again) are stale and show nothing.
 */
export const usePredictDepositToastRegistrations = (): ToastRegistration[] => {
  const store = useStore<RootState>();
  const navigation = useNavigation<AppNavigationProp>();
  const { navigateToConfirmation } = useConfirmNavigation();
  const theme = useAppThemeFromContext();
  const { toastRef } = useContext(ToastContext);

  const approvedDepositsRef = useRef(new Map<string, ApprovedPayDeposit>());
  const shownPendingTxIdsRef = useRef(new Set<string>());
  const shownFailureTxIdsRef = useRef(new Set<string>());
  const shownFailureOperationIdsRef = useRef(new Set<string>());
  const submittedOperationIdsRef = useRef(new Set<string>());
  const abandonedOperationIdsRef = useRef(new Set<string>());
  const settledOperationIdsRef = useRef(new Set<string>());

  const hostFor = useCallback(
    (showToast: ToastRef['showToast']): DepositToastHost => ({
      showToast,
      closeToast: () => toastRef?.current?.closeToast(),
    }),
    [toastRef],
  );

  const announcedFor = useCallback((operationId: string | undefined) => {
    if (operationId !== undefined) {
      markDepositAnnouncedByToast(operationId);
    }
  }, []);

  const markAbandoned = useCallback((operationId: string | undefined) => {
    if (
      operationId !== undefined &&
      !submittedOperationIdsRef.current.has(operationId)
    ) {
      abandonedOperationIdsRef.current.add(operationId);
    }
  }, []);

  const trackTransaction = useCallback(
    (transactionMeta: TransactionMeta) => (): void => {
      navigateToTransactionDetails(navigation, {
        transactionId: transactionMeta.id,
        initialTypeFilter: ActivityTypeFilter.Predictions,
        ...(transactionMeta.chainId
          ? { chainId: toEvmCaipChainId(transactionMeta.chainId) }
          : {}),
      });
    },
    [navigation],
  );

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
        const operationId =
          session.deposit?.operationId ??
          parseDepositOperationId(transactionMeta.requestId);
        shownPendingTxIdsRef.current.add(transactionId);
        approvedDepositsRef.current.set(transactionId, {
          venueId: session.venueId,
          from: session.from,
          network: session.network,
          operationId,
        });
        if (operationId !== undefined) {
          submittedOperationIdsRef.current.add(operationId);
        }

        showDepositPendingToast({
          host: hostFor(showToast),
          onTrack: trackTransaction(transactionMeta),
        });
        announcedFor(operationId);
        return;
      }

      if (status === TransactionStatus.rejected) {
        markAbandoned(parseDepositOperationId(transactionMeta.requestId));
        return;
      }

      if (
        status === TransactionStatus.failed ||
        status === TransactionStatus.dropped
      ) {
        const approved = approvedDepositsRef.current.get(transactionId);
        approvedDepositsRef.current.delete(transactionId);
        const operationId =
          approved?.operationId ??
          parseDepositOperationId(transactionMeta.requestId);

        if (isUserRejectedError(transactionMeta.error, '')) {
          markAbandoned(operationId);
          return;
        }

        const wasCommitted =
          Boolean(transactionMeta.hash ?? transactionMeta.submittedTime) ||
          hasDispatchedPayRoute(
            transactionMeta,
            Engine.context.TransactionController?.state?.transactions ?? [],
          );
        if (!approved && !wasCommitted) {
          return;
        }

        if (
          shownFailureTxIdsRef.current.has(transactionId) ||
          (operationId !== undefined &&
            (settledOperationIdsRef.current.has(operationId) ||
              shownFailureOperationIdsRef.current.has(operationId)))
        ) {
          return;
        }
        shownFailureTxIdsRef.current.add(transactionId);

        if (wasCommitted) {
          showDepositUnknownToast({
            host: hostFor(showToast),
            onTrack: trackTransaction(transactionMeta),
          });
          announcedFor(operationId);
          return;
        }

        if (operationId !== undefined) {
          shownFailureOperationIdsRef.current.add(operationId);
          settledOperationIdsRef.current.add(operationId);
        }

        const senderAddress = approved?.from ?? transactionMeta.txParams?.from;
        const onRetry = senderAddress
          ? buildRetryAction({
              venueId: approved?.venueId ?? KALSHI_VENUE_ID,
              senderAddress,
              network: approved?.network ?? BASE_DEPOSIT_NETWORK,
            })
          : undefined;
        showDepositFailedToast({ host: hostFor(showToast), onRetry });
        announcedFor(operationId);
      }
    },
    [announcedFor, buildRetryAction, hostFor, markAbandoned, trackTransaction],
  );

  const handleDepositResolved = useCallback(
    (payload: unknown, showToast: ToastRef['showToast']): void => {
      const { venueId, deposit } = payload as DepositResolvedPayload;
      const { operationId } = deposit;

      if (deposit.status === 'cancelled') {
        deleteApprovedByOperationId(operationId);
        markAbandoned(operationId);
        return;
      }

      if (abandonedOperationIdsRef.current.has(operationId)) {
        deleteApprovedByOperationId(operationId);
        return;
      }

      if (deposit.status === 'completed') {
        deleteApprovedByOperationId(operationId);
        settledOperationIdsRef.current.add(operationId);
        showDepositCompletedToast({
          host: hostFor(showToast),
          amount: deposit.amount,
          iconColor: theme.colors.success.default,
        });
        announcedFor(operationId);
        return;
      }

      if (deposit.status === 'failed') {
        let matchedApproved: ApprovedPayDeposit | undefined;
        for (const [txId, approved] of approvedDepositsRef.current.entries()) {
          if (approved.operationId === operationId) {
            matchedApproved = approved;
            approvedDepositsRef.current.delete(txId);
          }
        }

        if (shownFailureOperationIdsRef.current.has(operationId)) {
          return;
        }
        shownFailureOperationIdsRef.current.add(operationId);
        settledOperationIdsRef.current.add(operationId);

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

        showDepositFailedToast({ host: hostFor(showToast), onRetry });
        announcedFor(operationId);
        return;
      }

      deleteApprovedByOperationId(operationId);
    },
    [
      announcedFor,
      buildRetryAction,
      deleteApprovedByOperationId,
      hostFor,
      markAbandoned,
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
