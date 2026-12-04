import { useSelector } from 'react-redux';
import {
  TransactionType,
  hasTransactionType,
} from '@metamask/transaction-controller';
import { useTransactionPayToken } from './useTransactionPayToken';
import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';
import { selectRelayFixedSpread } from '../../../../../selectors/featureFlagController/confirmations';
import { isSubsidizedSource } from '../../utils/relayFixedSpread';
import { decodePaymentTokenAssetId } from '../../../../../util/transactions/payment-token';
import { MONEY_ACCOUNT_DEPOSIT_TYPES } from '../../constants/confirmations';

const MONEY_ACCOUNT_TRANSACTION_TYPES: TransactionType[] = [
  ...MONEY_ACCOUNT_DEPOSIT_TYPES,
  TransactionType.moneyAccountWithdraw,
];

export function useMoneyNoFeeTokens(): { isMoneyNoFeeToken: boolean } {
  const transactionMeta = useTransactionMetadataRequest();
  const { payToken } = useTransactionPayToken();
  const relayFixedSpread = useSelector(selectRelayFixedSpread);

  const isMoneyAccountTransaction = hasTransactionType(
    transactionMeta,
    MONEY_ACCOUNT_TRANSACTION_TYPES,
  );

  const payTokenAsset = decodePaymentTokenAssetId(payToken);

  if (!isMoneyAccountTransaction || !payTokenAsset) {
    return { isMoneyNoFeeToken: false };
  }

  return {
    isMoneyNoFeeToken: isSubsidizedSource(relayFixedSpread, payTokenAsset),
  };
}
