import React, { useMemo } from 'react';
import { TransactionDetailsRow } from '../transaction-details-row/transaction-details-row';
import { useTransactionDetails } from '../../../hooks/activity/useTransactionDetails';
import { strings } from '../../../../../../../locales/i18n';
import {
  TransactionType,
  hasTransactionType,
} from '@metamask/transaction-controller';
import { useFeeCalculations } from '../../../hooks/gas/useFeeCalculations';
import { BigNumber } from 'bignumber.js';
import { TransactionDetailsSelectorIDs } from '../TransactionDetailsModal.testIds';
import { usePayFiatFormatter } from '../../../hooks/pay/usePayFiatFormatter';
import { Text } from '@metamask/design-system-react-native';
import { PERPS_WITHDRAW_TYPES } from '../../../../../../util/transactions/perps';

const FALLBACK_TYPES = [
  TransactionType.moneyAccountWithdraw,
  ...PERPS_WITHDRAW_TYPES,
  TransactionType.predictClaim,
  TransactionType.predictWithdraw,
  TransactionType.musdClaim,
  TransactionType.revokeDelegation,
];

export function TransactionDetailsNetworkFeeRow() {
  const formatFiat = usePayFiatFormatter();
  const { transactionMeta } = useTransactionDetails();
  const { estimatedFeeFiatPrecise } = useFeeCalculations(transactionMeta);

  const { metamaskPay } = transactionMeta;
  const { networkFeeFiat: payNetworkFeeFiat } = metamaskPay || {};

  const networkFee = payNetworkFeeFiat ?? estimatedFeeFiatPrecise;

  const networkFeeFormatted = useMemo(
    () => formatFiat(new BigNumber(networkFee ?? 0)),
    [formatFiat, networkFee],
  );

  if (
    !payNetworkFeeFiat &&
    !hasTransactionType(transactionMeta, FALLBACK_TYPES)
  ) {
    return null;
  }

  return (
    <TransactionDetailsRow
      label={strings('transaction_details.label.network_fee')}
    >
      <Text testID={TransactionDetailsSelectorIDs.NETWORK_FEE}>
        {networkFeeFormatted}
      </Text>
    </TransactionDetailsRow>
  );
}
