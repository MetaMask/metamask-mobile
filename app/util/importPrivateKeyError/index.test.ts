import { Alert } from 'react-native';
import { KeyringControllerErrorMessage } from '@metamask/keyring-controller';
import { strings } from '../../../locales/i18n';
import { showImportPrivateKeyErrorAlert } from '.';

describe('showImportPrivateKeyErrorAlert', () => {
  let alertSpy: jest.SpyInstance;

  beforeEach(() => {
    alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  });

  afterEach(() => {
    alertSpy.mockRestore();
  });

  it('shows the duplicate account message when the account already exists', () => {
    showImportPrivateKeyErrorAlert(
      new Error(KeyringControllerErrorMessage.DuplicatedAccount),
    );

    expect(alertSpy).toHaveBeenCalledWith(
      strings('import_private_key.error_title'),
      strings('import_private_key.error_duplicate_account'),
    );
  });

  it('shows the generic message for other errors', () => {
    showImportPrivateKeyErrorAlert(
      new Error('KeyringController - Cannot import invalid private key.'),
    );

    expect(alertSpy).toHaveBeenCalledWith(
      strings('import_private_key.error_title'),
      strings('import_private_key.error_message'),
    );
  });

  it('shows the generic message for non-Error values', () => {
    showImportPrivateKeyErrorAlert('boom');

    expect(alertSpy).toHaveBeenCalledWith(
      strings('import_private_key.error_title'),
      strings('import_private_key.error_message'),
    );
  });
});
