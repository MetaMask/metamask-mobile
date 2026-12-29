import { decodePaymentTokenAssetId } from '../../../../../util/transactions/payment-token';
import { shouldApplyGasFeeSponsorship } from '../../utils/transaction';
import { isMatchingPayToken } from '../../utils/transaction-pay';
import { useIsGaslessSupported } from '../gas/useIsGaslessSupported';
import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';
import { useHasInsufficientBalance } from '../useHasInsufficientBalance';
import { useTransactionPayRequiredTokens } from './useTransactionPayData';
import { useTransactionPayToken } from './useTransactionPayToken';

/**
 * Returns whether Max is supported for the current Predict deposit:
 * single-call deposits allow Max except when paying directly with the
 * target token without gas sponsorship and lacking native gas.
 */
export function usePredictDepositHasMax(): boolean {
  const transactionMeta = useTransactionMetadataRequest();
  const { payToken } = useTransactionPayToken();
  const requiredTokens = useTransactionPayRequiredTokens();
  const { hasInsufficientBalance } = useHasInsufficientBalance();
  const { isSupported: isGaslessSupported } = useIsGaslessSupported();

  const payTokenAsset = decodePaymentTokenAssetId(payToken);
  const primaryRequiredToken = requiredTokens?.find(
    (token) => !token.skipIfBalance,
  );
  const isPayingWithTargetToken = isMatchingPayToken(
    payTokenAsset,
    primaryRequiredToken,
  );
  const isGasSponsored = shouldApplyGasFeeSponsorship({
    transactionMeta,
    isGaslessSupported,
  });
  const isSingleTransaction =
    (transactionMeta?.nestedTransactions?.length ?? 0) <= 1;

  return (
    isSingleTransaction &&
    !(isPayingWithTargetToken && hasInsufficientBalance && !isGasSponsored)
  );
}
