import { Alert } from 'react-native';
import { strings } from '../../../../../locales/i18n';
import { describeKalshiError } from './kalshiErrors';

/** Where a Kalshi code was going. */
export type KalshiCodeChannel = 'email' | 'phone' | 'vendor_mfa';

/**
 * Sends a Kalshi code. On failure, shows a dialog whose Try again resends.
 * Never rejects.
 *
 * Try again runs `send` again, so any state `send` sets is set then too. The
 * caller does not get Try again's result back.
 *
 * @param send - Resolves `false` to stop quietly, without a dialog.
 * @param channel - Where the code is going, which picks the default message.
 * @returns Whether the code went out.
 */
export const sendCodeWithRetryDialog = async (
  send: () => Promise<boolean>,
  channel: KalshiCodeChannel = 'email',
): Promise<boolean> => {
  try {
    return await send();
  } catch (error) {
    Alert.alert(
      strings('kyc.kalshi_code_not_sent.title'),
      describeKalshiError(error) ??
        strings(`kyc.kalshi_code_not_sent.${channel}`),
      [
        { text: strings('kyc.kalshi_code_not_sent.cancel'), style: 'cancel' },
        {
          text: strings('kyc.kalshi_code_not_sent.try_again'),
          style: 'default',
          isPreferred: true,
          onPress: () => {
            void sendCodeWithRetryDialog(send, channel);
          },
        },
      ],
    );
    return false;
  }
};
