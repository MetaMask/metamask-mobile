/* eslint-disable @typescript-eslint/naming-convention */
import React, { useMemo } from 'react';
import { Text, TextColor } from '@metamask/design-system-react-native';
import { isStrictHexString } from '@metamask/utils';
import { Box } from '../../../../../UI/Box/Box';
import {
  selectTransactionsByBatchId,
  selectTransactionsByIds,
} from '../../../../../../selectors/transactionController';
import { useSelector } from 'react-redux';
import { useTransactionDetails } from '../../../hooks/activity/useTransactionDetails';
import { useIsMoneyAccountContext } from '../../../hooks/activity/useIsMoneyAccountContext';
import { RootState } from '../../../../../../reducers';
import {
  TransactionMeta,
  TransactionStatus,
  TransactionType,
  hasTransactionType,
} from '@metamask/transaction-controller';
import { RELAY_DEPOSIT_TYPES } from '../../../constants/confirmations';
import {
  PERPS_DEPOSIT_TYPES,
  PERPS_WITHDRAW_TYPES,
} from '../../../../../../util/transactions/perps';
import { ProgressList } from '../../progress-list';
import { SourceHashSummaryLine } from './source-hash-summary-line';
import { DepositSummaryLine } from './deposit-summary-line';
import { ApprovalSummaryLine } from './approval-summary-line';
import { ReceiveSummaryLine } from './receive-summary-line';
import { DefaultSummaryLine } from './default-summary-line';
import { FiatOrderSummaryLine } from './fiat-order-summary-line';
import { strings } from '../../../../../../../locales/i18n';

export function TransactionDetailsSummary() {
  const { transactionMeta } = useTransactionDetails();
  const isMoneyContext = useIsMoneyAccountContext();
  const {
    batchId,
    id: transactionId,
    metamaskPay,
    requiredTransactionIds,
  } = transactionMeta;

  const batchTransactions = useSelector((state: RootState) =>
    selectTransactionsByBatchId(state, batchId ?? ''),
  );

  const batchTransactionIds = useMemo(
    () =>
      batchTransactions
        .filter((transaction) => transaction.id !== transactionId)
        .map((transaction) => transaction.id),
    [batchTransactions, transactionId],
  );

  const transactionIds = useMemo(
    () => [
      ...(requiredTransactionIds ?? []),
      ...(batchTransactionIds ?? []),
      transactionId,
    ],
    [requiredTransactionIds, batchTransactionIds, transactionId],
  );

  const allTransactions = useSelector((state: RootState) =>
    selectTransactionsByIds(state, transactionIds),
  );

  const transactions = allTransactions.filter(
    (transaction) =>
      (!isSkippedTransaction(transaction, transactionMeta) ||
        transaction.id === transactionId) &&
      !isDuplicateMoneyAccountDepositHash(transaction, transactionMeta),
  );

  const hasDepositTransactions =
    (requiredTransactionIds?.length ?? 0) > 0 || batchTransactionIds.length > 0;

  const { sourceHash, fiat } = metamaskPay ?? {};
  const { orderId: fiatOrderId } = fiat ?? {};

  // A non-EVM source hash, such as a Solana signature, has no EVM bridge line.
  const evmSourceHash =
    sourceHash && isStrictHexString(sourceHash) ? sourceHash : undefined;

  const showSourceHash = !hasDepositTransactions && evmSourceHash;

  const txCompletedCount = transactions.filter(
    (tx) => tx.status === TransactionStatus.confirmed,
  ).length;

  const parentConfirmed =
    transactionMeta.status === TransactionStatus.confirmed;

  // fiatOrderId (fiat deposits) and showSourceHash (perps/predict via polymarket)
  // are mutually exclusive — at most one extra completed step applies.
  const hasExtraCompletedStep =
    parentConfirmed && (Boolean(fiatOrderId) || showSourceHash);

  const completedCount = txCompletedCount + (hasExtraCompletedStep ? 1 : 0);

  const hasMultipleSteps =
    transactions.length > 1 || Boolean(fiatOrderId) || Boolean(showSourceHash);

  let heading: string | undefined;

  if (!isMoneyContext) {
    heading = strings('transaction_details.label.summary');
  } else if (hasMultipleSteps) {
    heading = strings('transaction_details.label.steps_completed', {
      count: completedCount,
    });
  }

  return (
    <Box gap={12}>
      {heading ? (
        <Text color={TextColor.TextAlternative}>{heading}</Text>
      ) : null}
      <ProgressList
        showConnectors={false}
        variant={isMoneyContext ? 'dot' : 'status-icon'}
      >
        {fiatOrderId ? (
          <FiatOrderSummaryLine parentTransaction={transactionMeta} />
        ) : null}
        {showSourceHash ? (
          <SourceHashSummaryLine
            parentTransaction={transactionMeta}
            sourceHash={evmSourceHash}
          />
        ) : null}
        {transactions.map((transaction) => (
          <SummaryLine
            key={transaction.id}
            transactionMeta={transaction}
            parentTransaction={transactionMeta}
          />
        ))}
      </ProgressList>
    </Box>
  );
}

function SummaryLine({
  transactionMeta,
  parentTransaction,
}: {
  transactionMeta: TransactionMeta;
  parentTransaction: TransactionMeta;
}) {
  if (hasTransactionType(transactionMeta, RELAY_DEPOSIT_TYPES)) {
    return (
      <DepositSummaryLine
        transactionMeta={transactionMeta}
        parentTransaction={parentTransaction}
      />
    );
  }

  if (transactionMeta.type === TransactionType.tokenMethodApprove) {
    return <ApprovalSummaryLine transactionMeta={transactionMeta} />;
  }

  if (
    hasTransactionType(transactionMeta, [
      TransactionType.moneyAccountDeposit,
      ...PERPS_DEPOSIT_TYPES,
      ...PERPS_WITHDRAW_TYPES,
      TransactionType.predictDeposit,
      TransactionType.musdConversion,
      TransactionType.predictWithdraw,
    ])
  ) {
    return <ReceiveSummaryLine transactionMeta={transactionMeta} />;
  }

  return <DefaultSummaryLine transactionMeta={transactionMeta} />;
}

function isSkippedTransaction(
  transaction: TransactionMeta,
  parentTransaction: TransactionMeta,
): boolean {
  return (
    hasTransactionType(parentTransaction, [TransactionType.musdConversion]) &&
    !hasTransactionType(transaction, RELAY_DEPOSIT_TYPES)
  );
}

/**
 * Money Account deposit publish copies the vault/relay hash onto the parent.
 * The child is a separate transaction with that same hash and no step label,
 * so it shows up as a second "Transaction" link to the same on-chain tx.
 */
function isDuplicateMoneyAccountDepositHash(
  transaction: TransactionMeta,
  parentTransaction: TransactionMeta,
): boolean {
  if (transaction.id === parentTransaction.id) {
    return false;
  }

  if (
    !hasTransactionType(parentTransaction, [
      TransactionType.moneyAccountDeposit,
    ])
  ) {
    return false;
  }

  const parentHash = getLinkableTransactionHash(parentTransaction.hash);
  const transactionHash = getLinkableTransactionHash(transaction.hash);

  return (
    parentHash !== undefined &&
    transactionHash !== undefined &&
    parentHash === transactionHash
  );
}

function getLinkableTransactionHash(
  hash: string | undefined,
): string | undefined {
  if (!hash || hash === '0x' || hash === '0x0') {
    return undefined;
  }

  return hash.toLowerCase();
}
