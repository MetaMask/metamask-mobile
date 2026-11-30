import React from 'react';
import useNavbar from '../../../hooks/ui/useNavbar';
import { CustomAmountInfo } from '../custom-amount-info';
import { strings } from '../../../../../../../locales/i18n';
import { POLYGON_PUSD, PREDICT_CURRENCY } from '../../../constants/predict';
import { useAddToken } from '../../../hooks/tokens/useAddToken';
import { CHAIN_IDS } from '@metamask/transaction-controller';
import { useDefaultPaySelectedSection } from '../../../hooks/pay/useDefaultPaySelectedSection';
import { useParams } from '../../../../../../util/navigation/navUtils';
import {
  ConfirmationParams,
  PayWithOption,
} from '../../confirm/confirm-component';
import { useTransactionMetadataRequest } from '../../../hooks/transactions/useTransactionMetadataRequest';
import { useTransactionPayToken } from '../../../hooks/pay/useTransactionPayToken';
import { useTransactionPayRequiredTokens } from '../../../hooks/pay/useTransactionPayData';
import { useHasInsufficientBalance } from '../../../hooks/useHasInsufficientBalance';
import { useIsGaslessSupported } from '../../../hooks/gas/useIsGaslessSupported';
import { decodePaymentTokenAssetId } from '../../../../../../util/transactions/payment-token';
import { isMatchingPayToken } from '../../../utils/transaction-pay';
import { shouldApplyGasFeeSponsorship } from '../../../utils/transaction';

export function PredictDepositInfo() {
  const { payWithOption } = useParams<ConfirmationParams>({});
  const title =
    payWithOption === PayWithOption.MoneyAccount
      ? strings('predict.send_to_predictions')
      : strings('confirm.title.predict_deposit');

  useNavbar(title);
  useDefaultPaySelectedSection();

  useAddToken({
    chainId: CHAIN_IDS.POLYGON,
    decimals: POLYGON_PUSD.decimals,
    name: POLYGON_PUSD.name,
    symbol: POLYGON_PUSD.symbol,
    tokenAddress: POLYGON_PUSD.address,
  });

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

  // Multi-tx batches and unsponsored same-token pUSD without POL fall back to 90%.
  const hasMax =
    isSingleTransaction &&
    !(isPayingWithTargetToken && hasInsufficientBalance && !isGasSponsored);

  return <CustomAmountInfo currency={PREDICT_CURRENCY} hasMax={hasMax} />;
}
