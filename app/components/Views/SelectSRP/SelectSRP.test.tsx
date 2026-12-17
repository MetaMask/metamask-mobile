import React from 'react';
import { fireEvent } from '@testing-library/react-native';
import renderWithProvider from '../../../util/test/renderWithProvider';
import Engine from '../../../core/Engine';

import {
  internalAccount1,
  internalAccount2,
  MOCK_ACCOUNTS_CONTROLLER_STATE,
} from '../../../util/test/accountsControllerTestUtils';
import { backgroundState } from '../../../util/test/initial-root-state';
import ExtendedKeyringTypes from '../../../constants/keyringTypes';

import SelectSRP from './SelectSRP';
import Routes from '../../../constants/navigation/Routes';
import { strings } from '../../../../locales/i18n';

const mockedNavigate = jest.fn();

jest.mock('@react-navigation/native', () => {
  const actualNav = jest.requireActual('@react-navigation/native');
  return {
    ...actualNav,
    useNavigation: () => ({
      navigate: mockedNavigate,
    }),
  };
});

const mockKeyring1 = {
  type: ExtendedKeyringTypes.hd,
  accounts: [internalAccount1.address],
  metadata: {
    id: '01JKZ55Y6KPCYH08M6B9VSZWKW',
    name: '',
  },
};

const mockKeyring2 = {
  type: ExtendedKeyringTypes.hd,
  accounts: [internalAccount2.address],
  metadata: {
    id: '01JKZ56KRVYEEHC601HSNW28T2',
    name: '',
  },
};

const initialState = {
  user: {
    seedphraseBackedUp: true,
    srpBackupState: {},
  },
  engine: {
    backgroundState: {
      ...backgroundState,
      AccountsController: MOCK_ACCOUNTS_CONTROLLER_STATE,
      KeyringController: {
        keyrings: [mockKeyring1, mockKeyring2],
      },
    },
  },
};

jest.mock('../../../core/Engine', () => {
  const { MOCK_ACCOUNTS_CONTROLLER_STATE: mockAccountsControllerState } =
    jest.requireActual('../../../util/test/accountsControllerTestUtils');
  return {
    context: {
      AccountsController: {
        state: mockAccountsControllerState,
      },
    },
  };
});

jest.mocked(Engine);

const render = () =>
  renderWithProvider(<SelectSRP />, {
    state: initialState,
  });

describe('SelectSRP', () => {
  beforeEach(() => {
    mockedNavigate.mockClear();
  });

  it('navigates to full-screen reveal SRP', () => {
    const { getByText } = render();
    fireEvent.press(
      getByText(`${strings('accounts.secret_recovery_phrase')} 1`),
    );
    expect(mockedNavigate).toHaveBeenCalledWith(
      Routes.SETTINGS.REVEAL_PRIVATE_CREDENTIAL,
      {
        shouldUpdateNav: true,
        keyringId: mockKeyring1.metadata.id,
      },
    );
  });

  it('uses onKeyringSelect override when provided', () => {
    const onKeyringSelect = jest.fn();
    const { getByText } = renderWithProvider(
      <SelectSRP onKeyringSelect={onKeyringSelect} />,
      {
        state: initialState,
      },
    );

    fireEvent.press(
      getByText(`${strings('accounts.secret_recovery_phrase')} 1`),
    );

    expect(onKeyringSelect).toHaveBeenCalledWith(mockKeyring1.metadata.id);
    expect(mockedNavigate).not.toHaveBeenCalled();
  });

  it('navigates to primary SRP backup when primary SRP is not backed up', () => {
    const { getByText } = renderWithProvider(<SelectSRP />, {
      state: {
        ...initialState,
        user: {
          seedphraseBackedUp: false,
          srpBackupState: {},
        },
      },
    });

    fireEvent.press(
      getByText(`${strings('accounts.secret_recovery_phrase')} 1`),
    );

    expect(mockedNavigate).toHaveBeenCalledWith(Routes.ACCOUNT_BACKUP.STEP_1_B);
  });

  it('navigates to ManualBackupStep1 when a secondary SRP is not backed up', () => {
    const { getByText } = renderWithProvider(<SelectSRP />, {
      state: {
        ...initialState,
        user: {
          seedphraseBackedUp: true,
          srpBackupState: {
            [mockKeyring2.metadata.id]: false,
          },
        },
      },
    });

    fireEvent.press(
      getByText(`${strings('accounts.secret_recovery_phrase')} 2`),
    );

    expect(mockedNavigate).toHaveBeenCalledWith(
      Routes.SET_PASSWORD_FLOW.MANUAL_BACKUP_STEP_1,
      {
        isNewWallet: true,
        settingsBackup: true,
        keyringId: mockKeyring2.metadata.id,
      },
    );
  });
});
