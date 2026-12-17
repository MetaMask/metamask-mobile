import type { TransactionMeta } from '@metamask/transaction-controller';
import Engine from '../../core/Engine';
import type { BridgeToken } from '../../components/UI/Bridge/types';
import { MoneyAccountAction } from '@metamask/bridge-controller';
import {
  getMatchingHistoryEntryForDepositTxMeta,
  getMatchingHistoryEntryForWithdrawTxMeta,
  getMatchingHistoryEntryForTxMeta,
  getMatchingHistoryEntryForApprovalTxMeta,
  type BridgeHistoryItem,
} from '@metamask/bridge-status-controller';

const getTxHistory = () =>
  Engine.context?.BridgeStatusController?.state?.txHistory ?? {};

export const isBridgeDepositTx = (transaction: TransactionMeta): boolean =>
  Boolean(
    getMatchingHistoryEntryForDepositTxMeta({
      txMeta: transaction,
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

export const resolveLocalBridgeHistoryItem = (
  txMeta: TransactionMeta,
): BridgeHistoryItem | undefined => {
  const params = { txMeta, txHistory: getTxHistory() };
  return (getMatchingHistoryEntryForDepositTxMeta(params) ??
    getMatchingHistoryEntryForTxMeta(params) ??
    getMatchingHistoryEntryForApprovalTxMeta(params) ??
    getMatchingHistoryEntryForWithdrawTxMeta(params))?.[1];
};

export const hasPendingDepositTx = ({
  next,
  depositTxMeta,
}: BridgeHistoryItem): boolean =>
  Boolean(
    depositTxMeta ??
      next?.some(({ operation }) => operation === MoneyAccountAction.Deposit),
  );

export const hasPendingSwapTx = ({
  next,
  withdrawTxMeta,
}: BridgeHistoryItem): boolean =>
  Boolean(
    withdrawTxMeta ?? next?.some(({ operation }) => operation === 'swap'),
  );
