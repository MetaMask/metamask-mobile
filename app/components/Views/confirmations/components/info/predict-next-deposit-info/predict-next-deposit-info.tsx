import React from 'react';
import { strings } from '../../../../../../../locales/i18n';
import { usePredictDepositConfirmation } from '../../../../../UI/PredictNext';
import {
  BASE_CHAIN_ID,
  BASE_USDC,
  PREDICT_CURRENCY,
} from '../../../constants/predict';
import { useAddToken } from '../../../hooks/tokens/useAddToken';
import { useTransactionMetadataRequest } from '../../../hooks/transactions/useTransactionMetadataRequest';
import useNavbar from '../../../hooks/ui/useNavbar';
import { CustomAmountInfo } from '../custom-amount-info';

/**
 * The PredictNext deposit: a USDC transfer on Base, entered in USD and paid
 * through MetaMask Pay. No Max key, as in the Predict deposit: Max fixes the
 * amount spent, and the transfer must deliver an exact amount.
 *
 * Add funds stays disabled until Continue has put the deposit's Funding Plan
 * into the transfer, with more than two minutes left on it.
 */
export function PredictNextDepositInfo() {
  const transactionMeta = useTransactionMetadataRequest();
  const deposit = usePredictDepositConfirmation(transactionMeta);

  useNavbar(strings('predict_next.deposit.title'));

  useAddToken({
    chainId: BASE_CHAIN_ID,
    decimals: BASE_USDC.decimals,
    name: BASE_USDC.name,
    symbol: BASE_USDC.symbol,
    tokenAddress: BASE_USDC.address,
  });

  return (
    <CustomAmountInfo
      currency={PREDICT_CURRENCY}
      disableConfirm={!deposit.isPredictDeposit || deposit.submit !== 'ready'}
      hidePayTokenAmount
    />
  );
}
