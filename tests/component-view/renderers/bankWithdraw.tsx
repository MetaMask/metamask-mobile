import '../mocks';
import React from 'react';
import { Pressable, Text } from 'react-native';
import { fireEvent } from '@testing-library/react-native';
import type { QueryClient } from '@tanstack/react-query';
import {
  useNavigation,
  useNavigationState,
  useRoute,
  type NavigationProp,
  type ParamListBase,
} from '@react-navigation/native';
import type {
  NeoBankAbilityStatus,
  WithdrawalAccount,
} from '@metamask/ramps-controller';
import { strings } from '../../../locales/i18n';
import Routes from '../../../app/constants/navigation/Routes';
import { BankWithdrawAddUsAccountTestIds } from '../../../app/components/UI/Ramp/Views/BankWithdraw/BankWithdrawAddUsAccount.testIds';
import BankWithdrawNavigator from '../../../app/components/UI/Ramp/Views/BankWithdraw/BankWithdrawNavigator';
import BankWithdrawPlaceholder from '../../../app/components/UI/Ramp/Views/BankWithdraw/BankWithdrawPlaceholder';
import BankWithdrawUnavailableSheet from '../../../app/components/UI/Ramp/Views/BankWithdraw/BankWithdrawUnavailableSheet';
import type { BankWithdrawUnavailableReason } from '../../../app/components/UI/Ramp/Views/BankWithdraw/bankWithdrawReadiness';
import {
  BankWithdrawRoutes,
  type BankWithdrawRecipient,
} from '../../../app/components/UI/Ramp/Views/BankWithdraw/routes';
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
  BANK_WITHDRAW_PARAMS: 'bank-withdraw-renderer-params',
} as const;

/** Shows which withdraw screen was opened, and with what. */
const BankWithdrawParamsProbe = (): React.JSX.Element => (
  <Text testID={MoneyTransferHostTestIds.BANK_WITHDRAW_PARAMS}>
    {JSON.stringify(useRoute().params)}
  </Text>
);

/**
 * Withdraw state of a user whose own USD payouts are active unless
 * `ownPayout` says otherwise. `isLoaded: false` is a load that never finished.
 */
const loadedWithdrawState = ({
  ownPayout = 'Active',
  thirdPartyPayout,
  accounts = [],
  isLoaded = true,
}: {
  ownPayout?: NeoBankAbilityStatus;
  thirdPartyPayout?: NeoBankAbilityStatus;
  accounts?: WithdrawalAccount[];
  isLoaded?: boolean;
}) => ({
  vbaCustomerAbilities: {
    fiat_deposit: {},
    fiat_payout: {
      usd: {
        ach: ownPayout,
        ...(thirdPartyPayout ? { ach_thirdparty: thirdPartyPayout } : {}),
      },
    },
    currencies: [
      {
        currency: { type: 'Crypto', token: 'mUSD', blockchain: 'Monad' },
        flows: ['Onramp', 'Offramp'],
        counterparts: [],
      },
    ],
    blocking_abilities: {},
  },
  withdrawalAccounts: accounts,
  withdrawalAutoramps: accounts.map(({ id, currency }) => ({
    id: `autoramp-${id}`,
    status: 'Approved',
    currency,
    depositAddress: '0xdeposit',
    accountId: id,
  })),
  withdrawalStateFetchedAt: isLoaded ? 1 : null,
});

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
 * Money's Move funds sheet opened from a host screen, with a probe for the bank
 * withdrawal stack. Without `withdraw`, the withdraw state is not loaded.
 */
export const renderMoneyTransferSheetForBankWithdraw = ({
  location = 'US',
  offrampUsd,
  hasVba = false,
  withdraw,
}: {
  location?: string;
  offrampUsd?: boolean;
  hasVba?: boolean;
  withdraw?: Parameters<typeof loadedWithdrawState>[0];
}): ReturnType<typeof renderScreenWithRoutes> =>
  renderScreenWithRoutes(
    MoneyTransferHost,
    { name: Routes.MONEY.HOME },
    [
      {
        name: Routes.MONEY.MODALS.TRANSFER_MONEY_SHEET,
        Component: MoneyTransferSheet,
      },
      {
        name: Routes.RAMP.BANK_WITHDRAW,
        Component: BankWithdrawParamsProbe,
      },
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
              ...(withdraw
                ? { RampsController: loadedWithdrawState(withdraw) }
                : {}),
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

export const BankWithdrawStepsTestIds = {
  OPEN: 'bank-withdraw-renderer-open-step',
  CURRENT_STEP: 'bank-withdraw-renderer-current-step',
  COVER: 'bank-withdraw-renderer-cover',
} as const;

/**
 * A step of the real withdraw stack for a user with a USD VBA, opened from a
 * host that names the current step.
 */
const renderBankWithdrawStep = (
  screen: string,
  params:
    | { recipient: BankWithdrawRecipient }
    | { accountId: string; musdAmount?: string },
  withdraw?: Parameters<typeof loadedWithdrawState>[0],
  queryClient?: QueryClient,
): ReturnType<typeof renderScreenWithRoutes> => {
  const Host = (): React.JSX.Element => {
    const navigation = useNavigation<NavigationProp<ParamListBase>>();
    const step = useNavigationState((state) =>
      state.routes[1]?.state?.routes.at(-1),
    );
    return (
      <>
        <Pressable
          testID={BankWithdrawStepsTestIds.OPEN}
          onPress={() =>
            navigation.navigate(Routes.RAMP.BANK_WITHDRAW, {
              screen,
              params,
            })
          }
        />
        <Pressable
          testID={BankWithdrawStepsTestIds.COVER}
          onPress={() => navigation.navigate('Cover')}
        />
        <Text testID={BankWithdrawStepsTestIds.CURRENT_STEP}>
          {step ? JSON.stringify([step.name, step.params]) : 'closed'}
        </Text>
      </>
    );
  };
  return renderScreenWithRoutes(
    Host,
    { name: Routes.MONEY.HOME },
    [
      { name: Routes.RAMP.BANK_WITHDRAW, Component: BankWithdrawNavigator },
      { name: 'Cover' },
    ],
    {
      state: initialStateVba({
        location: 'US',
        offrampUsd: true,
        hasActiveAccount: true,
      })
        .withOverrides({
          engine: {
            backgroundState: withdraw
              ? { RampsController: loadedWithdrawState(withdraw) }
              : {},
          },
        } as unknown as DeepPartial<RootState>)
        .build(),
    },
    undefined,
    queryClient,
  );
};

/** The add US account form in the withdraw stack. */
export const renderBankWithdrawAddUsAccount = (
  recipient: BankWithdrawRecipient,
) => renderBankWithdrawStep(BankWithdrawRoutes.ADD_US_ACCOUNT, { recipient });

/** The saved accounts list in the withdraw stack. */
export const renderBankWithdrawAccounts = ({
  recipient,
  withdraw,
}: {
  recipient: BankWithdrawRecipient;
  withdraw: Parameters<typeof loadedWithdrawState>[0];
}) =>
  renderBankWithdrawStep(BankWithdrawRoutes.ACCOUNTS, { recipient }, withdraw);

/** The amount step in the withdraw stack, for one of the saved accounts. */
export const renderBankWithdrawAmount = ({
  accountId,
  withdraw,
}: {
  accountId: string;
  withdraw: Parameters<typeof loadedWithdrawState>[0];
}) =>
  renderBankWithdrawStep(BankWithdrawRoutes.AMOUNT, { accountId }, withdraw);

/** The review step in the withdraw stack, for one of the saved accounts. */
export const renderBankWithdrawReview = ({
  accountId,
  musdAmount,
  withdraw,
  queryClient,
}: {
  accountId: string;
  musdAmount: string;
  withdraw: Parameters<typeof loadedWithdrawState>[0];
  queryClient: QueryClient;
}) =>
  renderBankWithdrawStep(
    BankWithdrawRoutes.REVIEW,
    { accountId, musdAmount },
    withdraw,
    queryClient,
  );

/** Fills everything in the open add US account form but the holder's name. */
export const fillUsBankAndAddress = async (
  view: ReturnType<typeof renderScreenWithRoutes>,
) => {
  const text = (key: string) => strings(`bank_withdraw.add_us_account.${key}`);
  const fields = {
    street: '2 Main St',
    city: 'Oakland',
    postalCode: '94607',
    routingNumber: '026009593',
    accountNumber: '4430087390',
    bankName: 'Bank of America',
  };
  for (const [field, value] of Object.entries(fields)) {
    fireEvent.changeText(view.getByLabelText(text(`labels.${field}`)), value);
  }
  fireEvent.press(
    view.getByTestId(BankWithdrawAddUsAccountTestIds.field('state')),
  );
  fireEvent.changeText(
    await view.findByPlaceholderText(
      strings('deposit.option_selector_modal.search'),
    ),
    'New York',
  );
  fireEvent.press(await view.findByText('New York'));
  await view.findByLabelText(`${text('labels.state')}, New York`);
};
