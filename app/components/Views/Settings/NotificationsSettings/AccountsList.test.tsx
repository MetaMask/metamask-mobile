import React from 'react';
import { fireEvent, waitFor } from '@testing-library/react-native';
import { Text } from 'react-native';
import {
  AccountsList,
  type AccountProps,
  type NotificationAccountListProps,
} from './AccountsList';
import { AvatarAccountType } from '../../../../component-library/components/Avatars/Avatar';
// eslint-disable-next-line import-x/no-namespace
import * as useSwitchNotificationsModule from '../../../../util/notifications/hooks/useSwitchNotifications';
import { NOTIFICATION_OPTIONS_TOGGLE_CONTAINER_TEST_ID } from './NotificationOptionToggle';
import { NotificationSettingsViewSelectorsIDs } from './NotificationSettingsView.testIds';
import { toFormattedAddress } from '../../../../util/address';
import { AccountGroupType, AccountWalletType } from '@metamask/account-api';
import { KeyringTypes } from '@metamask/keyring-controller';
import renderWithProvider from '../../../../util/test/renderWithProvider';
// eslint-disable-next-line import-x/no-namespace
import * as AccountSelectorsModule from '../../../../selectors/multichainAccounts/accounts';
import initialRootState from '../../../../util/test/initial-root-state';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type MockVar = any;

const MOCK_KEYRING_TYPE = 'HD Key Tree' as KeyringTypes;

jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    useNavigation: () => ({
      navigate: jest.fn(),
    }),
  };
});

const ADDRESS_1 = '0xb2B92547A92C1aC55EAe3F6632Fa1aF87dc05a29'.toLowerCase();
const ADDRESS_2 = '0x700CcD8172BC3807D893883a730A1E0E6630F8EC'.toLowerCase();
const ADDRESS_3 = '0x111CcD8172BC3807D893883a730A1E0E6630F8AA'.toLowerCase();

// The component uses toFormattedAddress for testIDs, so we need the checksummed versions
const CHECKSUMMED_ADDRESS_1 = toFormattedAddress(ADDRESS_1);
const CHECKSUMMED_ADDRESS_2 = toFormattedAddress(ADDRESS_2);
const CHECKSUMMED_ADDRESS_3 = toFormattedAddress(ADDRESS_3);

const ACCOUNT_1_TEST_ID = {
  item: NOTIFICATION_OPTIONS_TOGGLE_CONTAINER_TEST_ID(
    NotificationSettingsViewSelectorsIDs.ACCOUNT_NOTIFICATION_TOGGLE(
      CHECKSUMMED_ADDRESS_1,
    ),
  ),
  itemSwitch: NotificationSettingsViewSelectorsIDs.ACCOUNT_NOTIFICATION_TOGGLE(
    CHECKSUMMED_ADDRESS_1,
  ),
};
const ACCOUNT_2_TEST_ID = {
  item: NOTIFICATION_OPTIONS_TOGGLE_CONTAINER_TEST_ID(
    NotificationSettingsViewSelectorsIDs.ACCOUNT_NOTIFICATION_TOGGLE(
      CHECKSUMMED_ADDRESS_2,
    ),
  ),
  itemSwitch: NotificationSettingsViewSelectorsIDs.ACCOUNT_NOTIFICATION_TOGGLE(
    CHECKSUMMED_ADDRESS_2,
  ),
};
const ACCOUNT_3_TEST_ID = {
  item: NOTIFICATION_OPTIONS_TOGGLE_CONTAINER_TEST_ID(
    NotificationSettingsViewSelectorsIDs.ACCOUNT_NOTIFICATION_TOGGLE(
      CHECKSUMMED_ADDRESS_3,
    ),
  ),
  itemSwitch: NotificationSettingsViewSelectorsIDs.ACCOUNT_NOTIFICATION_TOGGLE(
    CHECKSUMMED_ADDRESS_3,
  ),
};

type RenderAccountsListOverrides = Partial<{
  accountProps: AccountProps;
  notificationAccountListProps: NotificationAccountListProps;
  ListHeaderComponent: React.ReactElement;
}>;

interface RenderAccountsListMocks {
  accountProps: AccountProps;
  notificationAccountListProps: NotificationAccountListProps;
}

describe('AccountList', () => {
  beforeEach(() => jest.clearAllMocks());

  const arrangeSelectors = () => {
    jest
      .spyOn(AccountSelectorsModule, 'selectIconSeedAddressByAccountGroupId')
      .mockReturnValue((() => ADDRESS_1) as MockVar);
  };

  const arrangeMocks = () => {
    arrangeSelectors();

    const createMockMultichainAccountGroup = (
      idx: number,
      accounts: [string, ...string[]],
    ) =>
      ({
        accounts,
        id: `entropy:111/${idx}`,
        type: AccountGroupType.MultichainAccount,
        status: 'uninitialized' as const,
        metadata: {
          entropy: {
            groupIndex: idx,
          },
          hidden: false,
          lastSelected: 0,
          name: `Account ${idx}`,
          pinned: false,
        },
      }) as const;

    const createMockSingleAccountGroup = <
      T extends `keyring:${string}/${string}`,
    >(
      id: T,
      account: string,
    ) =>
      ({
        accounts: [account] as [string],
        id,
        type: AccountGroupType.SingleAccount,
        metadata: {
          hidden: false,
          lastSelected: 0,
          name: id,
          pinned: false,
        },
      }) as const;

    const group1 = createMockMultichainAccountGroup(0, [
      `MOCK-ID-FOR-${CHECKSUMMED_ADDRESS_1}`,
      'MOCK-ID-FOR-63jw5Q7pJXeHgHSvfTmKytUQ19hQgiAJQ5LZykmSMGRY',
    ]);
    const group2 = createMockMultichainAccountGroup(1, [
      `MOCK-ID-FOR-${CHECKSUMMED_ADDRESS_2}`,
      'MOCK-ID-FOR-Agsjd8HjGH5DxiXLMWc8fR4jjgHhvJG3TXcCpc1ieD9B',
    ]);
    const importedGroup = createMockSingleAccountGroup(
      'keyring:wallet-2/0',
      `MOCK-ID-FOR-${CHECKSUMMED_ADDRESS_3}`,
    );

    const accountProps: AccountProps = {
      accountAvatarType: AvatarAccountType.JazzIcon,
      accountWalletGroups: [
        {
          title: 'Wallet 1',
          wallet: {
            id: 'entropy:wallet-1',
            type: AccountWalletType.Entropy,
            metadata: {
              entropy: {
                id: '',
              },
              name: 'Wallet 1',
            },
            status: 'ready',
            groups: {
              [group1.id]: group1,
              [group2.id]: group2,
            },
          },
          data: [group1, group2],
        },
        {
          title: 'Imported wallet',
          wallet: {
            id: 'keyring:wallet-2',
            type: AccountWalletType.Keyring,
            metadata: {
              name: 'Imported wallet',
              keyring: {
                type: MOCK_KEYRING_TYPE,
              },
            },
            status: 'ready',
            groups: {
              [importedGroup.id]: importedGroup,
            },
          },
          data: [importedGroup],
        },
      ],
    };

    const mockRefetchAccountSettings = jest.fn();
    const notificationAccountListProps: NotificationAccountListProps = {
      shouldDisableSwitches: false,
      isAnyAccountUpdating: false,
      accountSettingsError: null,
      refetchAccountSettings: mockRefetchAccountSettings,
      isAccountLoading: jest
        .fn()
        .mockImplementation((accountIds: string[]) =>
          accountIds.includes(`MOCK-ID-FOR-${CHECKSUMMED_ADDRESS_1}`),
        ),
      isAccountEnabled: jest
        .fn()
        .mockImplementation((accountIds: string[]) =>
          accountIds.includes(`MOCK-ID-FOR-${CHECKSUMMED_ADDRESS_1}`),
        ),
      getEvmAddress: jest
        .fn()
        .mockImplementation((accountIds: string[]) =>
          accountIds.at(0)?.replace('MOCK-ID-FOR-', ''),
        ),
    };

    const mockOnToggle = jest.fn();
    jest
      .spyOn(useSwitchNotificationsModule, 'useAccountNotificationsToggle')
      .mockReturnValue({
        onToggle: mockOnToggle,
        error: null,
        loading: false,
      });

    return {
      accountProps,
      mockRefetchAccountSettings,
      notificationAccountListProps,
      mockOnToggle,
    };
  };

  const renderAccountsList = (
    mocks: RenderAccountsListMocks,
    overrides: RenderAccountsListOverrides = {},
  ) =>
    renderWithProvider(
      <AccountsList
        accountProps={overrides.accountProps ?? mocks.accountProps}
        notificationAccountListProps={
          overrides.notificationAccountListProps ??
          mocks.notificationAccountListProps
        }
        ListHeaderComponent={overrides.ListHeaderComponent}
      />,
      { state: initialRootState },
    );

  it('renders correctly', () => {
    const mocks = arrangeMocks();
    const { getByTestId } = renderAccountsList(mocks);

    // Assert - Items exist
    expect(getByTestId(ACCOUNT_1_TEST_ID.item)).toBeOnTheScreen();
    expect(getByTestId(ACCOUNT_2_TEST_ID.item)).toBeOnTheScreen();
    expect(getByTestId(ACCOUNT_3_TEST_ID.item)).toBeOnTheScreen();

    // Assert - Item Switch
    expect(getByTestId(ACCOUNT_1_TEST_ID.itemSwitch).props.value).toBe(true);
    expect(getByTestId(ACCOUNT_2_TEST_ID.itemSwitch).props.value).toBe(false); // The switch is set to false
  });

  it('disables switches during initial data loading', () => {
    const mocks = arrangeMocks();

    const { getByTestId } = renderAccountsList(mocks, {
      notificationAccountListProps: {
        ...mocks.notificationAccountListProps,
        shouldDisableSwitches: true,
        isAccountLoading: jest.fn().mockReturnValue(false),
      },
    });

    // Assert switches are disabled since we are loading
    expect(getByTestId(ACCOUNT_1_TEST_ID.itemSwitch)).toHaveProp(
      'disabled',
      true,
    );
    expect(getByTestId(ACCOUNT_2_TEST_ID.itemSwitch)).toHaveProp(
      'disabled',
      true,
    );
  });

  it('disables every switch while an account update is reported', () => {
    const mocks = arrangeMocks();

    const { getByTestId } = renderAccountsList(mocks, {
      notificationAccountListProps: {
        ...mocks.notificationAccountListProps,
        isAnyAccountUpdating: true,
      },
    });

    expect(getByTestId(ACCOUNT_1_TEST_ID.itemSwitch)).toHaveProp(
      'disabled',
      true,
    );
    expect(getByTestId(ACCOUNT_2_TEST_ID.itemSwitch)).toHaveProp(
      'disabled',
      true,
    );
  });

  it('invokes switch toggle logic when clicked', async () => {
    const mocks = arrangeMocks();

    const { getByTestId } = renderAccountsList(mocks, {
      notificationAccountListProps: {
        ...mocks.notificationAccountListProps,
        shouldDisableSwitches: false,
        isAccountLoading: jest.fn().mockReturnValue(false),
      },
    });

    // Act
    const toggleSwitch = getByTestId(ACCOUNT_1_TEST_ID.itemSwitch);
    fireEvent(toggleSwitch, 'onValueChange', false);

    // Assert account was toggled, and we refetch all account notification toggles
    await waitFor(() => {
      expect(mocks.mockOnToggle).toHaveBeenCalledWith(
        [CHECKSUMMED_ADDRESS_1],
        false,
      );
      expect(mocks.mockRefetchAccountSettings).toHaveBeenCalled();
    });
  });

  it('disables all switches immediately and ignores rapid second toggle', async () => {
    const mocks = arrangeMocks();
    let resolveToggle: () => void = () => undefined;
    mocks.mockOnToggle.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        resolveToggle = resolve;
      }),
    );

    const { getByTestId } = renderAccountsList(mocks, {
      notificationAccountListProps: {
        ...mocks.notificationAccountListProps,
        shouldDisableSwitches: false,
        isAccountLoading: jest.fn().mockReturnValue(false),
      },
    });

    const firstToggle = getByTestId(ACCOUNT_1_TEST_ID.itemSwitch);
    const secondToggle = getByTestId(ACCOUNT_2_TEST_ID.itemSwitch);
    fireEvent(firstToggle, 'onValueChange', false);
    fireEvent(secondToggle, 'onValueChange', true);

    expect(mocks.mockOnToggle).toHaveBeenCalledTimes(1);
    expect(mocks.mockOnToggle).toHaveBeenCalledWith(
      [CHECKSUMMED_ADDRESS_1],
      false,
    );
    await waitFor(() => {
      expect(getByTestId(ACCOUNT_1_TEST_ID.itemSwitch)).toHaveProp(
        'value',
        false,
      );
      expect(getByTestId(ACCOUNT_2_TEST_ID.itemSwitch)).toHaveProp(
        'value',
        false,
      );
      expect(getByTestId(ACCOUNT_1_TEST_ID.itemSwitch)).toHaveProp(
        'disabled',
        true,
      );
      expect(getByTestId(ACCOUNT_2_TEST_ID.itemSwitch)).toHaveProp(
        'disabled',
        true,
      );
    });

    resolveToggle();
    await waitFor(() => {
      expect(mocks.mockRefetchAccountSettings).toHaveBeenCalled();
    });
  });

  it('renders the list header when there are no notification wallet groups', () => {
    const mocks = arrangeMocks();

    const { getByText, queryByTestId } = renderAccountsList(mocks, {
      accountProps: {
        accountAvatarType: AvatarAccountType.JazzIcon,
        accountWalletGroups: [],
      },
      ListHeaderComponent: <Text>Wallet activity settings</Text>,
    });

    expect(getByText('Wallet activity settings')).toBeOnTheScreen();
    expect(queryByTestId(ACCOUNT_1_TEST_ID.item)).not.toBeOnTheScreen();
  });

  it('skips account groups without an EVM address', () => {
    const mocks = arrangeMocks();

    const { queryByTestId } = renderAccountsList(mocks, {
      notificationAccountListProps: {
        ...mocks.notificationAccountListProps,
        getEvmAddress: jest.fn().mockReturnValue(undefined),
      },
    });

    expect(queryByTestId(ACCOUNT_1_TEST_ID.item)).not.toBeOnTheScreen();
    expect(queryByTestId(ACCOUNT_2_TEST_ID.item)).not.toBeOnTheScreen();
    expect(queryByTestId(ACCOUNT_3_TEST_ID.item)).not.toBeOnTheScreen();
  });
});
