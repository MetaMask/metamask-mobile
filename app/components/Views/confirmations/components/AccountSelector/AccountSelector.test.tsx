import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { mockTheme } from '../../../../../util/theme';
import AccountSelector, {
  ACCOUNT_SELECTOR_TEST_IDS,
  AccountSelectorSkeleton,
} from './AccountSelector';

jest.mock('../../../../../../locales/i18n', () => ({
  strings: (key: string) => key,
}));

jest.mock('../../../../../component-library/hooks', () => ({
  useStyles: (
    styleFn: (params: {
      theme: typeof mockTheme;
    }) => Record<string, Record<string, unknown>>,
  ) => ({
    styles: styleFn({ theme: mockTheme }),
    theme: mockTheme,
  }),
}));

jest.mock('@metamask/design-system-twrnc-preset', () => ({
  useTailwind: () => {
    const tw = (..._args: unknown[]) => ({});
    tw.style = (...args: unknown[]) =>
      args.reduce<Record<string, unknown>>((acc, arg) => {
        if (typeof arg === 'object' && arg !== null) {
          return { ...acc, ...(arg as Record<string, unknown>) };
        }
        return acc;
      }, {});
    return tw;
  },
}));

jest.mock('../../../../../component-library/components/Avatars/Avatar', () => {
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: (props: { accountAddress?: string }) => (
      <View testID={`avatar-${props.accountAddress}`} />
    ),
    AvatarVariant: { Account: 'Account' },
    AvatarSize: { Sm: 'Sm' },
  };
});

jest.mock('../../../../../component-library/components/Icons/Icon', () => {
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({ name }: { name: string }) => <View testID={`icon-${name}`} />,
    IconColor: { Alternative: 'Alternative' },
    IconName: { ArrowDown: 'ArrowDown', Close: 'Close' },
    IconSize: { Sm: 'Sm', Md: 'Md' },
  };
});

jest.mock('react-native', () => {
  const RN = jest.requireActual('react-native');
  const { View } = RN;
  return {
    ...RN,
    Modal: ({
      children,
      visible,
      testID,
    }: {
      children: React.ReactNode;
      visible?: boolean;
      testID?: string;
      animationType?: string;
      presentationStyle?: string;
      transparent?: boolean;
      onRequestClose?: () => void;
    }) => {
      if (!visible) return null;
      return <View testID={testID}>{children}</View>;
    },
  };
});

const mockInternalAccountsById = {
  'account-1': {
    address: '0xAccount1Address',
    scopes: ['eip155:0'],
    metadata: { name: 'Account 1' },
  },
  'account-2': {
    address: '0xAccount2Address',
    scopes: ['eip155:0'],
    metadata: { name: 'Account 2' },
  },
  'account-3': {
    address: '0x3333333333333333333333333333333333333333',
    scopes: ['eip155:0'],
    metadata: {
      name: 'Ledger Account',
      keyring: { type: 'Ledger Hardware' },
    },
  },
  'account-4': {
    address: '0x4444444444444444444444444444444444444444',
    scopes: ['eip155:0'],
    metadata: {
      name: 'QR Account',
      keyring: { type: 'QR Hardware Wallet Device' },
    },
  },
  'account-5': {
    address: '0x5555555555555555555555555555555555555555',
    scopes: ['eip155:0'],
    metadata: {
      name: 'OneKey Account',
      keyring: { type: 'OneKey Hardware' },
    },
  },
};

const mockAccountGroupsByWallet = [
  {
    title: 'Wallet 1',
    wallet: { id: 'wallet-1' },
    data: [
      {
        id: 'group-1',
        accounts: ['account-1'],
        metadata: { name: 'Account 1' },
      },
    ],
  },
];

const mockAccountToGroupMap = {
  'account-1': {
    id: 'group-1',
    accounts: ['account-1'],
    metadata: { name: 'Account 1' },
  },
};

jest.mock('../../../../../selectors/accountsController', () => ({
  selectInternalAccountsById: jest.fn(),
}));

jest.mock(
  '../../../../../selectors/multichainAccounts/accountTreeController',
  () => ({
    selectAccountToGroupMap: jest.fn(),
    selectAccountGroupsByWallet: jest.fn(),
  }),
);

jest.mock('../../../../../selectors/multichainAccounts/manageAccounts', () => ({
  selectVisibleAccountGroupsByWallet: jest.fn(),
}));

jest.mock('../../../../../selectors/settings', () => ({
  selectAvatarAccountType: jest.fn(),
}));

jest.mock('react-redux', () => ({
  useSelector: jest.fn((selector) => {
    const { selectInternalAccountsById } = jest.requireMock(
      '../../../../../selectors/accountsController',
    );
    const { selectAccountGroupsByWallet, selectAccountToGroupMap } =
      jest.requireMock(
        '../../../../../selectors/multichainAccounts/accountTreeController',
      );
    const { selectVisibleAccountGroupsByWallet } = jest.requireMock(
      '../../../../../selectors/multichainAccounts/manageAccounts',
    );
    const { selectAvatarAccountType } = jest.requireMock(
      '../../../../../selectors/settings',
    );
    if (selector === selectInternalAccountsById)
      return mockInternalAccountsById;
    if (selector === selectAccountGroupsByWallet)
      return mockAccountGroupsByWallet;
    if (selector === selectVisibleAccountGroupsByWallet)
      return mockAccountGroupsByWallet;
    if (selector === selectAccountToGroupMap) return mockAccountToGroupMap;
    if (selector === selectAvatarAccountType) return 'HD Key Tree';
    return undefined;
  }),
}));

jest.mock(
  '../../../../../component-library/components-temp/MultichainAccounts/MultichainAccountSelectorList/MultichainAccountSelectorList',
  () => {
    const { View, TouchableOpacity, Text } = jest.requireActual('react-native');
    return ({
      onSelectAccount,
      accountSections,
    }: {
      onSelectAccount?: (accountGroup: {
        id: string;
        accounts: string[];
        metadata: { name: string };
      }) => void;
      accountSections?: {
        data: { id: string; accounts: string[]; metadata: { name: string } }[];
      }[];
      selectedAccountGroups?: unknown[];
      showFooter?: boolean;

      hideAccountCellMenu?: boolean;
    }) => (
      <View testID="account-selector-list">
        {accountSections?.flatMap((section) =>
          section.data.map((group) => (
            <TouchableOpacity
              key={group.id}
              testID={`account-group-${group.id}`}
              onPress={() => onSelectAccount?.(group)}
            >
              <Text>{group.metadata.name}</Text>
            </TouchableOpacity>
          )),
        )}
      </View>
    );
  },
);

describe('AccountSelector', () => {
  const mockOnAccountSelected = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders "To" label and placeholder when no account selected', () => {
    const { getByTestId, getByText } = render(
      <AccountSelector onAccountSelected={mockOnAccountSelected} />,
    );

    expect(getByTestId(ACCOUNT_SELECTOR_TEST_IDS.PILL)).toBeOnTheScreen();
    expect(getByText('confirm.label.to')).toBeOnTheScreen();
    expect(getByText('transaction.recipient_address')).toBeOnTheScreen();
  });

  it('renders avatar and account name when selectedAddress is provided', () => {
    const { getByText } = render(
      <AccountSelector
        selectedAddress="0xAccount1Address"
        onAccountSelected={mockOnAccountSelected}
      />,
    );

    expect(getByText('Account 1')).toBeOnTheScreen();
  });

  it('keeps a gap between the label and the account name', () => {
    const { getByTestId } = render(
      <AccountSelector
        label="From"
        selectedAddress="0xAccount1Address"
        onAccountSelected={mockOnAccountSelected}
      />,
    );

    expect(getByTestId(ACCOUNT_SELECTOR_TEST_IDS.PILL)).toHaveStyle({ gap: 8 });
  });

  it('opens modal when pill is pressed', () => {
    const { getByTestId } = render(
      <AccountSelector onAccountSelected={mockOnAccountSelected} />,
    );

    fireEvent.press(getByTestId(ACCOUNT_SELECTOR_TEST_IDS.PILL));

    expect(getByTestId(ACCOUNT_SELECTOR_TEST_IDS.MODAL)).toBeOnTheScreen();
    expect(
      getByTestId(ACCOUNT_SELECTOR_TEST_IDS.BOTTOM_SHEET),
    ).toBeOnTheScreen();
  });

  it('calls onAccountSelected with the selected internal account', () => {
    const { getByTestId } = render(
      <AccountSelector onAccountSelected={mockOnAccountSelected} />,
    );

    fireEvent.press(getByTestId(ACCOUNT_SELECTOR_TEST_IDS.PILL));
    fireEvent.press(getByTestId('account-group-group-1'));

    expect(mockOnAccountSelected).toHaveBeenCalledWith(
      mockInternalAccountsById['account-1'],
    );
  });

  it('closes modal after selecting an account', () => {
    const { getByTestId, queryByTestId } = render(
      <AccountSelector onAccountSelected={mockOnAccountSelected} />,
    );

    fireEvent.press(getByTestId(ACCOUNT_SELECTOR_TEST_IDS.PILL));
    fireEvent.press(getByTestId('account-group-group-1'));

    expect(queryByTestId(ACCOUNT_SELECTOR_TEST_IDS.MODAL)).toBeNull();
  });

  it('renders custom label when label prop is provided', () => {
    const { getByText, queryByText } = render(
      <AccountSelector
        label="From"
        onAccountSelected={mockOnAccountSelected}
      />,
    );

    expect(getByText('From')).toBeOnTheScreen();
    expect(queryByText('confirm.label.to')).toBeNull();
  });

  it('does not include wallet name in label when multiple wallets exist', () => {
    const multiWalletSections = [
      {
        title: 'Wallet 1',
        wallet: { id: 'wallet-1' },
        data: [
          {
            id: 'group-1',
            accounts: ['account-1'],
            metadata: { name: 'Account 1' },
          },
        ],
      },
      {
        title: 'Wallet 2',
        wallet: { id: 'wallet-2' },
        data: [
          {
            id: 'group-2',
            accounts: ['account-2'],
            metadata: { name: 'Account 2' },
          },
        ],
      },
    ];

    const multiWalletAccountToGroupMap = {
      ...mockAccountToGroupMap,
      'account-2': {
        id: 'group-2',
        accounts: ['account-2'],
        metadata: { name: 'Account 2' },
      },
    };

    const { useSelector } = jest.requireMock('react-redux');
    const { selectAccountGroupsByWallet, selectAccountToGroupMap } =
      jest.requireMock(
        '../../../../../selectors/multichainAccounts/accountTreeController',
      );
    const { selectInternalAccountsById } = jest.requireMock(
      '../../../../../selectors/accountsController',
    );
    const { selectAvatarAccountType } = jest.requireMock(
      '../../../../../selectors/settings',
    );
    const { selectVisibleAccountGroupsByWallet } = jest.requireMock(
      '../../../../../selectors/multichainAccounts/manageAccounts',
    );

    useSelector.mockImplementation(
      (selector: (...args: unknown[]) => unknown) => {
        if (selector === selectInternalAccountsById)
          return mockInternalAccountsById;
        if (selector === selectAccountGroupsByWallet)
          return multiWalletSections;
        if (selector === selectVisibleAccountGroupsByWallet)
          return multiWalletSections;
        if (selector === selectAccountToGroupMap)
          return multiWalletAccountToGroupMap;
        if (selector === selectAvatarAccountType) return 'HD Key Tree';
        return undefined;
      },
    );

    const { getByText, queryByText } = render(
      <AccountSelector
        label="From"
        selectedAddress="0xAccount1Address"
        onAccountSelected={mockOnAccountSelected}
      />,
    );

    expect(getByText('From')).toBeOnTheScreen();
    expect(queryByText('From Wallet 1')).toBeNull();
  });

  it('does not include wallet name in label with a single wallet', () => {
    const { useSelector } = jest.requireMock('react-redux');
    const { selectAccountGroupsByWallet, selectAccountToGroupMap } =
      jest.requireMock(
        '../../../../../selectors/multichainAccounts/accountTreeController',
      );
    const { selectInternalAccountsById } = jest.requireMock(
      '../../../../../selectors/accountsController',
    );
    const { selectAvatarAccountType } = jest.requireMock(
      '../../../../../selectors/settings',
    );
    const { selectVisibleAccountGroupsByWallet } = jest.requireMock(
      '../../../../../selectors/multichainAccounts/manageAccounts',
    );

    useSelector.mockImplementation(
      (selector: (...args: unknown[]) => unknown) => {
        if (selector === selectInternalAccountsById)
          return mockInternalAccountsById;
        if (selector === selectAccountGroupsByWallet)
          return mockAccountGroupsByWallet;
        if (selector === selectVisibleAccountGroupsByWallet)
          return mockAccountGroupsByWallet;
        if (selector === selectAccountToGroupMap) return mockAccountToGroupMap;
        if (selector === selectAvatarAccountType) return 'HD Key Tree';
        return undefined;
      },
    );

    const { getByText, queryByText } = render(
      <AccountSelector
        label="From"
        selectedAddress="0xAccount1Address"
        onAccountSelected={mockOnAccountSelected}
      />,
    );

    expect(getByText('From')).toBeOnTheScreen();
    expect(queryByText('From Wallet 1')).toBeNull();
  });

  it('uses custom selector title in the sheet header when provided', () => {
    const { getByTestId, getByText } = render(
      <AccountSelector
        onAccountSelected={mockOnAccountSelected}
        selectorTitle="Custom sheet title"
      />,
    );

    fireEvent.press(getByTestId(ACCOUNT_SELECTOR_TEST_IDS.PILL));

    expect(getByText('Custom sheet title')).toBeOnTheScreen();
  });

  it('lists and allows selecting Ledger, QR, and OneKey hardware accounts', () => {
    const accountGroupsWithHardware = [
      ...mockAccountGroupsByWallet,
      {
        title: 'Ledger',
        wallet: { id: 'wallet-ledger' },
        data: [
          {
            id: 'group-3',
            accounts: ['account-3'],
            metadata: { name: 'Ledger Account' },
          },
        ],
      },
      {
        title: 'QR Hardware',
        wallet: { id: 'wallet-qr' },
        data: [
          {
            id: 'group-4',
            accounts: ['account-4'],
            metadata: { name: 'QR Account' },
          },
        ],
      },
      {
        title: 'OneKey',
        wallet: { id: 'wallet-onekey' },
        data: [
          {
            id: 'group-5',
            accounts: ['account-5'],
            metadata: { name: 'OneKey Account' },
          },
        ],
      },
    ];
    const { useSelector } = jest.requireMock('react-redux');
    const { selectAccountToGroupMap } = jest.requireMock(
      '../../../../../selectors/multichainAccounts/accountTreeController',
    );
    const { selectInternalAccountsById } = jest.requireMock(
      '../../../../../selectors/accountsController',
    );
    const { selectVisibleAccountGroupsByWallet } = jest.requireMock(
      '../../../../../selectors/multichainAccounts/manageAccounts',
    );
    const { selectAvatarAccountType } = jest.requireMock(
      '../../../../../selectors/settings',
    );

    useSelector.mockImplementation(
      (selector: (...args: unknown[]) => unknown) => {
        if (selector === selectInternalAccountsById)
          return mockInternalAccountsById;
        if (selector === selectVisibleAccountGroupsByWallet)
          return accountGroupsWithHardware;
        if (selector === selectAccountToGroupMap) return mockAccountToGroupMap;
        if (selector === selectAvatarAccountType) return 'HD Key Tree';
        return undefined;
      },
    );

    const { getByTestId } = render(
      <AccountSelector onAccountSelected={mockOnAccountSelected} />,
    );

    fireEvent.press(getByTestId(ACCOUNT_SELECTOR_TEST_IDS.PILL));

    expect(getByTestId('account-group-group-1')).toBeOnTheScreen();
    expect(getByTestId('account-group-group-3')).toBeOnTheScreen();
    expect(getByTestId('account-group-group-4')).toBeOnTheScreen();
    expect(getByTestId('account-group-group-5')).toBeOnTheScreen();

    fireEvent.press(getByTestId('account-group-group-3'));
    expect(mockOnAccountSelected).toHaveBeenCalledWith(
      mockInternalAccountsById['account-3'],
    );
  });
});

describe('AccountSelectorSkeleton', () => {
  it('renders skeleton with correct testID', () => {
    const { getByTestId } = render(<AccountSelectorSkeleton />);

    expect(getByTestId('account-selector-skeleton')).toBeOnTheScreen();
  });
});
