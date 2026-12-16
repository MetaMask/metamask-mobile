import { act, fireEvent } from '@testing-library/react-native';
import InAppBrowser from 'react-native-inappbrowser-reborn';

/** Leave KYC and platform link handling intact; simulate native dismissal. */
export const mockKycBrowser = (): jest.SpiedFunction<
  typeof InAppBrowser.open
> => {
  jest.spyOn(InAppBrowser, 'isAvailable').mockResolvedValue(true);
  return jest
    .spyOn(InAppBrowser, 'open')
    .mockResolvedValue({ type: 'dismiss' });
};

export const pressKycLink = async (
  link: Parameters<typeof fireEvent.press>[0],
): Promise<void> => {
  await act(async () => {
    fireEvent.press(link);
  });
};
