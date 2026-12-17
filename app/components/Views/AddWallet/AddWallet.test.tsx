import React from 'react';
import { Alert } from 'react-native';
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
const mockAddProperties = jest.fn();
const mockCreateEventBuilder = jest.fn((event) => {
  const builder = {
    addProperties: (...args: unknown[]) => {
      mockAddProperties(...args);
      return builder;
    },
    build: jest.fn(() => event),
  };
  return builder;
});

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

const mockSelectQrSyncEnabled = jest.fn(() => true);

jest.mock('../../../selectors/featureFlagController/qrSync', () => ({
  selectQrSyncEnabled: () => mockSelectQrSyncEnabled(),
}));

jest.mock('@metamask/design-system-react-native', () => {
  const actual = jest.requireActual('@metamask/design-system-react-native');
  const ReactActual = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');

  const MockBottomSheet = ReactActual.forwardRef(
    (
      {
        children,
        testID,
        goBack,
      }: {
        children: React.ReactNode;
        testID?: string;
        goBack?: () => void;
      },
      ref: React.Ref<{
        onOpenBottomSheet: () => void;
        onCloseBottomSheet: (callback?: () => void) => void;
      }>,
    ) => {
      ReactActual.useImperativeHandle(ref, () => ({
        onOpenBottomSheet: jest.fn(),
        onCloseBottomSheet: (callback?: () => void) => {
          goBack?.();
          callback?.();
        },
      }));
      return <View testID={testID}>{children}</View>;
    },
  );

  return {
    ...actual,
    BottomSheet: MockBottomSheet,
  };
});
const mockUseNavigation = useNavigation as jest.MockedFunction<
  typeof useNavigation
>;

describe('AddWallet', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSelectQrSyncEnabled.mockReturnValue(true);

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
        strings('multichain_accounts.import_wallet_description'),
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

    const rowTestIds = screen
      .getAllByTestId(
        new RegExp(
          `^(${AddWalletTestIds.IMPORT_WALLET_BUTTON}|${AddWalletTestIds.IMPORT_ACCOUNT_BUTTON}|${AddWalletTestIds.CREATE_WALLET_BUTTON}|${AddWalletTestIds.CONNECT_HARDWARE_BUTTON})$`,
        ),
      )
      .map((node) => node.props.testID);
    expect(rowTestIds).toEqual([
      AddWalletTestIds.IMPORT_WALLET_BUTTON,
      AddWalletTestIds.IMPORT_ACCOUNT_BUTTON,
      AddWalletTestIds.CREATE_WALLET_BUTTON,
      AddWalletTestIds.CONNECT_HARDWARE_BUTTON,
    ]);
  });

  it('imports SRP directly when QR sync is disabled', () => {
    mockSelectQrSyncEnabled.mockReturnValue(false);

    renderScreen(() => <AddWallet />, {
      name: 'AddWallet',
    });

    expect(
      screen.getByText(
        strings('multichain_accounts.add_wallet_srp_description'),
      ),
    ).toBeOnTheScreen();

    fireEvent.press(screen.getByTestId(AddWalletTestIds.IMPORT_WALLET_BUTTON));

    expect(
      screen.queryByTestId(AddWalletTestIds.IMPORT_OPTIONS_SHEET),
    ).not.toBeOnTheScreen();
    expect(mockedNavigate).toHaveBeenCalledWith(Routes.MULTI_SRP.IMPORT);
    expect(mockCreateEventBuilder).toHaveBeenCalledWith(
      MetaMetricsEvents.IMPORT_SECRET_RECOVERY_PHRASE_CLICKED,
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
      MetaMetricsEvents.CREATE_SECRET_RECOVERY_PHRASE_CLICKED,
    );

    await waitFor(() => {
      expect(mockCreateNewSecretRecoveryPhrase).toHaveBeenCalledTimes(1);
      expect(mockCreateEventBuilder).toHaveBeenCalledWith(
        MetaMetricsEvents.CREATE_SECRET_RECOVERY_PHRASE_COMPLETED,
      );
      // AddWallet is replaced by the backup flow so the backup screens don't
      // stack on top of this entry screen, passing the newly generated words so
      // ManualBackupStep1 skips the password prompt.
      expect(mockedDispatch).toHaveBeenCalledWith(
        StackActions.replace(Routes.SET_PASSWORD_FLOW.MANUAL_BACKUP_STEP_1, {
          seedPhrase: ['alpha', 'bravo', 'charlie'],
          keyringId: 'keyring:2',
          isNewWallet: true,
        }),
      );
    });
    expect(mockedNavigate).not.toHaveBeenCalled();
  });

  it('tracks failure event when creating a new wallet throws', async () => {
    mockCreateNewSecretRecoveryPhrase.mockRejectedValue(
      new Error('vault locked'),
    );

    renderScreen(() => <AddWallet />, {
      name: 'AddWallet',
    });

    fireEvent.press(screen.getByTestId(AddWalletTestIds.CREATE_WALLET_BUTTON));

    await waitFor(() => {
      expect(mockCreateEventBuilder).toHaveBeenCalledWith(
        MetaMetricsEvents.CREATE_SECRET_RECOVERY_PHRASE_FAILED,
      );
      expect(mockAddProperties).toHaveBeenCalledWith({
        error_message: 'vault locked',
      });
    });
  });

  it('opens the import wallet options', () => {
    renderScreen(() => <AddWallet />, {
      name: 'AddWallet',
    });

    expect(
      screen.queryByTestId(AddWalletTestIds.IMPORT_OPTIONS_SHEET),
    ).not.toBeOnTheScreen();

    fireEvent.press(screen.getByTestId(AddWalletTestIds.IMPORT_WALLET_BUTTON));

    expect(
      screen.getByTestId(AddWalletTestIds.IMPORT_OPTIONS_SHEET),
    ).toBeOnTheScreen();
    expect(mockedNavigate).not.toHaveBeenCalled();
  });

  it('opens the Secret Recovery Phrase import flow from import options', () => {
    renderScreen(() => <AddWallet />, {
      name: 'AddWallet',
    });

    fireEvent.press(screen.getByTestId(AddWalletTestIds.IMPORT_WALLET_BUTTON));
    fireEvent.press(
      screen.getByTestId(AddWalletTestIds.IMPORT_FROM_SRP_BUTTON),
    );

    expect(mockedNavigate).toHaveBeenCalledWith(Routes.MULTI_SRP.IMPORT);
    expect(mockedGoBack).not.toHaveBeenCalled();
    expect(mockCreateEventBuilder).toHaveBeenCalledWith(
      MetaMetricsEvents.IMPORT_SECRET_RECOVERY_PHRASE_CLICKED,
    );
    expect(mockTrackEvent).toHaveBeenCalledWith(
      MetaMetricsEvents.IMPORT_SECRET_RECOVERY_PHRASE_CLICKED,
    );
  });

  it('opens the extension sync flow from import options', () => {
    renderScreen(() => <AddWallet />, {
      name: 'AddWallet',
    });

    fireEvent.press(screen.getByTestId(AddWalletTestIds.IMPORT_WALLET_BUTTON));
    fireEvent.press(
      screen.getByTestId(AddWalletTestIds.IMPORT_FROM_EXTENSION_BUTTON),
    );

    expect(mockedNavigate).toHaveBeenCalledWith(
      Routes.ONBOARDING.ADD_DEVICE_TO_WALLET,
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

  it('shows an error alert when creating a new wallet fails', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(jest.fn());
    mockCreateNewSecretRecoveryPhrase.mockRejectedValueOnce(
      new Error('vault locked'),
    );

    renderScreen(() => <AddWallet />, {
      name: 'AddWallet',
    });

    fireEvent.press(screen.getByTestId(AddWalletTestIds.CREATE_WALLET_BUTTON));

    await waitFor(() => {
      expect(alertSpy).toHaveBeenCalledWith(
        strings('multichain_accounts.create_wallet_error_title'),
        strings('multichain_accounts.create_wallet_error_message'),
      );
    });
    expect(mockedDispatch).not.toHaveBeenCalled();
    alertSpy.mockRestore();
  });

  it('does not dispatch navigation if unmounted while creating a wallet', async () => {
    let resolveCreate: (value: {
      address: string;
      entropySource: string;
      words: string[];
    }) => void = () => undefined;
    mockCreateNewSecretRecoveryPhrase.mockImplementationOnce(
      async () =>
        new Promise((resolve) => {
          resolveCreate = resolve;
        }),
    );

    const { unmount } = renderScreen(() => <AddWallet />, {
      name: 'AddWallet',
    });

    fireEvent.press(screen.getByTestId(AddWalletTestIds.CREATE_WALLET_BUTTON));
    unmount();

    resolveCreate({
      address: '0x123',
      entropySource: 'keyring:2',
      words: ['alpha', 'bravo', 'charlie'],
    });

    await new Promise((resolve) => setImmediate(resolve));
    expect(mockedDispatch).not.toHaveBeenCalled();
  });
});
