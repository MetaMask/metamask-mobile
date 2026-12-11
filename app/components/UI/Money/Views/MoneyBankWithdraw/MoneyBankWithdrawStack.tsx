/**
 * DESIGN PROTOTYPE ONLY (explore/vba-withdraw-offramp).
 * Mocked VBA Withdraw (off-ramp) v1 flow (own / someone else is picked in a
 * sheet on Move funds) → account
 * picker → add account →
 * amount (review shows in place, MM Pay style) → submitted. No network calls; every input is accepted.
 */
import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useTheme } from '../../../../../util/theme';
import BankWithdrawAccountsView from './BankWithdrawAccountsView';
import BankWithdrawAddAccountView from './BankWithdrawAddAccountView';
import BankWithdrawAmountView from './BankWithdrawAmountView';
import BankWithdrawSubmittedView from './BankWithdrawSubmittedView';
import {
  BANK_WITHDRAW_SCREENS,
  type BankWithdrawStackParamList,
} from './routes';

const Stack = createNativeStackNavigator<BankWithdrawStackParamList>();

const MoneyBankWithdrawStack = () => {
  const { colors } = useTheme();
  return (
    <Stack.Navigator
      initialRouteName={BANK_WITHDRAW_SCREENS.ACCOUNTS}
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.background.default },
      }}
    >
      <Stack.Screen
        name={BANK_WITHDRAW_SCREENS.ACCOUNTS}
        component={BankWithdrawAccountsView}
      />
      <Stack.Screen
        name={BANK_WITHDRAW_SCREENS.ADD_ACCOUNT}
        component={BankWithdrawAddAccountView}
      />
      <Stack.Screen
        name={BANK_WITHDRAW_SCREENS.AMOUNT}
        component={BankWithdrawAmountView}
      />
      <Stack.Screen
        name={BANK_WITHDRAW_SCREENS.SUBMITTED}
        component={BankWithdrawSubmittedView}
        options={{ gestureEnabled: false, animation: 'fade' }}
      />
    </Stack.Navigator>
  );
};

export default MoneyBankWithdrawStack;
