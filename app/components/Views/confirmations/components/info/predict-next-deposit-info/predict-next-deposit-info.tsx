import React, { useCallback } from 'react';
import { strings } from '../../../../../../../locales/i18n';
import {
  preparePredictDepositTransfer,
  usePredictDepositConfirmation,
  type PredictDepositToken,
} from '../../../../../UI/PredictNext';
import { PREDICT_CURRENCY } from '../../../constants/predict';
import { usePredictDepositAlerts } from '../../../hooks/alerts/usePredictDepositAlerts';
import { usePredictDepositSubmitCheck } from '../../../hooks/pay/usePredictDepositSubmitCheck';
import { useAddToken } from '../../../hooks/tokens/useAddToken';
import { useTransactionMetadataRequest } from '../../../hooks/transactions/useTransactionMetadataRequest';
import useNavbar from '../../../hooks/ui/useNavbar';
import { CustomAmountInfo } from '../custom-amount-info';

function AddDepositToken({ token }: Readonly<{ token: PredictDepositToken }>) {
  useAddToken({
    chainId: token.chainId,
    decimals: token.decimals,
    name: token.name,
    symbol: token.symbol,
    tokenAddress: token.tokenAddress,
  });

  return null;
}

/**
 * The PredictNext deposit: a USDC transfer, entered in USD and paid through
 * MetaMask Pay. No Max key, as in the Predict deposit: Max fixes the amount
 * spent, and the transfer must deliver an exact amount.
 *
 * Continue creates the deposit for the amount and writes the transfer that
 * pays it. Add funds stays disabled until Continue has put the deposit's
 * Funding Plan into the transfer, with more than two minutes left on it.
 * `usePredictDepositAlerts` explains a block the user can act on: an
 * account that needs MFA, an amount under the minimum, an expiring plan.
 */
export function PredictNextDepositInfo() {
  const transactionMeta = useTransactionMetadataRequest();
  const deposit = usePredictDepositConfirmation(transactionMeta);
  const isSubmitBlocked =
    !deposit.isPredictDeposit || deposit.submit !== 'ready';
  const { check: checkDepositSubmit } = usePredictDepositSubmitCheck({
    isSubmitBlocked,
  });
  const depositAlerts = usePredictDepositAlerts(deposit);

  // Continue signs with the device key, so only the user's tap may run it:
  // as `commitAmount` it is the only writer of the amount. It runs even for
  // an unchanged amount, since it creates the deposit again.
  const commitDepositAmount = useCallback(
    async (amountHuman: string): Promise<boolean> => {
      if (!transactionMeta) {
        return false;
      }
      const { superseded } = await preparePredictDepositTransfer(
        transactionMeta,
        amountHuman,
      );
      return !superseded;
    },
    [transactionMeta],
  );

  useNavbar(strings('predict_next.deposit.title'));

  return (
    <>
      {deposit.isPredictDeposit && (
        <AddDepositToken token={deposit.depositToken} />
      )}
      <CustomAmountInfo
        // PredictNext errors are already the copy to show.
        amountUpdateErrorPrefix={null}
        beforeConfirm={checkDepositSubmit}
        commitAmount={commitDepositAmount}
        currency={PREDICT_CURRENCY}
        disableConfirm={isSubmitBlocked}
        // A prefill would run Continue on its own.
        disableDepositPrefill
        // $10 is exactly 10 USDC on Base.
        exactOutputAtPar
        flowAlerts={depositAlerts}
        hidePayTokenAmount
      />
    </>
  );
}
