import React from 'react';
import { strings } from '../../../../../../../locales/i18n';
import {
  usePredictDepositConfirmation,
  type PredictDepositToken,
} from '../../../../../UI/PredictNext';
import { PREDICT_CURRENCY } from '../../../constants/predict';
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
 * Add funds stays disabled until Continue has put the deposit's Funding Plan
 * into the transfer, with more than two minutes left on it.
 */
export function PredictNextDepositInfo() {
  const transactionMeta = useTransactionMetadataRequest();
  const deposit = usePredictDepositConfirmation(transactionMeta);
  const isSubmitBlocked =
    !deposit.isPredictDeposit || deposit.submit !== 'ready';
  const { check: checkDepositSubmit } = usePredictDepositSubmitCheck({
    isSubmitBlocked,
  });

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
        currency={PREDICT_CURRENCY}
        disableConfirm={isSubmitBlocked}
        // Continue signs with the device key: only the user's tap may run it.
        disableDepositPrefill
        // $10 is exactly 10 USDC on Base.
        exactOutputAtPar
        hidePayTokenAmount
        // Continue creates the deposit again even for an unchanged amount.
        holdLoadingDuringCommit
      />
    </>
  );
}
