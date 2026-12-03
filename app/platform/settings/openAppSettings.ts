import { Linking } from 'react-native';

/**
 * Requests that the OS open this app's settings. Rejects with the native error on failure.
 */
export async function openAppSettings(): Promise<void> {
  await Linking.openSettings();
}
