import React from 'react';
import { useSelector } from 'react-redux';
import { CHAIN_IDS } from '@metamask/transaction-controller';

import { strings } from '../../../../../../../locales/i18n';
import { useParams } from '../../../../../../util/navigation/navUtils';
import {
  selectPerpsExchangeAccountStatuses,
  selectPerpsInitializationState,
} from '../../../../../UI/Perps/selectors/perpsController';
import {
  ARBITRUM_USDC,
  MAINNET_USDC,
  PERPS_CURRENCY,
} from '../../../constants/perps';
import { useConfirmationContext } from '../../../context/confirmation-context';
import { useDefaultPaySelectedSection } from '../../../hooks/pay/useDefaultPaySelectedSection';
import { useAddToken } from '../../../hooks/tokens/useAddToken';
import { isLighterDepositAccountCreation } from '../../../hooks/transactions/useFirstDepositAmountClamp';
import { useTransactionMetadataRequest } from '../../../hooks/transactions/useTransactionMetadataRequest';
import useNavbar from '../../../hooks/ui/useNavbar';
import { isLighterPerpsDeposit } from '../../../utils/perps-lighter-transaction-type';
import {
  ConfirmationParams,
  PayWithOption,
} from '../../confirm/confirm-component';
import { CustomAmountInfo } from '../custom-amount-info';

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

  const initializationState = useSelector(selectPerpsInitializationState);
  const exchangeAccountStatuses = useSelector(
    selectPerpsExchangeAccountStatuses,
  );
  const { lighterDepositError } = useConfirmationContext();
  const isAccountCreation = isLighterDepositAccountCreation(
    transactionMeta,
    initializationState,
  );
  const isLighterDeposit = isLighterPerpsDeposit(transactionMeta?.type);
  const isDraftUnregistered =
    isLighterDeposit &&
    !transactionMeta?.nestedTransactions?.length &&
    !transactionMeta?.requiredAssets?.length &&
    exchangeAccountStatuses.lighter?.status === 'ready' &&
    !exchangeAccountStatuses.lighter.registered;

  const hasBuiltLighterDepositState =
    isLighterDeposit &&
    Boolean(
      (transactionMeta?.nestedTransactions?.length ?? 0) > 0 ||
        (transactionMeta?.requiredAssets?.length ?? 0) > 0 ||
        (transactionMeta?.id &&
          lighterDepositError?.transactionId === transactionMeta.id),
    );

  // The first deposit into Lighter creates the account, so it offers 90%
  // instead of Max for every token.
  const hasMax = !isAccountCreation && !isDraftUnregistered;

  return (
    <>
      {transactionMeta?.chainId === CHAIN_IDS.MAINNET && (
        <MainnetUsdcRegistration />
      )}
      <CustomAmountInfo
        currency={PERPS_CURRENCY}
        hasMax={hasMax}
        resetOnZero={hasBuiltLighterDepositState}
      />
    </>
  );
}
