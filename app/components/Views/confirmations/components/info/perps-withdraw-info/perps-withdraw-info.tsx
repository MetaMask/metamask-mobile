import React from 'react';
import { strings } from '../../../../../../../locales/i18n';
import useNavbar from '../../../hooks/ui/useNavbar';
import { CustomAmountInfo } from '../custom-amount-info';
import { PerpsWithdrawBalance } from '../../perps-confirmations/perps-withdraw-balance';
import { ARBITRUM_USDC, PERPS_CURRENCY } from '../../../constants/perps';
import { useAddToken } from '../../../hooks/tokens/useAddToken';
import { CHAIN_IDS } from '@metamask/transaction-controller';
import { useTransactionPayWithdraw } from '../../../hooks/pay/useTransactionPayWithdraw';
import { useDefaultPaySelectedSection } from '../../../hooks/pay/useDefaultPaySelectedSection';

export function PerpsWithdrawInfo() {
  useNavbar(strings('confirm.title.perps_withdraw'));

  const { canSelectWithdrawToken } = useTransactionPayWithdraw();

  useDefaultPaySelectedSection({ disable: !canSelectWithdrawToken });

  useAddToken({
    chainId: CHAIN_IDS.ARBITRUM,
    decimals: ARBITRUM_USDC.decimals,
    name: ARBITRUM_USDC.name,
    symbol: ARBITRUM_USDC.symbol,
    tokenAddress: ARBITRUM_USDC.address,
  });

  return (
    <CustomAmountInfo
      currency={PERPS_CURRENCY}
      disablePay={!canSelectWithdrawToken}
      hasMax
    >
      <PerpsWithdrawBalance />
    </CustomAmountInfo>
  );
}
