import React, { useMemo } from 'react';
import { View } from 'react-native';
import { useTransactionPayToken } from '../../hooks/pay/useTransactionPayToken';
import { BigNumber } from 'bignumber.js';
import { formatAmount } from '../../../../UI/SimulationDetails/formatAmount';
import I18n from '../../../../../../locales/i18n';
import { useTokenFiatRates } from '../../hooks/tokens/useTokenFiatRates';
import { Hex } from 'viem';
import { useTransactionMetadataRequest } from '../../hooks/transactions/useTransactionMetadataRequest';
import { Skeleton } from '../../../../../component-library/components-temp/Skeleton';
import { getTokenAddress } from '../../utils/transaction-pay';
import { isTransactionPayWithdraw } from '../../utils/transaction';
import {
  TransactionType,
  hasTransactionType,
} from '@metamask/transaction-controller';
import {
  Text,
  TextVariant,
  TextColor,
} from '@metamask/design-system-react-native';
import { decodePaymentTokenAssetId } from '../../../../../util/transactions/payment-token';
import { MONEY_ACCOUNT_DEPOSIT_TYPES } from '../../constants/confirmations';

export interface PayTokenAmountProps {
  amountHuman: string;
  disabled?: boolean;
}

export function PayTokenAmount({ amountHuman, disabled }: PayTokenAmountProps) {
  const transaction = useTransactionMetadataRequest();
  const { chainId } = transaction ?? { chainId: '0x0' };
  const { payToken } = useTransactionPayToken();
  const payTokenAsset = decodePaymentTokenAssetId(payToken);
  const targetTokenAddress = getTokenAddress(transaction);
  const isWithdraw = isTransactionPayWithdraw(transaction);

  const fiatRequests = useMemo(
    () =>
      payTokenAsset && targetTokenAddress
        ? [
            payTokenAsset,
            {
              chainId: chainId as Hex,
              address: targetTokenAddress,
            },
          ]
        : [],
    [chainId, payTokenAsset, targetTokenAddress],
  );

  const fiatRates = useTokenFiatRates(fiatRequests);

  const formattedAmount = useMemo(() => {
    const payTokenFiatRate = fiatRates[0];
    const assetFiatRate = fiatRates[1];

    if (disabled || !payToken || !payTokenFiatRate || !assetFiatRate) {
      return undefined;
    }

    const assetToPayTokenRate = new BigNumber(assetFiatRate).dividedBy(
      payTokenFiatRate,
    );

    const payTokenAmount = new BigNumber(amountHuman || '0').multipliedBy(
      assetToPayTokenRate,
    );

    return formatAmount(I18n.locale, payTokenAmount);
  }, [amountHuman, disabled, payToken, fiatRates]);

  // Don't render for withdrawal transactions - they use PayWithRow for token selection
  if (isWithdraw) {
    return null;
  }

  // Don't render token amount for perps, predict, and money-account deposit
  // transactions — they have custom amount entry UIs.
  const isCustomAmountDeposit = hasTransactionType(transaction, [
    ...MONEY_ACCOUNT_DEPOSIT_TYPES,
    TransactionType.perpsDeposit,
    TransactionType.perpsLighterDeposit,
    TransactionType.perpsDepositAndOrder,
    TransactionType.perpsLighterDepositAndOrder,
    TransactionType.predictDeposit,
    TransactionType.predictDepositAndOrder,
    TransactionType.predictKalshiDeposit,
  ]);

  if (isCustomAmountDeposit) {
    return null;
  }

  if (disabled) {
    return (
      <View testID="pay-token-amount">
        <Text color={TextColor.TextMuted}>0 ETH</Text>
      </View>
    );
  }

  if (!formattedAmount) {
    return <PayTokenAmountSkeleton />;
  }

  return (
    <View testID="pay-token-amount">
      <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
        {formattedAmount} {payToken?.symbol}
      </Text>
    </View>
  );
}

export function PayTokenAmountSkeleton() {
  return (
    <View testID="pay-token-amount-skeleton">
      <Skeleton height={25} width={90} />
    </View>
  );
}
