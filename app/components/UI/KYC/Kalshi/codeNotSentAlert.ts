import { Alert } from 'react-native';
import { strings } from '../../../../../locales/i18n';
import { describeKalshiError } from './kalshiErrors';

/**
 * Sends a Kalshi email code. On failure, shows a dialog whose Try again resends.
 * Never rejects.
 *
 * @param send - Resolves `false` to stop quietly, without a dialog.
 * @returns Whether the code went out.
 */
export const sendCodeWithRetryDialog = async (
  send: () => Promise<boolean>,
): Promise<boolean> => {
  try {
    return await send();
  } catch (error) {
    Alert.alert(
      strings('kyc.kalshi_code_not_sent.title'),
      describeKalshiError(error) ?? strings('kyc.kalshi_code_not_sent.email'),
      [
        { text: strings('kyc.kalshi_code_not_sent.cancel'), style: 'cancel' },
        {
          text: strings('kyc.kalshi_code_not_sent.try_again'),
          style: 'default',
          isPreferred: true,
          onPress: () => {
            void sendCodeWithRetryDialog(send);
          },
        },
      ],
    );
    return false;
  }
};
