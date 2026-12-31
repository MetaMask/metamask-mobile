import React, { useCallback } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import { selectDisplayedMoneyAccountPlusSubscription } from '../../../../../selectors/subscriptionController';
import { useSubscriptionRefund } from '../../hooks/useSubscriptionRefund';
import { MEMBERSHIP_UNAVAILABLE_VALUE } from '../Membership/Membership.constants';
import WithdrawConfirmationStep from '../WithdrawFromContract/components/WithdrawConfirmationStep';
import {
  formatRefundAmount,
  formatWithdrawalDate,
} from '../WithdrawFromContract/WithdrawFromContract.utils';
import { WithdrawalReceiptTestIds } from './WithdrawalReceipt.testIds';

/**
 * Receipt of a withdrawal, opened from the Pro Hub banner. It fetches the
 * refund. Close goes back to Pro Hub.
 */
const WithdrawalReceipt = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const tw = useTailwind();
  const { top, bottom } = useSafeAreaInsets();
  const subscription = useSelector(selectDisplayedMoneyAccountPlusSubscription);
  const { data: refund } = useSubscriptionRefund();

  const handleClose = useCallback(() => navigation.goBack(), [navigation]);

  if (!refund) {
    return null;
  }

  return (
    <View
      style={[
        tw.style('flex-1 bg-background-default'),
        { paddingTop: top, paddingBottom: bottom },
      ]}
      testID={WithdrawalReceiptTestIds.CONTAINER}
    >
      <WithdrawConfirmationStep
        receivedAt={
          formatWithdrawalDate(refund.requestedAt, true) ??
          MEMBERSHIP_UNAVAILABLE_VALUE
        }
        refundAmount={formatRefundAmount(refund)}
        refundDeadline={formatWithdrawalDate(refund.deadline)}
        benefitsEndedAt={
          formatWithdrawalDate(
            subscription?.canceledAt ?? refund.requestedAt,
            true,
          ) ?? MEMBERSHIP_UNAVAILABLE_VALUE
        }
        refundId={refund.id}
        onClose={handleClose}
      />
    </View>
  );
};

export default WithdrawalReceipt;
