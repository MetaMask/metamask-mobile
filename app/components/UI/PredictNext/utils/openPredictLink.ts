import { Linking } from 'react-native';
import InAppBrowser from 'react-native-inappbrowser-reborn';
import Logger from '../../../../util/Logger';

export interface OpenPredictLinkOptions {
  /**
   * Runs when the in-app browser is unavailable or fails. Defaults to
   * `Linking.openURL`. Inside a sheet, never navigate to a screen here: the
   * sheet's Modal would hide it.
   */
  fallback?: () => unknown;
}

/**
 * Opens an external PredictNext link in the in-app browser, which presents
 * above the current screen, so a sheet beneath it keeps its state. Never
 * rejects: a failure is logged and handed to the fallback.
 */
export const openPredictLink = async (
  url: string,
  { fallback = async () => Linking.openURL(url) }: OpenPredictLinkOptions = {},
): Promise<void> => {
  try {
    if (await InAppBrowser.isAvailable()) {
      await InAppBrowser.open(url);
      return;
    }
  } catch (error) {
    Logger.error(
      error as Error,
      'PredictNext: failed to open the link in the in-app browser',
    );
  }

  try {
    await fallback();
  } catch (error) {
    Logger.error(error as Error, 'PredictNext: failed to open the link');
  }
};
