import { useCallback, useEffect } from 'react';
import { useSelector } from 'react-redux';
import {
  TransactionMeta,
  hasTransactionType,
} from '@metamask/transaction-controller';
import Engine from '../../../../core/Engine';
import { RootState } from '../../../../reducers';
import { selectTransactionDataByTransactionId } from '../../../../selectors/transactionPayController';
import { isBridgeDepositTx } from '../../../../util/bridge/money-operations';
import { MONEY_ACCOUNT_DEPOSIT_TYPES } from '../../../Views/confirmations/constants/confirmations';
import { useTransactionPayIsMaxAmount } from '../../../Views/confirmations/hooks/pay/useTransactionPayData';
import { getMoneyAccountDepositAtomic } from '../utils/moneyAccountDepositAtomic';

/**
 * Keeps `TransactionPayController`'s `atomic` hint in sync for Money Account
 * deposits and returns an updater for `setIsMax` so `isMaxAmount` and `atomic`
 * land in the same config write without touching non-deposit flows.
 *
 * A non-EVM source, such as SOL, is always non-atomic: Core cannot embed the
 * vault calls in its quote, so it runs them as a second leg once the funds
 * settle.
 */
export function useMoneyAccountDepositAtomic({
  isNonEvmSource = false,
  payTokenAsset,
  transactionMeta,
}: {
  isNonEvmSource?: boolean;
  payTokenAsset?: { chainId: string; address: string };
  transactionMeta: TransactionMeta | undefined;
}): (config: { atomic?: boolean }, isMaxAmount: boolean) => void {
  const ownsAtomic = Boolean(
    transactionMeta &&
      hasTransactionType(transactionMeta, MONEY_ACCOUNT_DEPOSIT_TYPES) &&
      !(transactionMeta.batchId && isBridgeDepositTx(transactionMeta)),
  );
  const transactionId = transactionMeta?.id;
  const isMaxAmount = useTransactionPayIsMaxAmount();

  const maxAtomic = useSelector((state: RootState) =>
    getMoneyAccountDepositAtomic({
      state,
      transaction: transactionMeta,
      isMaxAmount: true,
      payToken: payTokenAsset,
    }),
  );
  const nonMaxAtomic = useSelector((state: RootState) =>
    getMoneyAccountDepositAtomic({
      state,
      transaction: transactionMeta,
      isMaxAmount: false,
      payToken: payTokenAsset,
    }),
  );

  const atomic = isNonEvmSource
    ? false
    : isMaxAmount
      ? maxAtomic
      : nonMaxAtomic;
  const currentAtomic = useSelector((state: RootState) =>
    ownsAtomic && transactionId
      ? selectTransactionDataByTransactionId(state, transactionId)?.atomic
      : undefined,
  );

  useEffect(() => {
    if (!ownsAtomic || !transactionId || currentAtomic === atomic) {
      return;
    }

    Engine.context.TransactionPayController.setTransactionConfig(
      transactionId,
      (config) => {
        config.atomic = atomic;
      },
    );
  }, [atomic, currentAtomic, ownsAtomic, transactionId]);

  return useCallback(
    (config: { atomic?: boolean }, nextIsMaxAmount: boolean) => {
      if (!ownsAtomic) {
        return;
      }
      if (isNonEvmSource) {
        config.atomic = false;
        return;
      }
      config.atomic = nextIsMaxAmount ? maxAtomic : nonMaxAtomic;
    },
    [isNonEvmSource, ownsAtomic, maxAtomic, nonMaxAtomic],
  );
}
