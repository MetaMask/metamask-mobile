import React, { useCallback } from 'react';
import { useNavigation } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import type { MoneyActivityItem } from '../../types/moneyActivity';
import MoneyActivityItemView from '../MoneyActivityItem/MoneyActivityItem';
import AccountsApiActivityItem from '../AccountsApiActivityItem/AccountsApiActivityItem';
import NeobankActivityItem from '../NeobankActivityItem/NeobankActivityItem';
import MicrodepositActivityItem from '../MicrodepositActivityItem/MicrodepositActivityItem';
import CashbackClaimActivityItem from '../CashbackClaimActivityItem/CashbackClaimActivityItem';
import BankWithdrawalActivityItem from '../../Views/MoneyBankWithdraw/BankWithdrawalActivityItem';
import CardTransactionRow from '../../../Card/components/CardTransactionRow/CardTransactionRow';
import { TransactionMeta } from '@metamask/transaction-controller';
import type { CardTransaction } from '../../../../../core/Engine/controllers/card-controller/provider-types';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import Routes from '../../../../../constants/navigation/Routes';
import { selectMoneyEnableActivityDetailsFlag } from '../../selectors/featureFlags';

export interface MoneyActivityRowProps {
  item: MoneyActivityItem;
  moneyAddress: string | undefined;
  /** Press handler for on-chain rows; Accounts-API rows handle their own. */
  onPress?: (transaction: TransactionMeta) => void;
  showNetworkBadge?: boolean;
  /** Whether the crypto/fiat amounts should be masked. */
  privacyMode?: boolean;
  cardEnrichmentByHash?: Map<string, CardTransaction>;
}

function CardProviderActivityRow({
  transaction,
  privacyMode,
}: {
  transaction: CardTransaction;
  privacyMode?: boolean;
}) {
  const navigation = useNavigation<AppNavigationProp>();
  const activityDetailsEnabled = useSelector(
    selectMoneyEnableActivityDetailsFlag,
  );

  const handlePress = useCallback(
    (tx: CardTransaction) => {
      navigation.navigate(Routes.MONEY.CARD_TRANSACTION_DETAILS, {
        cardTransaction: tx,
      });
    },
    [navigation],
  );

  return (
    <CardTransactionRow
      transaction={transaction}
      privacyMode={privacyMode}
      usdBillingOnly
      onPress={activityDetailsEnabled ? handlePress : undefined}
    />
  );
}

const MoneyActivityRow = ({
  item,
  moneyAddress,
  onPress,
  showNetworkBadge,
  privacyMode,
  cardEnrichmentByHash,
}: MoneyActivityRowProps) => {
  if (item.kind === 'cardProvider') {
    return (
      <CardProviderActivityRow
        transaction={item.tx}
        privacyMode={privacyMode}
      />
    );
  }

  if (item.kind === 'accountsApi') {
    const enrichment =
      item.tx.kind === 'card'
        ? cardEnrichmentByHash?.get(item.tx.hash.toLowerCase())
        : undefined;
    return (
      <AccountsApiActivityItem
        activity={item.tx}
        showNetworkBadge={showNetworkBadge}
        privacyMode={privacyMode}
        enrichment={enrichment}
      />
    );
  }

  if (item.kind === 'neobank') {
    return <NeobankActivityItem activity={item.tx} privacyMode={privacyMode} />;
  }

  if (item.kind === 'microdeposit') {
    return (
      <MicrodepositActivityItem activity={item.tx} privacyMode={privacyMode} />
    );
  }

  if (item.kind === 'bankWithdrawal') {
    return (
      <BankWithdrawalActivityItem
        withdrawal={item.withdrawal}
        privacyMode={privacyMode}
      />
    );
  }

  if (item.kind === 'cashbackClaim') {
    return (
      <CashbackClaimActivityItem
        id={item.id}
        claim={item.claim}
        privacyMode={privacyMode}
      />
    );
  }

  return (
    <MoneyActivityItemView
      tx={item.tx}
      moneyAddress={moneyAddress}
      onPress={onPress}
      showNetworkBadge={showNetworkBadge}
      privacyMode={privacyMode}
    />
  );
};

export default React.memo(MoneyActivityRow);
