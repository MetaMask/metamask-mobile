import React, { useCallback, useMemo } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import Routes from '../../../../../constants/navigation/Routes';
import ActivityRowView from '../../components/MoneyActivityItem/ActivityRowView';
import { bankWithdrawalDisplayInfo } from './bankWithdrawalDisplay';
import type { MockWithdrawal } from './mockBankWithdraw';

const BankWithdrawalActivityItem = ({
  withdrawal,
  privacyMode = false,
}: {
  withdrawal: MockWithdrawal;
  privacyMode?: boolean;
}) => {
  const navigation = useNavigation<AppNavigationProp>();
  const display = useMemo(
    () => bankWithdrawalDisplayInfo(withdrawal),
    [withdrawal],
  );
  const handlePress = useCallback(() => {
    navigation.navigate(Routes.MONEY.BANK_WITHDRAW_DETAILS, {
      withdrawalId: withdrawal.id,
    });
  }, [navigation, withdrawal.id]);

  return (
    <ActivityRowView
      id={withdrawal.id}
      display={display}
      onPress={handlePress}
      privacyMode={privacyMode}
    />
  );
};

export default React.memo(BankWithdrawalActivityItem);
