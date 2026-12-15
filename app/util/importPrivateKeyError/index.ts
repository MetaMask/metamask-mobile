import { Alert } from 'react-native';
import { KeyringControllerErrorMessage } from '@metamask/keyring-controller';
import { strings } from '../../../locales/i18n';

/**
 * Shows the alert for a failed private key import, with a specific message
 * when the account already exists in the wallet (e.g. derived from an SRP).
 *
 * @param error - The error thrown while importing the private key.
 */
export function showImportPrivateKeyErrorAlert(error: unknown): void {
  const isDuplicateAccount =
    error instanceof Error &&
    error.message.includes(KeyringControllerErrorMessage.DuplicatedAccount);

  Alert.alert(
    strings('import_private_key.error_title'),
    strings(
      isDuplicateAccount
        ? 'import_private_key.error_duplicate_account'
        : 'import_private_key.error_message',
    ),
  );
}
