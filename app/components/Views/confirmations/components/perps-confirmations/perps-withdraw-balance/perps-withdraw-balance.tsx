import React from 'react';
import { useSelector } from 'react-redux';
import { InitializationState } from '@metamask/perps-controller';
import {
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import {
  TransactionType,
  hasTransactionType,
} from '@metamask/transaction-controller';

import { strings } from '../../../../../../../locales/i18n';
import { useStyles } from '../../../../../../component-library/hooks';
import { selectSelectedInternalAccountAddress } from '../../../../../../selectors/accountsController';
import { Box } from '../../../../../UI/Box/Box';
import { AlignItems } from '../../../../../UI/Box/box.types';
import { usePerpsLiveAccount } from '../../../../../UI/Perps/hooks/stream/usePerpsLiveAccount';
import {
  selectPerpsBalances,
  selectPerpsExchangeAccountStatuses,
  selectPerpsInitializationState,
} from '../../../../../UI/Perps/selectors/perpsController';
import useFiatFormatter from '../../../../../UI/SimulationDetails/FiatDisplay/useFiatFormatter';
import { toPerpsFiatAmount } from '../../rows/usePerpsProviderBalance';
import { useTransactionMetadataRequest } from '../../../hooks/transactions/useTransactionMetadataRequest';
import styleSheet from './perps-withdraw-balance.styles';

function WithdrawableBalance({
  formattedBalance,
}: {
  formattedBalance: string;
}): React.ReactElement {
  const { styles } = useStyles(styleSheet, {});

  return (
    <Box alignItems={AlignItems.center} style={styles.container}>
      <Text
        color={TextColor.TextAlternative}
        fontWeight={FontWeight.Medium}
        variant={TextVariant.BodyMd}
      >{`${strings('confirm.available_balance')}${formattedBalance}`}</Text>
    </Box>
  );
}

function FormattedWithdrawableBalance({
  balance,
}: {
  balance?: string;
}): React.ReactElement {
  const formatFiat = useFiatFormatter({ currency: 'usd' });

  // toPerpsFiatAmount truncates (ROUND_DOWN) to 2 decimals so the displayed
  // balance matches the Max button value and never overstates what the user
  // can actually withdraw.
  return (
    <WithdrawableBalance
      formattedBalance={formatFiat(toPerpsFiatAmount(balance))}
    />
  );
}

function HyperliquidWithdrawBalance(): React.ReactElement {
  const { account } = usePerpsLiveAccount();

  return (
    <FormattedWithdrawableBalance balance={account?.withdrawableBalance} />
  );
}

function LighterWithdrawBalance({
  address,
}: {
  address?: string;
}): React.ReactElement {
  const perpsBalances = useSelector(selectPerpsBalances);
  const exchangeAccountStatuses = useSelector(
    selectPerpsExchangeAccountStatuses,
  );
  const initializationState = useSelector(selectPerpsInitializationState);
  const selectedAddress = useSelector(selectSelectedInternalAccountAddress);

  const hasAddressMismatch = Boolean(
    address &&
      selectedAddress &&
      address.toLowerCase() !== selectedAddress.toLowerCase(),
  );
  const lighterStatus = exchangeAccountStatuses.lighter;
  const withdrawableBalance = hasAddressMismatch
    ? undefined
    : perpsBalances.lighter?.withdrawableBalance;

  if (withdrawableBalance !== undefined) {
    return <FormattedWithdrawableBalance balance={withdrawableBalance} />;
  }

  if (
    hasAddressMismatch ||
    lighterStatus?.status === 'error' ||
    lighterStatus?.status === 'ready' ||
    initializationState === InitializationState.Failed
  ) {
    return (
      <WithdrawableBalance
        formattedBalance={strings('transactions.unavailable')}
      />
    );
  }

  return <WithdrawableBalance formattedBalance="--" />;
}

export function PerpsWithdrawBalance(): React.ReactElement {
  const transactionMeta = useTransactionMetadataRequest();

  return hasTransactionType(transactionMeta, [
    TransactionType.perpsLighterWithdraw,
  ]) ? (
    <LighterWithdrawBalance address={transactionMeta?.txParams?.from} />
  ) : (
    <HyperliquidWithdrawBalance />
  );
}
