import { Linking } from 'react-native';
import {
  TransactionStatus,
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import { strings } from '../../../../../locales/i18n';
import type { DepositRefusal } from '../funding/deposit/depositRefusal';
import { RPC } from '../../../../constants/network';
import Engine from '../../../../core/Engine';
import NavigationService from '../../../../core/NavigationService';
import ReduxService from '../../../../core/redux';
import { selectSelectedInternalAccountAddress } from '../../../../selectors/accountsController';
import { selectNetworkConfigurations } from '../../../../selectors/networkController';
import { isUserRejectedError } from '../../../../util/errorHandling/isUserRejectedError';
import { navigateToTransactionDetails } from '../../../../util/navigation/navigateToTransactionDetails';
import {
  findBlockExplorerUrlForChain,
  getBlockExplorerTxUrl,
} from '../../../../util/networks';
import {
  hasDispatchedPayRoute,
  isValidTxHash,
} from '../funding/deposit/reconcileDepositTransfer';
import type { PredictFundingServiceDepositResolvedEvent } from '../services/PredictFundingService';
import {
  showDepositFailedToast,
  showDepositPendingToast,
  showDepositUnknownToast,
} from './depositToasts';

interface TrackingHash {
  hash: string;
  chainId: string;
}
export interface PayDepositSubmissionObserver {
  showPending: (hash: TrackingHash) => void;
  getTrackingHash: () => TrackingHash | undefined;
  isResolved: () => boolean;
  stop: () => void;
}

/** Track the Pay parent by ID; the Activity list need not contain a row for it. */
const trackPayDeposit = (
  transactionId: string,
  fallback?: TrackingHash,
): void => {
  const { transactions } = Engine.context.TransactionController.state;
  if (transactions.some(({ id }) => id === transactionId)) {
    navigateToTransactionDetails(NavigationService.navigation, {
      transactionId,
    });
    return;
  }

  // If the wallet no longer has the transaction, its details screen is empty.
  if (fallback && isValidTxHash(fallback.hash)) {
    try {
      const explorer = findBlockExplorerUrlForChain(
        fallback.chainId,
        selectNetworkConfigurations(ReduxService.store.getState()),
      );
      const { url } = getBlockExplorerTxUrl(RPC, fallback.hash, explorer);
      if (url) {
        Linking.openURL(url).catch(() =>
          navigateToTransactionDetails(NavigationService.navigation),
        );
        return;
      }
    } catch {
      // Malformed custom explorer URLs fall back to Activity.
    }
  }
  navigateToTransactionDetails(NavigationService.navigation);
};

/** One pending toast per live Pay attempt, never replayed during recovery. */
export const watchPayDepositSubmission = (
  transactionId: string,
  getOperationId: () => string | undefined,
): PayDepositSubmissionObserver => {
  const messenger = Engine.controllerMessenger;
  let trackingHash: TrackingHash | undefined;
  let shown = false;
  let resolvedOperationId: string | undefined;
  const onDepositResolved = ({
    deposit,
  }: PredictFundingServiceDepositResolvedEvent['payload'][0]): void => {
    if (deposit.operationId === getOperationId()) {
      resolvedOperationId = deposit.operationId;
    }
  };
  const isResolved = (): boolean =>
    resolvedOperationId !== undefined &&
    resolvedOperationId === getOperationId();
  const showPending = (hash: TrackingHash): void => {
    if (isResolved()) {
      return;
    }
    trackingHash = hash;
    if (!shown) {
      shown = true;
      showDepositPendingToast({
        onTrack: () => trackPayDeposit(transactionId, trackingHash),
      });
    }
  };
  // Relay's parent does not get its hash until settlement. Its source hash
  // (or a submitted source leg) tells us that the route is already in flight.
  const onStateChange = ({
    transactions,
  }: {
    transactions: readonly TransactionMeta[];
  }): void => {
    if (shown) {
      return;
    }
    const parent = transactions.find(({ id }) => id === transactionId);
    if (parent?.type !== TransactionType.predictKalshiDeposit) {
      return;
    }
    const { sourceHash, chainId } = parent.metamaskPay ?? {};
    if (isValidTxHash(sourceHash) && chainId) {
      showPending({ hash: sourceHash, chainId });
      return;
    }
    const source = transactions.find(
      ({ id, hash, status, type }) =>
        parent.requiredTransactionIds?.includes(id) &&
        isValidTxHash(hash) &&
        type !== TransactionType.tokenMethodApprove &&
        (status === TransactionStatus.submitted ||
          status === TransactionStatus.confirmed),
    );
    if (source && isValidTxHash(source.hash)) {
      showPending({ hash: source.hash, chainId: source.chainId });
    }
  };
  messenger.subscribe('TransactionController:stateChange', onStateChange);
  messenger.subscribe(
    'PredictFundingService:depositResolved',
    onDepositResolved,
  );
  return {
    showPending,
    getTrackingHash: () => trackingHash,
    isResolved,
    stop: () => {
      messenger.unsubscribe('TransactionController:stateChange', onStateChange);
      messenger.unsubscribe(
        'PredictFundingService:depositResolved',
        onDepositResolved,
      );
    },
  };
};

/** An accepted route may still pay even if the wallet cannot finish tracking it. */
export const notifyPayDepositUnknown = (
  transactionId: string,
  fallback?: TrackingHash,
): void => {
  showDepositUnknownToast({
    onTrack: () => trackPayDeposit(transactionId, fallback),
  });
};

/** Offer a new attempt only for the same funding wallet, never auto-submit. */
export const notifyPayDepositFailed = (
  from: string,
  retry: () => void,
  description?: string,
): void => {
  const isFundingWalletSelected = (): boolean =>
    selectSelectedInternalAccountAddress(
      ReduxService.store.getState(),
    )?.toLowerCase() === from.toLowerCase();
  showDepositFailedToast({
    ...(description === undefined ? {} : { description }),
    onRetry: isFundingWalletSelected()
      ? (): void => {
          if (isFundingWalletSelected()) {
            retry();
          }
        }
      : undefined,
  });
};

/** The signing boundary stopped the transfer. Retry only after cancellation. */
export function notifyPayDepositSigningRefused(
  refusal: DepositRefusal,
  cancelled: boolean,
  from: string,
  retry: () => void,
): void {
  const key =
    refusal === 'address_expired' ? 'approval_offer_expired' : refusal;
  if (!cancelled) {
    showDepositFailedToast({
      description: strings('predict_next.deposit.approval_cancel_failed'),
    });
  } else if (refusal === 'verification_unavailable') {
    showDepositFailedToast({
      description: strings(`predict_next.deposit.${key}`),
    });
  } else {
    notifyPayDepositFailed(from, retry, strings(`predict_next.deposit.${key}`));
  }
}

/** A rejected submit is safe only if the wallet still shows an unsent failure. */
export const classifyPayDepositSubmitError = (
  error: unknown,
  transaction: TransactionMeta | undefined,
  transactions: readonly TransactionMeta[],
  observedSubmission: boolean,
): 'rejected' | 'failed' | 'unknown' => {
  // A signer can reject a later leg after an earlier one went out, so a
  // rejection only stays silent when nothing was sent.
  const wasSent =
    observedSubmission ||
    Boolean(transaction?.hash) ||
    Boolean(transaction?.rawTx) ||
    transaction?.status === TransactionStatus.signed ||
    (transaction !== undefined &&
      hasDispatchedPayRoute(transaction, transactions));
  if (
    !wasSent &&
    (isUserRejectedError(error, '') ||
      transaction?.status === TransactionStatus.rejected)
  ) {
    return 'rejected';
  }
  return !wasSent && transaction?.status === TransactionStatus.failed
    ? 'failed'
    : 'unknown';
};
