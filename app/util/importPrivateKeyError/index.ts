import { Alert } from 'react-native';
import { strings } from '../../../locales/i18n';

const DUPLICATE_ACCOUNT_ERROR_MESSAGE =
  'The account you are trying to import is a duplicate';

/**
 * Shows the alert for a failed private key import, with a specific message
 * when the account already exists in the wallet (e.g. derived from an SRP).
 *
 * @param error - The error thrown while importing the private key.
 */
export function showImportPrivateKeyErrorAlert(error: unknown): void {
  const isDuplicateAccount =
    error instanceof Error &&
    error.message.includes(DUPLICATE_ACCOUNT_ERROR_MESSAGE);

  Alert.alert(
    strings('import_private_key.error_title'),
    strings(
      isDuplicateAccount
        ? 'import_private_key.error_duplicate_account'
        : 'import_private_key.error_message',
    ),
  );
}
