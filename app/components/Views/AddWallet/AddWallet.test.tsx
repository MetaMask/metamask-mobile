import React from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { StackActions, useNavigation } from '@react-navigation/native';

import { strings } from '../../../../locales/i18n';
import Routes from '../../../constants/navigation/Routes';
import { MetaMetricsEvents } from '../../../core/Analytics';
import { renderScreen } from '../../../util/test/renderWithProvider';
import AddWallet from './AddWallet';
import { AddWalletTestIds } from './AddWallet.testIds';

const mockedNavigate = jest.fn();
const mockedGoBack = jest.fn();
const mockedDispatch = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: jest.fn(),
}));

const mockTrackEvent = jest.fn();
const mockCreateEventBuilder = jest.fn((event) => ({
  build: jest.fn(() => event),
}));

jest.mock('../../../components/hooks/useAnalytics/useAnalytics', () => ({
  useAnalytics: () => ({
    trackEvent: mockTrackEvent,
    createEventBuilder: mockCreateEventBuilder,
  }),
}));

const mockCreateNewSecretRecoveryPhrase = jest.fn();

jest.mock('../../../actions/multiSrp', () => ({
  createNewSecretRecoveryPhrase: () => mockCreateNewSecretRecoveryPhrase(),
}));

const mockUseNavigation = useNavigation as jest.MockedFunction<
  typeof useNavigation
>;

describe('AddWallet', () => {
  beforeEach(() => {
    jest.clearAllMocks();

    mockUseNavigation.mockReturnValue({
      navigate: mockedNavigate,
      goBack: mockedGoBack,
      dispatch: mockedDispatch,
    } as unknown as ReturnType<typeof useNavigation>);
  });

  it('renders the add wallet options from the design', () => {
    renderScreen(() => <AddWallet />, {
      name: 'AddWallet',
    });

    expect(screen.getByTestId(AddWalletTestIds.SCREEN)).toBeOnTheScreen();
    expect(
      screen.getByText(strings('multichain_accounts.add_wallet')),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(strings('multichain_accounts.add_wallet_create')),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(
        strings('multichain_accounts.add_wallet_create_description'),
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(strings('account_actions.import_wallet')),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(
        strings('multichain_accounts.add_wallet_srp_description'),
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(strings('accounts.import_account')),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(
        strings('multichain_accounts.add_wallet_private_key_description'),
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(strings('connect_hardware.title_select_hardware')),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(
        strings('multichain_accounts.add_wallet_hardware_description'),
      ),
    ).toBeOnTheScreen();

    const visibleRowIds = [
      AddWalletTestIds.CREATE_WALLET_BUTTON,
      AddWalletTestIds.IMPORT_WALLET_BUTTON,
      AddWalletTestIds.IMPORT_ACCOUNT_BUTTON,
      AddWalletTestIds.CONNECT_HARDWARE_BUTTON,
      AddWalletTestIds.LINK_METAMASK_EXTENSION_BUTTON,
    ].filter((testId) => screen.queryByTestId(testId));

    expect(screen.getAllByTestId(AddWalletTestIds.ROW_ARROW)).toHaveLength(
      visibleRowIds.length,
    );
  });

  it('goes back when the back button is pressed', () => {
    renderScreen(() => <AddWallet />, {
      name: 'AddWallet',
    });

    fireEvent.press(screen.getByTestId(AddWalletTestIds.BACK_BUTTON));

    expect(mockedGoBack).toHaveBeenCalledTimes(1);
  });

  it('creates a new wallet and opens the backup flow', async () => {
    mockCreateNewSecretRecoveryPhrase.mockResolvedValue({
      address: '0x1',
      entropySource: 'keyring:2',
      words: ['alpha', 'bravo', 'charlie'],
    });

    renderScreen(() => <AddWallet />, {
      name: 'AddWallet',
    });

    fireEvent.press(screen.getByTestId(AddWalletTestIds.CREATE_WALLET_BUTTON));

    expect(mockCreateEventBuilder).toHaveBeenCalledWith(
      MetaMetricsEvents.WALLET_CREATED,
    );

    await waitFor(() => {
      expect(mockCreateNewSecretRecoveryPhrase).toHaveBeenCalledTimes(1);
      // AddWallet is replaced by the backup flow so the backup screens don't
      // stack on top of this entry screen.
      expect(mockedDispatch).toHaveBeenCalledWith(
        StackActions.replace('ManualBackupStep1', {
          seedPhrase: ['alpha', 'bravo', 'charlie'],
          keyringId: 'keyring:2',
          isNewWallet: true,
        }),
      );
    });
    expect(mockedNavigate).not.toHaveBeenCalled();
  });

  it('opens the import wallet flow', () => {
    renderScreen(() => <AddWallet />, {
      name: 'AddWallet',
    });

    fireEvent.press(screen.getByTestId(AddWalletTestIds.IMPORT_WALLET_BUTTON));

    expect(mockedNavigate).toHaveBeenCalledWith(Routes.MULTI_SRP.IMPORT);
    expect(mockedGoBack).not.toHaveBeenCalled();
    expect(mockCreateEventBuilder).toHaveBeenCalledWith(
      MetaMetricsEvents.IMPORT_SECRET_RECOVERY_PHRASE_CLICKED,
    );
    expect(mockTrackEvent).toHaveBeenCalledWith(
      MetaMetricsEvents.IMPORT_SECRET_RECOVERY_PHRASE_CLICKED,
    );
  });

  it('opens the import account flow', () => {
    renderScreen(() => <AddWallet />, {
      name: 'AddWallet',
    });

    fireEvent.press(screen.getByTestId(AddWalletTestIds.IMPORT_ACCOUNT_BUTTON));

    expect(mockedNavigate).toHaveBeenCalledWith(Routes.IMPORT_PRIVATE_KEY_VIEW);
    expect(mockedGoBack).not.toHaveBeenCalled();
    expect(mockCreateEventBuilder).toHaveBeenCalledWith(
      MetaMetricsEvents.ACCOUNTS_IMPORTED_NEW_ACCOUNT,
    );
    expect(mockTrackEvent).toHaveBeenCalledWith(
      MetaMetricsEvents.ACCOUNTS_IMPORTED_NEW_ACCOUNT,
    );
  });

  it('opens the hardware wallet flow and dismisses AddWallet', () => {
    renderScreen(() => <AddWallet />, {
      name: 'AddWallet',
    });

    fireEvent.press(
      screen.getByTestId(AddWalletTestIds.CONNECT_HARDWARE_BUTTON),
    );

    // AddWallet is replaced by the HW flow so that pop(2) in the HW screens
    // lands on AccountSelector instead of back on this screen.
    expect(mockedDispatch).toHaveBeenCalledWith(
      StackActions.replace(Routes.HW.CONNECT),
    );
    expect(mockedNavigate).not.toHaveBeenCalled();
    expect(mockedGoBack).not.toHaveBeenCalled();
    expect(mockCreateEventBuilder).toHaveBeenCalledWith(
      MetaMetricsEvents.ADD_HARDWARE_WALLET,
    );
    expect(mockTrackEvent).toHaveBeenCalledWith(
      MetaMetricsEvents.ADD_HARDWARE_WALLET,
    );
  });
});
