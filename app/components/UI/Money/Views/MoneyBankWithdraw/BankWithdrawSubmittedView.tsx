import React from 'react';
import {
  StackActions,
  useNavigation,
  useRoute,
  type RouteProp,
} from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import Routes from '../../../../../constants/navigation/Routes';
import {
  arrivalDate,
  formatLocal,
  maskA11yLabel,
  useMockWithdrawals,
} from './mockBankWithdraw';
import type { BankWithdrawStackParamList } from './routes';
import BankWithdrawSuccessCheck from './BankWithdrawSuccessCheck';
import { aboutAmount } from './estimateCopy';

type Route = RouteProp<BankWithdrawStackParamList, 'BankWithdrawSubmitted'>;

const BankWithdrawSubmittedView = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const insets = useSafeAreaInsets();
  const { params } = useRoute<Route>();
  const withdrawal = useMockWithdrawals().find(
    (w) => w.id === params?.withdrawalId,
  );

  const close = () => navigation.getParent()?.goBack();

  const viewDetails = () => {
    if (!withdrawal) {
      close();
      return;
    }
    // Swap the whole withdraw flow for the activity detail on the root stack.
    navigation.getParent()?.dispatch(
      StackActions.replace(Routes.MONEY.BANK_WITHDRAW_DETAILS, {
        withdrawalId: withdrawal.id,
        fromSubmitted: true,
      }),
    );
  };

  // MoonPay converts at the live rate, so the payout is an estimate.
  const amount = withdrawal
    ? aboutAmount(
        formatLocal(withdrawal.account.currency, withdrawal.quote.received),
      )
    : '';
  const arrival =
    withdrawal?.account.rail === 'Pix'
      ? 'Estimated arrival in seconds.'
      : withdrawal
        ? `Estimated arrival by ${arrivalDate(withdrawal.time)}.`
        : '';

  return (
    <Box
      className="flex-1 bg-default px-4"
      style={{ paddingTop: insets.top, paddingBottom: insets.bottom + 8 }}
    >
      <Box className="flex-1 items-center justify-center">
        <BankWithdrawSuccessCheck />
        <Box className="items-center gap-2">
          <Text variant={TextVariant.HeadingLg} className="text-center">
            Withdrawal submitted
          </Text>
          {withdrawal ? (
            <Text
              variant={TextVariant.BodyMd}
              color={TextColor.TextAlternative}
              className="max-w-80 text-center"
              accessibilityLabel={`${amount} to ${withdrawal.account.bankName}, ${maskA11yLabel(withdrawal.account)}. ${arrival}`}
            >
              {`${amount} to ${withdrawal.account.bankName} ${withdrawal.account.mask}. ${arrival}`}
            </Text>
          ) : null}
        </Box>
      </Box>
      <Box className="gap-3">
        <Button
          variant={ButtonVariant.Secondary}
          size={ButtonSize.Lg}
          isFullWidth
          onPress={viewDetails}
        >
          View details
        </Button>
        <Button
          variant={ButtonVariant.Primary}
          size={ButtonSize.Lg}
          isFullWidth
          onPress={close}
          testID="bank-withdraw-done"
        >
          Done
        </Button>
      </Box>
    </Box>
  );
};

export default BankWithdrawSubmittedView;
