import '../mocks';
import React from 'react';
import { Pressable } from 'react-native';
import {
  useNavigation,
  type NavigationProp,
  type ParamListBase,
} from '@react-navigation/native';
import Routes from '../../../app/constants/navigation/Routes';
import BankWithdrawPlaceholder from '../../../app/components/UI/Ramp/Views/BankWithdraw/BankWithdrawPlaceholder';
import { BankWithdrawRoutes } from '../../../app/components/UI/Ramp/Views/BankWithdraw/routes';
import { renderScreenWithRoutes } from '../render';
import { initialStateMoney } from '../presets/money';

export const BankWithdrawRendererTestIds = {
  OPEN_WITHDRAW: 'bank-withdraw-renderer-open-withdraw',
} as const;

const BankWithdrawHost = (): React.JSX.Element => {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  return (
    <Pressable
      testID={BankWithdrawRendererTestIds.OPEN_WITHDRAW}
      onPress={() =>
        navigation.navigate(BankWithdrawRoutes.ACCOUNTS, { recipient: 'own' })
      }
    />
  );
};

/** Money home with a button that opens the withdraw placeholder over it. */
export const renderBankWithdrawPlaceholder = (): ReturnType<
  typeof renderScreenWithRoutes
> =>
  renderScreenWithRoutes(
    BankWithdrawHost,
    { name: Routes.MONEY.HOME },
    [{ name: BankWithdrawRoutes.ACCOUNTS, Component: BankWithdrawPlaceholder }],
    {
      state: initialStateMoney({
        remoteFeatureFlags: {
          moneyEnableMoneyAccount: { enabled: true, minimumVersion: '0.0.0' },
        },
      }).build(),
    },
  );
