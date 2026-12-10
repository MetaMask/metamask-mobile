import {
  TransactionMeta,
  hasTransactionType,
} from '@metamask/transaction-controller';
import type { RootState } from '../../../../reducers';
import {
  selectRelayAtomicMaxEnabled,
  selectRelayFixedSpread,
} from '../../../../selectors/featureFlagController/confirmations';
import { MONEY_ACCOUNT_DEPOSIT_TYPES } from '../../../Views/confirmations/constants/confirmations';
import { isSubsidizedRoute } from '../../../Views/confirmations/utils/relayFixedSpread';
import { getTokenAddress } from '../../../Views/confirmations/utils/transaction-pay';
import { isPremiumDepositCandidate } from './moneyAccountPremiumDeposit';

/**
 * Resolves the `TransactionPayController` `atomic` hint for a Money Account deposit.
 *
 * Max stays on the base vault, keeping atomic max on subsidized routes when
 * enabled (`undefined`) and forcing non-atomic (`false`) otherwise. Non-max
 * premium candidates force non-atomic (`false`) so Sentinel can sign the exact
 * settled mUSD amount on the second leg. Non-deposit transactions and standard
 * non-max deposits return `undefined`.
 */
export function getMoneyAccountDepositAtomic({
  isMaxAmount,
  payToken,
  state,
  transaction,
}: {
  isMaxAmount: boolean;
  payToken?: { chainId: string; address: string };
  state: RootState;
  transaction: TransactionMeta | undefined;
}): false | undefined {
  if (
    !transaction ||
    !hasTransactionType(transaction, MONEY_ACCOUNT_DEPOSIT_TYPES)
  ) {
    return undefined;
  }

  if (isMaxAmount) {
    if (!selectRelayAtomicMaxEnabled(state, transaction)) {
      return false;
    }
    const isFixedSpreadRoute = isSubsidizedRoute(
      selectRelayFixedSpread(state),
      {
        chainId: payToken?.chainId ?? '',
        address: payToken?.address ?? '',
      },
      {
        chainId: transaction.chainId,
        address: getTokenAddress(transaction) ?? '',
      },
    );
    return isFixedSpreadRoute ? undefined : false;
  }

  return isPremiumDepositCandidate(state, transaction.chainId)
    ? false
    : undefined;
}
