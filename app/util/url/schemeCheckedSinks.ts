import { Linking } from 'react-native';
import InAppBrowser, {
  type BrowserResult,
  type InAppBrowserOptions,
} from 'react-native-inappbrowser-reborn';
import Routes from '../../constants/navigation/Routes';
import type { BrowserParams } from '../../components/Views/Browser/Browser.types';
import type { SchemeCheckedUrl } from './schemeCheckedUrl';

/**
 * The part of a navigation object `openInBrowserTab` uses. `AppNavigationProp`
 * satisfies it.
 */
export interface BrowserTabNavigation {
  navigate: (route: typeof Routes.BROWSER.HOME, params: BrowserParams) => void;
}

/**
 * Opens a scheme-checked URL with the OS (`Linking.openURL`).
 *
 * @param url - A URL that has passed `isSchemeCheckedUrl`.
 * @returns The `Linking.openURL` promise.
 */
export const openExternalUrl = async (
  url: SchemeCheckedUrl,
): Promise<unknown> => Linking.openURL(url);

/**
 * Opens a scheme-checked URL in the in-app browser sheet
 * (`react-native-inappbrowser-reborn`).
 *
 * @param url - A URL that has passed `isSchemeCheckedUrl`.
 * @param options - Options passed to `InAppBrowser.open`.
 * @returns The `InAppBrowser.open` promise.
 */
export const openInAppBrowser = async (
  url: SchemeCheckedUrl,
  ...options: [InAppBrowserOptions?]
): Promise<BrowserResult> => InAppBrowser.open(url, ...options);

/**
 * Opens a scheme-checked URL in a new tab of the MetaMask in-app browser.
 *
 * @param navigation - The navigation object of the calling screen.
 * @param url - A URL that has passed `isSchemeCheckedUrl`.
 * @param params - The remaining browser route params.
 */
export const openInBrowserTab = (
  navigation: BrowserTabNavigation,
  url: SchemeCheckedUrl,
  params: Omit<BrowserParams, 'newTabUrl'>,
): void => {
  navigation.navigate(Routes.BROWSER.HOME, { ...params, newTabUrl: url });
};
