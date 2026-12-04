import type { Profile } from '@metamask/profile-controller';
import type { CaipAccountId } from '@metamask/utils';
import React from 'react';
import { AccessibilityInfo } from 'react-native';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { strings } from '../../../../../../locales/i18n';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import {
  MOCK_ACCOUNTS_CONTROLLER_STATE,
  internalAccount1,
  internalAccount2,
} from '../../../../../util/test/accountsControllerTestUtils';
import { backgroundState } from '../../../../../util/test/initial-root-state';
import { createMockAccountGroup } from '../../../../../component-library/components-temp/MultichainAccounts/test-utils';
import { renderShortAddress } from '../../../../../util/address';
import type { LinkableSocialAccount } from '../../hooks/useLinkableSocialAccounts';
import type {
  UseVerifiedLinkableSocialAccountsOptions,
  UseVerifiedLinkableSocialAccountsResult,
} from '../../hooks/useVerifiedLinkableSocialAccounts';
import { ManageProfileLinkedAccountSelectorsIDs } from '../ManageProfileView.testIds';
import type { UseProfileControllerResult } from '../hooks/useProfileController';
import ManageProfileLinkedAccountView from './ManageProfileLinkedAccountView';

const SOLANA_MAINNET_SCOPE = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';
const MOCK_SOLANA_ADDRESS = '7EcDhSYGxXyscszYEp35KHN8vvw3svAuLKTzXwCFLtV';

const mockGoBack = jest.fn();
const mockUseProfileController = jest.fn<UseProfileControllerResult, []>();
const mockUseLinkableSocialAccounts = jest.fn<LinkableSocialAccount[], []>();
const mockUseVerifiedLinkableSocialAccounts = jest.fn<
  UseVerifiedLinkableSocialAccountsResult,
  [UseVerifiedLinkableSocialAccountsOptions | undefined]
>();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ goBack: mockGoBack }),
}));

jest.mock('../hooks/useProfileController', () => ({
  useProfileController: () => mockUseProfileController(),
}));

jest.mock('../../hooks/useLinkableSocialAccounts', () => ({
  useLinkableSocialAccounts: () => mockUseLinkableSocialAccounts(),
}));

jest.mock('../../hooks/useVerifiedLinkableSocialAccounts', () => ({
  useVerifiedLinkableSocialAccounts: (
    options?: UseVerifiedLinkableSocialAccountsOptions,
  ): ReturnType<typeof mockUseVerifiedLinkableSocialAccounts> =>
    mockUseVerifiedLinkableSocialAccounts(options),
}));

jest.mock('@metamask/design-system-react-native', () => {
  const actual = jest.requireActual(
    '@metamask/design-system-react-native',
  ) as Record<string, unknown>;
  return {
    ...actual,
    AvatarAccount: () => null,
  };
});

const state = {
  engine: {
    backgroundState: {
      ...backgroundState,
      AccountsController: MOCK_ACCOUNTS_CONTROLLER_STATE,
    },
  },
};

const mainGroup = createMockAccountGroup('entropy:wallet1/0', 'Main Wallet', [
  internalAccount1.id,
]);
const tradingGroup = createMockAccountGroup('entropy:wallet1/1', 'Trading', [
  internalAccount2.id,
]);

const linkableAccounts: LinkableSocialAccount[] = [
  {
    id: internalAccount1.id,
    name: 'Main Wallet',
    address: internalAccount1.address,
    balanceLabel: '$1,234.56',
    linkedAddresses: [
      `eip155:1:${internalAccount1.address}`,
      `${SOLANA_MAINNET_SCOPE}:${MOCK_SOLANA_ADDRESS}`,
    ],
    accountGroup: mainGroup,
    walletTitle: 'Wallet 1',
  },
  {
    id: internalAccount2.id,
    name: 'Trading',
    address: internalAccount2.address,
    balanceLabel: '',
    linkedAddresses: [`eip155:1:${internalAccount2.address}`],
    accountGroup: tradingGroup,
    walletTitle: 'Wallet 1',
  },
];

const BACKED_PROFILE: Profile = {
  profileId: 'profile-1',
  username: 'wen',
  displayName: 'Wen',
  bio: '',
  linkedAddresses: [],
  avatarUrl: '',
  tradingPrivacy: 'public',
  connectedToX: false,
  verified: false,
  createdAt: '',
  updatedAt: '',
};

const controllerResult = (
  overrides: Partial<UseProfileControllerResult> = {},
): UseProfileControllerResult => ({
  isControllerBacked: false,
  profile: undefined,
  linkedAddresses: [],
  updateProfile: jest.fn().mockResolvedValue(undefined),
  createProfile: jest.fn().mockResolvedValue(undefined),
  fetchAndUpdateProfile: jest.fn(),
  fetchAndUpdateXAccount: jest.fn(),
  disconnectX: jest.fn(),
  getXAuthorizationUrl: jest.fn(),
  checkUsernameAvailability: jest.fn(),
  checkDisplayNameValidity: jest.fn().mockResolvedValue({ valid: true }),
  searchProfiles: jest.fn(),
  ...overrides,
});

const backedController = (
  overrides: Partial<UseProfileControllerResult> = {},
): UseProfileControllerResult =>
  controllerResult({
    isControllerBacked: true,
    profile: BACKED_PROFILE,
    ...overrides,
  });

const getRow = (accountId: string) =>
  screen.getByTestId(
    `${ManageProfileLinkedAccountSelectorsIDs.ACCOUNT_ROW}-${accountId}`,
  );

describe('ManageProfileLinkedAccountView', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseProfileController.mockReturnValue(controllerResult());
    mockUseLinkableSocialAccounts.mockReturnValue(linkableAccounts);
    // By default every row is verified; tests narrow it with mockReturnValue.
    mockUseVerifiedLinkableSocialAccounts.mockImplementation(() => {
      const accounts = mockUseLinkableSocialAccounts();
      return { accounts, unsupportedAccounts: [], isLoading: false };
    });
  });

  it('lists only the accounts Auth has verified', () => {
    mockUseVerifiedLinkableSocialAccounts.mockReturnValue({
      accounts: [linkableAccounts[0]],
      unsupportedAccounts: [],
      isLoading: false,
    });

    renderWithProvider(<ManageProfileLinkedAccountView />, { state });

    expect(getRow(internalAccount1.id)).toBeOnTheScreen();
    expect(
      screen.queryByTestId(
        `${ManageProfileLinkedAccountSelectorsIDs.ACCOUNT_ROW}-${internalAccount2.id}`,
      ),
    ).not.toBeOnTheScreen();
  });

  it('keeps the current link in the list and shows rows while verification loads', () => {
    mockUseProfileController.mockReturnValue(
      backedController({
        linkedAddresses: [
          `${SOLANA_MAINNET_SCOPE}:${MOCK_SOLANA_ADDRESS}`,
          `eip155:1:${internalAccount2.address}`,
        ],
      }),
    );

    renderWithProvider(<ManageProfileLinkedAccountView />, { state });

    expect(mockUseVerifiedLinkableSocialAccounts).toHaveBeenCalledWith({
      keepAddress: internalAccount2.address,
      showWhileLoading: true,
    });
  });

  it('shows the rows disabled while verification loads', () => {
    mockUseProfileController.mockReturnValue(backedController());
    mockUseVerifiedLinkableSocialAccounts.mockReturnValue({
      accounts: linkableAccounts,
      unsupportedAccounts: [],
      isLoading: true,
    });

    renderWithProvider(<ManageProfileLinkedAccountView />, { state });

    expect(getRow(internalAccount1.id)).toHaveProp('accessibilityState', {
      disabled: true,
      selected: false,
    });
    expect(getRow(internalAccount2.id)).toHaveProp('accessibilityState', {
      disabled: true,
      selected: false,
    });
  });

  it('lists unverified accounts last under Unsupported and never selects them', async () => {
    const updateProfile = jest.fn().mockResolvedValue(undefined);
    mockUseProfileController.mockReturnValue(
      backedController({ updateProfile }),
    );
    mockUseVerifiedLinkableSocialAccounts.mockReturnValue({
      accounts: [linkableAccounts[0]],
      unsupportedAccounts: [linkableAccounts[1]],
      isLoading: false,
    });

    renderWithProvider(<ManageProfileLinkedAccountView />, { state });

    expect(screen.getByText('Unsupported')).toBeOnTheScreen();
    expect(getRow(internalAccount2.id)).toHaveProp('accessibilityState', {
      disabled: true,
      selected: false,
    });
    await act(async () => {
      fireEvent.press(getRow(internalAccount2.id));
    });
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it('shows account names instead of addresses', () => {
    renderWithProvider(<ManageProfileLinkedAccountView />, { state });

    const firstRow = getRow(internalAccount1.id);
    const secondRow = getRow(internalAccount2.id);

    expect(firstRow).toHaveTextContent('Main Wallet');
    expect(secondRow).toHaveTextContent('Trading');
    expect(firstRow).not.toHaveTextContent(
      renderShortAddress(internalAccount1.address),
    );
    expect(screen.queryByText('Wallet 1')).not.toBeOnTheScreen();
  });

  it('selects the linked account even when its Solana address is stored first', () => {
    mockUseProfileController.mockReturnValue(
      backedController({
        linkedAddresses: [
          `${SOLANA_MAINNET_SCOPE}:${MOCK_SOLANA_ADDRESS}`,
          `eip155:1:${internalAccount2.address}`,
        ],
      }),
    );

    renderWithProvider(<ManageProfileLinkedAccountView />, { state });

    expect(getRow(internalAccount2.id)).toHaveProp('accessibilityState', {
      disabled: false,
      selected: true,
    });
    expect(getRow(internalAccount1.id)).toHaveProp('accessibilityState', {
      disabled: false,
      selected: false,
    });
  });

  it('does not update the profile when not controller backed', () => {
    const updateProfile = jest.fn().mockResolvedValue(undefined);
    mockUseProfileController.mockReturnValue(
      controllerResult({ updateProfile }),
    );

    renderWithProvider(<ManageProfileLinkedAccountView />, { state });

    fireEvent.press(getRow(internalAccount1.id));

    expect(updateProfile).not.toHaveBeenCalled();
  });

  it('updates the profile with every address in the selected account', async () => {
    const updateProfile = jest.fn().mockResolvedValue(undefined);
    mockUseProfileController.mockReturnValue(
      backedController({ updateProfile }),
    );

    renderWithProvider(<ManageProfileLinkedAccountView />, { state });

    await act(async () => {
      fireEvent.press(getRow(internalAccount1.id));
    });

    expect(updateProfile).toHaveBeenCalledWith({
      linked_addresses: [
        `eip155:1:${internalAccount1.address}`,
        `${SOLANA_MAINNET_SCOPE}:${MOCK_SOLANA_ADDRESS}`,
      ],
    });
  });

  it('does not update the profile without a controller-backed profile', async () => {
    const updateProfile = jest.fn().mockResolvedValue(undefined);
    mockUseProfileController.mockReturnValue(
      backedController({ profile: undefined, updateProfile }),
    );

    renderWithProvider(<ManageProfileLinkedAccountView />, { state });

    await act(async () => {
      fireEvent.press(getRow(internalAccount1.id));
    });

    expect(updateProfile).not.toHaveBeenCalled();
  });

  it('submits the current linked addresses for the pressed account id', async () => {
    const updateProfile = jest.fn().mockResolvedValue(undefined);
    const accounts = linkableAccounts.map((account) => ({
      ...account,
      linkedAddresses: [...account.linkedAddresses],
    }));
    mockUseLinkableSocialAccounts.mockImplementation(() => accounts);
    mockUseProfileController.mockReturnValue(
      backedController({ updateProfile }),
    );

    renderWithProvider(<ManageProfileLinkedAccountView />, { state });
    const nextLinkedAddresses: CaipAccountId[] = [
      `eip155:1:${internalAccount1.address}` as CaipAccountId,
      `${SOLANA_MAINNET_SCOPE}:${MOCK_SOLANA_ADDRESS}` as CaipAccountId,
      'eip155:1:0xabc' as CaipAccountId,
    ];
    accounts[0] = {
      ...accounts[0],
      linkedAddresses: nextLinkedAddresses,
    };

    await act(async () => {
      fireEvent.press(getRow(internalAccount1.id));
    });

    expect(updateProfile).toHaveBeenCalledWith({
      linked_addresses: nextLinkedAddresses,
    });
  });

  it('does not update the profile when the pressed account is no longer eligible', async () => {
    const updateProfile = jest.fn().mockResolvedValue(undefined);
    const accounts = linkableAccounts.map((account) => ({ ...account }));
    mockUseLinkableSocialAccounts.mockImplementation(() => accounts);
    mockUseProfileController.mockReturnValue(
      backedController({ updateProfile }),
    );

    renderWithProvider(<ManageProfileLinkedAccountView />, { state });
    accounts.splice(0, 1);

    await act(async () => {
      fireEvent.press(getRow(internalAccount1.id));
    });

    expect(updateProfile).not.toHaveBeenCalled();
  });

  it('explains and announces the 30-day limit when the server refuses the change', async () => {
    const announceSpy = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => undefined);
    const updateProfile = jest
      .fn()
      .mockRejectedValue(
        Object.assign(
          new Error(
            'ProfileService: failed to update profile: 403: Linked addresses can only be updated once every 30 days',
          ),
          { httpStatus: 403 },
        ),
      );
    mockUseProfileController.mockReturnValue(
      backedController({ updateProfile }),
    );

    renderWithProvider(<ManageProfileLinkedAccountView />, { state });

    await act(async () => {
      fireEvent.press(getRow(internalAccount2.id));
    });

    const cooldownMessage = strings(
      'social_leaderboard.manage_profile.linked_account_cooldown',
      {
        days: 30,
      },
    );
    const errorText = screen.getByText(cooldownMessage);
    expect(errorText).toBeOnTheScreen();
    expect(errorText).toHaveProp('accessibilityRole', 'alert');
    expect(errorText).toHaveProp('accessibilityLiveRegion', 'polite');
    expect(announceSpy).toHaveBeenCalledWith(cooldownMessage);
    expect(
      screen.queryByText(
        strings('social_leaderboard.manage_profile.save_error'),
      ),
    ).not.toBeOnTheScreen();
    announceSpy.mockRestore();
  });

  it('keeps the generic save error for a 403 that is not the cooldown', async () => {
    const updateProfile = jest
      .fn()
      .mockRejectedValue(
        Object.assign(
          new Error('ProfileService: failed to update profile: 403: Forbidden'),
          { httpStatus: 403 },
        ),
      );
    mockUseProfileController.mockReturnValue(
      backedController({ updateProfile }),
    );

    renderWithProvider(<ManageProfileLinkedAccountView />, { state });

    await act(async () => {
      fireEvent.press(getRow(internalAccount2.id));
    });

    expect(
      screen.getByText(strings('social_leaderboard.manage_profile.save_error')),
    ).toBeOnTheScreen();
    expect(
      screen.queryByText(
        strings('social_leaderboard.manage_profile.linked_account_cooldown', {
          days: 30,
        }),
      ),
    ).not.toBeOnTheScreen();
  });

  it('keeps and announces the generic save error for a failure that is not a refusal', async () => {
    const announceSpy = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => undefined);
    const updateProfile = jest
      .fn()
      .mockRejectedValue(new Error('Network request failed'));
    mockUseProfileController.mockReturnValue(
      backedController({ updateProfile }),
    );

    renderWithProvider(<ManageProfileLinkedAccountView />, { state });

    await act(async () => {
      fireEvent.press(getRow(internalAccount2.id));
    });

    const saveErrorMessage = strings(
      'social_leaderboard.manage_profile.save_error',
    );
    const errorText = screen.getByText(saveErrorMessage);
    expect(errorText).toBeOnTheScreen();
    expect(errorText).toHaveProp('accessibilityRole', 'alert');
    expect(errorText).toHaveProp('accessibilityLiveRegion', 'polite');
    expect(announceSpy).toHaveBeenCalledWith(saveErrorMessage);
    expect(
      screen.queryByText(
        strings('social_leaderboard.manage_profile.linked_account_cooldown', {
          days: 30,
        }),
      ),
    ).not.toBeOnTheScreen();
    announceSpy.mockRestore();
  });
});
