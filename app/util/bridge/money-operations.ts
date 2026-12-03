import type { TransactionMeta } from '@metamask/transaction-controller';
import Engine from '../../core/Engine';
import type { BridgeToken } from '../../components/UI/Bridge/types';
import { MoneyAccountAction } from '@metamask/bridge-controller';
import {
  getMatchingHistoryEntryForDepositTxMeta,
  getMatchingHistoryEntryForWithdrawTxMeta,
  getMatchingHistoryEntryForTxMeta,
  getMatchingHistoryEntryForApprovalTxMeta,
} from '@metamask/bridge-status-controller';

export const isBridgeDepositTx = (txMeta: TransactionMeta): boolean =>
  Boolean(
    getMatchingHistoryEntryForDepositTxMeta({
      txMeta,
      txHistory: Engine.context.BridgeStatusController.state.txHistory,
    }),
  );

export const isBridgeWithdrawTx = (txMeta: TransactionMeta): boolean =>
  Boolean(
    getMatchingHistoryEntryForWithdrawTxMeta({
      txMeta,
      txHistory: Engine.context.BridgeStatusController.state.txHistory,
    }),
  );

export const isPreDepositBridgeTx = (txMeta: TransactionMeta): boolean =>
  Boolean(
    Object.values(Engine.context.BridgeStatusController.state.txHistory).some(
      ({ next }) => {
        const matchesLocalBridgeTx = getMatchingHistoryEntryForTxMeta({
          txMeta,
          txHistory: Engine.context.BridgeStatusController.state.txHistory,
        });
        const matchesLocalApprovalTx = getMatchingHistoryEntryForApprovalTxMeta(
          {
            txMeta,
            txHistory: Engine.context.BridgeStatusController.state.txHistory,
          },
        );

        const hasPendingDeposit = next?.some(
          ({ operation }) => operation === MoneyAccountAction.Deposit,
        );

        return (
          matchesLocalBridgeTx && matchesLocalApprovalTx && hasPendingDeposit
        );
      },
    ),
  );

export const isPostWithdrawBridgeTx = (txMeta: TransactionMeta): boolean =>
  Boolean(
    Object.values(Engine.context.BridgeStatusController.state.txHistory).some(
      ({ withdrawTxMeta }) => {
        const matchesLocalBridgeTx = getMatchingHistoryEntryForTxMeta({
          txMeta,
          txHistory: Engine.context.BridgeStatusController.state.txHistory,
        });
        const matchesLocalApprovalTx = getMatchingHistoryEntryForApprovalTxMeta(
          {
            txMeta,
            txHistory: Engine.context.BridgeStatusController.state.txHistory,
          },
        );
        const hasCompletedWithdrawal = Boolean(withdrawTxMeta?.batchId);

        return (
          matchesLocalBridgeTx &&
          matchesLocalApprovalTx &&
          hasCompletedWithdrawal
        );
      },
    ),
  );

export const resolveMoneyAccountOperation = (
  srcToken?: BridgeToken,
  destToken?: BridgeToken,
): MoneyAccountAction | undefined => {
  const depositOperation = destToken?.isMoneyToken
    ? MoneyAccountAction.Deposit
    : undefined;
  return srcToken?.isMoneyToken
    ? MoneyAccountAction.Withdraw
    : depositOperation;
};
