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

const getTxHistory = () =>
  Engine.context.BridgeStatusController.state.txHistory;

const getMatchedMoneyHistoryItem = (txMeta: TransactionMeta) => {
  const params = { txMeta, txHistory: getTxHistory() };
  return (getMatchingHistoryEntryForTxMeta(params) ??
    getMatchingHistoryEntryForApprovalTxMeta(params))?.[1];
};

export const isBridgeDepositTx = (txMeta: TransactionMeta): boolean =>
  Boolean(
    getMatchingHistoryEntryForDepositTxMeta({
      txMeta,
      txHistory: getTxHistory(),
    }),
  );

export const isBridgeWithdrawTx = (txMeta: TransactionMeta): boolean =>
  Boolean(
    getMatchingHistoryEntryForWithdrawTxMeta({
      txMeta,
      txHistory: getTxHistory(),
    }),
  );

export const isPreDepositBridgeTx = (txMeta: TransactionMeta): boolean =>
  Boolean(
    getMatchedMoneyHistoryItem(txMeta)?.next?.some(
      ({ operation }) => operation === MoneyAccountAction.Deposit,
    ),
  );

export const isPostWithdrawBridgeTx = (txMeta: TransactionMeta): boolean =>
  Boolean(getMatchedMoneyHistoryItem(txMeta)?.withdrawTxMeta?.batchId);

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
