import { Linking } from 'react-native';

/**
 * Requests that the OS open this app's settings.
 *
 * @returns A promise that resolves when the launch request succeeds or rejects
 * with the native error if it fails.
 */
export async function openAppSettings(): Promise<void> {
  await Linking.openSettings();
}
