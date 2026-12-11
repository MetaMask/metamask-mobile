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
 * iOS rejects an `open` made while another in-app browser is on screen with
 * this message (react-native-inappbrowser-reborn 3.7, `RNInAppBrowser.m`).
 * That is a repeat tap, not a failure: the link is already showing.
 */
const ALREADY_PRESENTED_MESSAGE =
  'Another InAppBrowser is already being presented.';

const isAlreadyPresented = (error: unknown): boolean =>
  error instanceof Error && error.message === ALREADY_PRESENTED_MESSAGE;

/**
 * Opens an external PredictNext link in the in-app browser, which presents
 * above the current screen, so a sheet beneath it keeps its state. A failure
 * is logged and handed to the fallback. The returned promise is not expected
 * to reject; callers still attach a handler because the lint rules forbid
 * floating promises.
 *
 * A repeat tap while a browser is already open never reaches the fallback,
 * so it cannot send the user out of the app: iOS rejects it with
 * `ALREADY_PRESENTED_MESSAGE`, which is skipped, and Android resolves the
 * first call and leaves the repeat call pending without opening anything.
 * Nothing is held between calls, so no link can get stuck.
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
    if (isAlreadyPresented(error)) {
      Logger.log(
        'PredictNext: skipped a link tap while the in-app browser is open',
      );
      return;
    }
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
