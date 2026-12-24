import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useTheme } from '../../../../../util/theme';
import BankWithdrawPlaceholder from './BankWithdrawPlaceholder';
import { BankWithdrawRoutes, type BankWithdrawParamList } from './routes';

const Stack = createNativeStackNavigator<BankWithdrawParamList>();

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
          component={BankWithdrawPlaceholder}
          // Opening the stack without a screen lands here, so it needs params.
          initialParams={
            name === BankWithdrawRoutes.ACCOUNTS
              ? { recipient: 'own' }
              : undefined
          }
        />
      ))}
    </Stack.Navigator>
  );
};

export default BankWithdrawNavigator;
