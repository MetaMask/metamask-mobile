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
import BankWithdrawUnavailableSheet from '../../../app/components/UI/Ramp/Views/BankWithdraw/BankWithdrawUnavailableSheet';
import type { BankWithdrawUnavailableReason } from '../../../app/components/UI/Ramp/Views/BankWithdraw/bankWithdrawReadiness';
import { BankWithdrawRoutes } from '../../../app/components/UI/Ramp/Views/BankWithdraw/routes';
import { renderScreenWithRoutes } from '../render';
import type { DeepPartial } from '../../../app/util/test/renderWithProvider';
import type { RootState } from '../../../app/reducers';
import { initialStateMoney } from '../presets/money';
import { initialStateVba } from '../presets/vba';
import MoneyTransferSheet from '../../../app/components/UI/Money/components/MoneyTransferSheet';

export const BankWithdrawRendererTestIds = {
  OPEN_WITHDRAW: 'bank-withdraw-renderer-open-withdraw',
  OPEN_UNAVAILABLE: 'bank-withdraw-renderer-open-unavailable',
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

export const MoneyTransferHostTestIds = {
  OPEN_SHEET: 'bank-withdraw-renderer-open-transfer-sheet',
} as const;

const MoneyTransferHost = (): React.JSX.Element => {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  return (
    <Pressable
      testID={MoneyTransferHostTestIds.OPEN_SHEET}
      onPress={() =>
        navigation.navigate(Routes.MONEY.MODALS.TRANSFER_MONEY_SHEET)
      }
    />
  );
};

/**
 * Money's Move funds sheet opened from a host screen, with a route probe for
 * the bank withdrawal stack.
 */
export const renderMoneyTransferSheetForBankWithdraw = ({
  location = 'US',
  offrampUsd,
  hasVba = false,
}: {
  location?: string;
  offrampUsd?: boolean;
  hasVba?: boolean;
}): ReturnType<typeof renderScreenWithRoutes> =>
  renderScreenWithRoutes(
    MoneyTransferHost,
    { name: Routes.MONEY.HOME },
    [
      {
        name: Routes.MONEY.MODALS.TRANSFER_MONEY_SHEET,
        Component: MoneyTransferSheet,
      },
      { name: Routes.RAMP.BANK_WITHDRAW },
    ],
    {
      state: initialStateVba({
        location,
        offrampUsd,
        hasActiveAccount: hasVba,
      })
        .withOverrides({
          engine: {
            backgroundState: {
              // The sheet's Predictions row reads Predict eligibility.
              PredictController: {
                eligibility: { status: 'eligible', country: location },
                balances: {},
                pendingDeposits: {},
                claimablePositions: {},
                accountMeta: {},
                activeBuyOrders: {},
                withdrawTransaction: null,
              },
            },
          },
        } as unknown as DeepPartial<RootState>)
        .build(),
    },
  );

/** A host screen whose button opens the payout-unavailable sheet. */
export const renderBankWithdrawUnavailableSheet = (
  reason: BankWithdrawUnavailableReason,
): ReturnType<typeof renderScreenWithRoutes> => {
  const Host = (): React.JSX.Element => {
    const navigation = useNavigation<NavigationProp<ParamListBase>>();
    return (
      <Pressable
        testID={BankWithdrawRendererTestIds.OPEN_UNAVAILABLE}
        onPress={() =>
          navigation.navigate(
            Routes.MONEY.MODALS.BANK_WITHDRAW_UNAVAILABLE_SHEET,
            { reason },
          )
        }
      />
    );
  };
  return renderScreenWithRoutes(
    Host,
    { name: Routes.MONEY.HOME },
    [
      {
        name: Routes.MONEY.MODALS.BANK_WITHDRAW_UNAVAILABLE_SHEET,
        Component: BankWithdrawUnavailableSheet,
      },
    ],
    { state: initialStateMoney().build() },
  );
};
