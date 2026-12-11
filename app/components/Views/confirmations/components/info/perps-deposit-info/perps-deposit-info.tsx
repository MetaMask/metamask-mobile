import React from 'react';
import { strings } from '../../../../../../../locales/i18n';
import useNavbar from '../../../hooks/ui/useNavbar';
import { CustomAmountInfo } from '../custom-amount-info';
import {
  ARBITRUM_USDC,
  MAINNET_USDC,
  PERPS_CURRENCY,
} from '../../../constants/perps';
import { useAddToken } from '../../../hooks/tokens/useAddToken';
import { CHAIN_IDS } from '@metamask/transaction-controller';
import { useDefaultPaySelectedSection } from '../../../hooks/pay/useDefaultPaySelectedSection';
import { useParams } from '../../../../../../util/navigation/navUtils';
import {
  ConfirmationParams,
  PayWithOption,
} from '../../confirm/confirm-component';
import { useTransactionMetadataRequest } from '../../../hooks/transactions/useTransactionMetadataRequest';
import { isLighterAccountCreationDeposit } from '../../../temp-lighter/lighter-usdc-deposit';

const MainnetUsdcRegistration = (): null => {
  useAddToken({
    chainId: CHAIN_IDS.MAINNET,
    decimals: MAINNET_USDC.decimals,
    name: MAINNET_USDC.name,
    symbol: MAINNET_USDC.symbol,
    tokenAddress: MAINNET_USDC.address,
  });

  return null;
};

export function PerpsDepositInfo() {
  const { payWithOption } = useParams<ConfirmationParams>({});
  const transactionMeta = useTransactionMetadataRequest();
  const title =
    payWithOption === PayWithOption.MoneyAccount
      ? strings('perps.send_to_perps')
      : strings('confirm.title.perps_deposit');

  useNavbar(title);
  useDefaultPaySelectedSection();

  useAddToken({
    chainId: CHAIN_IDS.ARBITRUM,
    decimals: ARBITRUM_USDC.decimals,
    name: ARBITRUM_USDC.name,
    symbol: ARBITRUM_USDC.symbol,
    tokenAddress: ARBITRUM_USDC.address,
  });

  // The first deposit into Lighter creates the account, so it offers 90%
  // instead of Max for every token.
  const hasMax = !isLighterAccountCreationDeposit(transactionMeta);

  return (
    <>
      {transactionMeta?.chainId === CHAIN_IDS.MAINNET && (
        <MainnetUsdcRegistration />
      )}
      <CustomAmountInfo currency={PERPS_CURRENCY} hasMax={hasMax} />
    </>
  );
}
