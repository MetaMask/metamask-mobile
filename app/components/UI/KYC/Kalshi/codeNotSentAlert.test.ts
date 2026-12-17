import { Alert, type AlertButton } from 'react-native';
import { KycApiError } from '@metamask/kyc-controller';
import { sendCodeWithRetryDialog } from './codeNotSentAlert';

const buttonsOfDialog = (): AlertButton[] =>
  jest.mocked(Alert.alert).mock.calls[0][2] ?? [];

describe('sendCodeWithRetryDialog', () => {
  beforeEach(() => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  });

  it('shows no dialog when the code went out', async () => {
    const send = jest.fn().mockResolvedValue(true);

    await expect(sendCodeWithRetryDialog(send)).resolves.toBe(true);

    expect(Alert.alert).not.toHaveBeenCalled();
  });

  it('shows no dialog when the send stopped on purpose', async () => {
    const send = jest.fn().mockResolvedValue(false);

    await expect(sendCodeWithRetryDialog(send)).resolves.toBe(false);

    expect(Alert.alert).not.toHaveBeenCalled();
  });

  it('shows the dialog with the default message and resolves false when the send throws', async () => {
    const send = jest.fn().mockRejectedValue(new Error('down'));

    await expect(sendCodeWithRetryDialog(send)).resolves.toBe(false);

    expect(Alert.alert).toHaveBeenCalledWith(
      "Couldn't send your code",
      "Kalshi couldn't send a code to your email right now. Try again in a few minutes.",
      expect.any(Array),
    );
    expect(buttonsOfDialog().map(({ text }) => text)).toStrictEqual([
      'Cancel',
      'Try again',
    ]);
  });

  it('names the phone in the default message of a phone code', async () => {
    const send = jest.fn().mockRejectedValue(new Error('down'));

    await sendCodeWithRetryDialog(send, 'phone');

    expect(Alert.alert).toHaveBeenCalledWith(
      "Couldn't send your code",
      "Kalshi couldn't send a code to your phone right now. Try again in a few minutes.",
      expect.any(Array),
    );
  });

  it('keeps the phone message when Try again fails again', async () => {
    const send = jest.fn().mockRejectedValue(new Error('down'));
    await sendCodeWithRetryDialog(send, 'phone');

    buttonsOfDialog()
      .find(({ text }) => text === 'Try again')
      ?.onPress?.();
    await new Promise(process.nextTick);

    expect(jest.mocked(Alert.alert).mock.calls[1][1]).toBe(
      "Kalshi couldn't send a code to your phone right now. Try again in a few minutes.",
    );
  });

  it('words a relay refusal in the dialog', async () => {
    const send = jest
      .fn()
      .mockRejectedValue(
        new KycApiError(503, 'down', 'idos_relay_unavailable'),
      );

    await sendCodeWithRetryDialog(send);

    expect(Alert.alert).toHaveBeenCalledWith(
      "Couldn't send your code",
      'The verification service is unavailable. Try again in a moment.',
      expect.any(Array),
    );
  });

  it('sends again from Try again, and shows the dialog again if it fails again', async () => {
    const send = jest.fn().mockRejectedValue(new Error('down'));
    await sendCodeWithRetryDialog(send);

    buttonsOfDialog()
      .find(({ text }) => text === 'Try again')
      ?.onPress?.();
    await new Promise(process.nextTick);

    expect(send).toHaveBeenCalledTimes(2);
    expect(Alert.alert).toHaveBeenCalledTimes(2);
  });

  it('does nothing from Cancel', async () => {
    const send = jest.fn().mockRejectedValue(new Error('down'));
    await sendCodeWithRetryDialog(send);

    buttonsOfDialog()
      .find(({ text }) => text === 'Cancel')
      ?.onPress?.();

    expect(send).toHaveBeenCalledTimes(1);
  });
});
