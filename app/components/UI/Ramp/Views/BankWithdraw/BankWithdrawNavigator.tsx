import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import {
  clearNativeStackNavigatorOptions,
  transparentModalScreenOptions,
} from '../../../../../constants/navigation/clearStackNavigatorOptions';
import { useTheme } from '../../../../../util/theme';
import OptionSelectorModal from '../Modals/OptionSelectorModal';
import BankWithdrawAccountSheet from './BankWithdrawAccountSheet';
import BankWithdrawAccounts from './BankWithdrawAccounts';
import BankWithdrawAddUsAccount from './BankWithdrawAddUsAccount';
import BankWithdrawAmount from './BankWithdrawAmount';
import BankWithdrawPlaceholder from './BankWithdrawPlaceholder';
import BankWithdrawReview from './BankWithdrawReview';
import {
  BANK_WITHDRAW_ACCOUNT_SELECTOR,
  BANK_WITHDRAW_STATE_SELECTOR,
  BankWithdrawRoutes,
  type BankWithdrawParamList,
} from './routes';

const Stack = createNativeStackNavigator<BankWithdrawParamList>();

const SCREENS: Partial<Record<string, React.ComponentType>> = {
  [BankWithdrawRoutes.ACCOUNTS]: BankWithdrawAccounts,
  [BankWithdrawRoutes.ADD_US_ACCOUNT]: BankWithdrawAddUsAccount,
  [BankWithdrawRoutes.AMOUNT]: BankWithdrawAmount,
  [BankWithdrawRoutes.REVIEW]: BankWithdrawReview,
};

/**
 * Bank withdrawal (off-ramp) steps. Each step shows a placeholder until
 * its screen is built.
 */
const BankWithdrawNavigator = () => {
  const { colors } = useTheme();

  return (
    <Stack.Navigator
      initialRouteName={BankWithdrawRoutes.ACCOUNTS}
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.background.default },
      }}
    >
      {Object.values(BankWithdrawRoutes).map((name) => (
        <Stack.Screen
          key={name}
          name={name}
          component={SCREENS[name] ?? BankWithdrawPlaceholder}
          // Opening the stack without a screen lands here, so it needs params.
          initialParams={
            name === BankWithdrawRoutes.ACCOUNTS
              ? { recipient: 'own' }
              : undefined
          }
        />
      ))}
      <Stack.Group
        screenOptions={{
          ...clearNativeStackNavigatorOptions,
          ...transparentModalScreenOptions,
        }}
      >
        <Stack.Screen
          name={BANK_WITHDRAW_STATE_SELECTOR}
          component={OptionSelectorModal}
        />
        <Stack.Screen
          name={BANK_WITHDRAW_ACCOUNT_SELECTOR}
          component={BankWithdrawAccountSheet}
        />
      </Stack.Group>
    </Stack.Navigator>
  );
};

export default BankWithdrawNavigator;
