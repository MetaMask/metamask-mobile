import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import {
  TransactionStatus,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import type { ToastRegistration } from '../../../../Nav/App/ControllerEventToastBridge';
import BigNumber from 'bignumber.js';
import useMoneyToasts, {
  type MoneyToastOptions,
  type MoneyToastOptionsConfig,
} from '../../../Money/hooks/useMoneyToasts';
import { moneyFormatUsd } from '../../../Money/utils/moneyFormatFiat';
import { registerNotificationSkipPredicate } from '../../../../../core/notificationSkipPredicates';
import { store } from '../../../../../store';
import {
  hasPendingDepositTx,
  hasPendingSwapTx,
  resolveLocalBridgeHistoryItem,
} from '../../../../../util/bridge/money-operations';
import { shouldShowMoneyFirstTimeDepositAnimation } from '../../../Money/utils/firstTimeDeposit';
import { isBridgeActivity } from '../../../Money/utils/moneyTransactionGuards';
import { MoneyAccountAction, StatusTypes } from '@metamask/bridge-controller';
import type { BridgeHistoryItem } from '@metamask/bridge-status-controller';
import Engine from '../../../../../core/Engine';
import { navigateToMoneyHomeRoute } from '../../../Money/navigation/navigateToMoneyHome';
import { strings } from '../../../../../../locales/i18n';
import {
  Text,
  TextButton,
  TextVariant,
  Box,
  BoxFlexDirection,
} from '@metamask/design-system-react-native';

const COMPLETED_STATUSES: TransactionStatus[] = [TransactionStatus.confirmed];

const getTxHistory = (payload: unknown) => {
  if (!payload || typeof payload !== 'object') {
    return undefined;
  }
  return 'txHistory' in payload
    ? (payload.txHistory as Record<string, BridgeHistoryItem>)
    : undefined;
};

const getTransactionMeta = (payload: unknown): TransactionMeta | undefined => {
  if (!payload || typeof payload !== 'object') {
    return undefined;
  }
  if ('transactionMeta' in payload) {
    return (payload as { transactionMeta: TransactionMeta }).transactionMeta;
  }
  if ('id' in payload && 'status' in payload) {
    return payload as TransactionMeta;
  }
  return undefined;
};

/**
 * Use initial segment's identifier as toastId to dedupe toasts

 * @returns toastId
 */
const getToastId = (historyItem: BridgeHistoryItem) =>
  historyItem.quoteId ??
  historyItem.batchId ??
  historyItem.withdrawTxMeta?.batchId ??
  historyItem.txMetaId ??
  historyItem.actionId;

const formatHistoryAmountFiat = (
  amountSentInUsd: string | undefined,
): string | undefined => {
  if (!amountSentInUsd) {
    return undefined;
  }
  const amountValue = new BigNumber(amountSentInUsd);
  return amountValue.isNaN() ? undefined : moneyFormatUsd(amountValue);
};

const getAccountName = (historyItem: BridgeHistoryItem) => {
  const evmAddress =
    historyItem.quote?.destWalletAddress ?? historyItem.quote?.walletAddress;
  const account = evmAddress
    ? Engine.context.AccountsController.getAccountByAddress(evmAddress)
    : undefined;
  const context = account
    ? Engine.context.AccountTreeController.getAccountContext(account.id)
    : undefined;
  const accountName = context
    ? Engine.context.AccountTreeController.getAccountGroupObject(
        context.groupId,
      )?.metadata.name
    : undefined;

  return accountName;
};

// Shows failed toast if any segment fails
const showFailedToast = (
  toastId: string,
  operation: MoneyAccountAction,
  moneyToastOptions: MoneyToastOptionsConfig,
  showOnce: (key: 'failed', id: string, options: MoneyToastOptions) => void,
) => {
  showOnce(
    'failed',
    toastId,
    moneyToastOptions[operation].failed({ intent: 'swap' }),
  );
};

const showPendingToast = (
  toastId: string,
  operation: MoneyAccountAction,
  moneyToastOptions: MoneyToastOptionsConfig,
  showOnce: (
    key: 'in-progress',
    id: string,
    options: MoneyToastOptions,
  ) => void,
) => {
  showOnce(
    'in-progress',
    toastId,
    moneyToastOptions[operation].inProgress({ intent: 'swap' }),
  );
};

// Shows success toast if all segments are confirmed
const showCompleteToast = (
  historyItem: BridgeHistoryItem,
  toastId: string,
  amountFiat: string | undefined,
  moneyToastOptions: MoneyToastOptionsConfig,
  showOnce: (key: 'success', id: string, options: MoneyToastOptions) => void,
  closeToast: () => void,
  shownToasts: Set<string>,
  trackedToastIds: Set<string>,
) => {
  // BridgeStatusController can mark the history item complete before the
  // deposit segment is confirmed.
  if (historyItem.next?.length) {
    return;
  }

  if (historyItem.depositTxMeta) {
    const depositTxMeta = historyItem.depositTxMeta;
    const depositTx = depositTxMeta.batchId
      ? Engine.context.TransactionController.state.transactions.find(
          (transaction) => transaction.batchId === depositTxMeta.batchId,
        )
      : undefined;

    // Submission can fail before the next tx is added to TransactionController
    if (!depositTx) {
      return;
    }
    if (!COMPLETED_STATUSES.includes(depositTx.status)) {
      return;
    }

    if (shouldShowMoneyFirstTimeDepositAnimation(store.getState(), depositTx)) {
      if (shownToasts.has(`${toastId}-in-progress`)) {
        closeToast();
      }
      shownToasts.add(`${toastId}-success`);
      trackedToastIds.delete(toastId);
      return;
    }

    showOnce('success', toastId, {
      ...moneyToastOptions.deposit.success({
        amountFiat,
        intent: 'swap',
      }),
      description: (
        <Box flexDirection={BoxFlexDirection.Column} gap={1}>
          <Text variant={TextVariant.BodySm}>
            {strings('money.toasts.deposit_success_body_swap', {
              amount: amountFiat,
            })}
          </Text>
          <TextButton
            variant={TextVariant.BodySm}
            onPress={() => navigateToMoneyHomeRoute()}
          >
            {strings('money.toasts.deposit_success_action_button_label_swap')}
          </TextButton>
        </Box>
      ),
    });
    return;
  }

  showOnce(
    'success',
    toastId,
    moneyToastOptions.withdraw.success({
      intent: 'swap',
      amountFiat,
      accountName: getAccountName(historyItem),
      destination: historyItem.quote?.destAsset?.symbol,
    }),
  );
};

/**
 * This hook orchestrates toasts for local swaps to and from Money.
 * @description This hook registers toasts for local swaps to and from Money.
 * @returns toast registrations for TransactionController and BridgeStatusController events
 */
export const useBridgeToastRegistrations = (): ToastRegistration[] => {
  const { showToast, closeToast, MoneyToastOptions } = useMoneyToasts();
  const shownToasts = useRef(new Set<string>());
  const trackedToastIds = useRef(new Set<string>());

  useEffect(() => {
    const toastIds = trackedToastIds.current;
    const unregister = registerNotificationSkipPredicate(
      (transactionMeta?: TransactionMeta) =>
        transactionMeta ? isBridgeActivity(transactionMeta) : false,
    );
    return () => {
      unregister();
      toastIds.clear();
    };
  }, []);

  const showOnce = useCallback(
    (
      key: 'success' | 'failed' | 'in-progress',
      toastId: string,
      options: MoneyToastOptions,
    ) => {
      const toastKey = `${toastId}-${key}`;
      if (shownToasts.current.has(toastKey)) {
        return;
      }

      shownToasts.current.add(toastKey);
      showToast(options);

      // Stop tracking the toastId when the transaction is completed or failed
      const terminalStatuses = ['success', 'failed'];
      if (terminalStatuses.includes(key)) {
        trackedToastIds.current.delete(toastId);
      }
    },
    [showToast],
  );

  /**
   * Starts tracking the transaction's toastId when it's added to the TransactionController
   */
  const handleNewBridgeTx = useCallback((payload: unknown) => {
    const transactionMeta = getTransactionMeta(payload);
    if (!transactionMeta) {
      return;
    }

    const historyItem = resolveLocalBridgeHistoryItem(transactionMeta);
    if (historyItem) {
      const toastId = getToastId(historyItem);
      toastId && trackedToastIds.current.add(toastId);
    }
  }, []);

  const handleHistoryStatusUpdated = useCallback(
    (payload: unknown) => {
      const txHistory = getTxHistory(payload);
      if (!txHistory) {
        return;
      }

      const activeHistoryItems = Object.values(txHistory).flatMap(
        (historyItem) => {
          const toastId = getToastId(historyItem);
          const hasPendingDeposit = hasPendingDepositTx(historyItem);
          const hasPendingSwap = hasPendingSwapTx(historyItem);
          if (
            !toastId ||
            !trackedToastIds.current.has(toastId) ||
            (!hasPendingDeposit && !hasPendingSwap)
          ) {
            return [];
          }

          return [
            {
              historyItem,
              toastId,
              operation: hasPendingDeposit
                ? MoneyAccountAction.Deposit
                : MoneyAccountAction.Withdraw,
            },
          ];
        },
      );

      // A tx can be submitted before the last one settles so we need to track the toastId for each history item
      activeHistoryItems.forEach(({ historyItem, toastId, operation }) => {
        const amountFiat = formatHistoryAmountFiat(
          historyItem.pricingData?.amountSentInUsd,
        );
        const status = historyItem.status.status;

        if (status === StatusTypes.FAILED) {
          showFailedToast(toastId, operation, MoneyToastOptions, showOnce);
          return;
        }

        if (!status || status === StatusTypes.PENDING) {
          showPendingToast(toastId, operation, MoneyToastOptions, showOnce);
          return;
        }

        if (status === StatusTypes.COMPLETE) {
          showCompleteToast(
            historyItem,
            toastId,
            amountFiat,
            MoneyToastOptions,
            showOnce,
            closeToast,
            shownToasts.current,
            trackedToastIds.current,
          );
        }
      });
    },
    [MoneyToastOptions, closeToast, showOnce],
  );

  return useMemo(
    () => [
      {
        eventName: 'TransactionController:transactionStatusUpdated',
        handler: handleNewBridgeTx,
      },
      {
        eventName: 'BridgeStatusController:stateChange',
        handler: handleHistoryStatusUpdated,
      },
    ],
    [handleNewBridgeTx, handleHistoryStatusUpdated],
  );
};
