import React from 'react';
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
import { Box } from '../../../../../UI/Box/Box';
import { AlignItems } from '../../../../../UI/Box/box.types';
import { usePerpsLiveAccount } from '../../../../../UI/Perps/hooks/stream/usePerpsLiveAccount';
import useFiatFormatter from '../../../../../UI/SimulationDetails/FiatDisplay/useFiatFormatter';
import { toPerpsFiatAmount } from '../../rows/usePerpsProviderBalance';
import { useLighterAccountState } from '../../../hooks/pay/useLighterAccountState';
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
  return <WithdrawableBalance formattedBalance={formatFiat(toPerpsFiatAmount(balance))} />;
}

function HyperliquidWithdrawBalance(): React.ReactElement {
  const { account } = usePerpsLiveAccount();

  return <FormattedWithdrawableBalance balance={account?.withdrawableBalance} />;
}

function LighterWithdrawBalance({
  address,
}: {
  address?: string;
}): React.ReactElement {
  const { accountState, status } = useLighterAccountState({
    address,
    enabled: true,
  });

  if (status === 'loading' || status === 'idle') {
    return <WithdrawableBalance formattedBalance="--" />;
  }

  if (status === 'unavailable' || status === 'error' || !accountState) {
    return (
      <WithdrawableBalance
        formattedBalance={strings('transactions.unavailable')}
      />
    );
  }

  return (
    <FormattedWithdrawableBalance balance={accountState.withdrawableBalance} />
  );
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
