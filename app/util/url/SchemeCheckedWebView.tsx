import React, { forwardRef } from 'react';
import { WebView, type WebViewProps } from '@metamask/react-native-webview';
import type {
  ShouldStartLoadRequest,
  WebViewSourceHtml,
  WebViewSourceUri,
} from '@metamask/react-native-webview/lib/WebViewTypes';
import type {
  SchemeCheckedNavigation,
  SchemeCheckedUrl,
} from './schemeCheckedUrl';

/**
 * react-native-webview hands any URL that fails `originWhitelist` to
 * `Linking.openURL` before consulting `onShouldStartLoadWithRequest`, which
 * would leak custom-scheme deeplinks to the OS. Allowing every origin routes
 * every navigation through `onShouldStartLoadWithRequest` instead.
 */
const ALL_ORIGINS = ['*'];

export type SchemeCheckedWebViewSource =
  | (Omit<WebViewSourceUri, 'uri'> & { uri: SchemeCheckedUrl })
  | WebViewSourceHtml;

export type SchemeCheckedWebViewProps = Omit<
  WebViewProps,
  'source' | 'originWhitelist' | 'onShouldStartLoadWithRequest'
> & {
  source: SchemeCheckedWebViewSource;
  onShouldStartLoadWithRequest: (
    request: ShouldStartLoadRequest,
  ) => SchemeCheckedNavigation;
};

/**
 * A WebView that loads only a scheme-checked `source.uri`, requires a
 * navigation handler built on `checkNavigationScheme`, and fixes
 * `originWhitelist` to `['*']` so that handler sees every navigation.
 */
export const SchemeCheckedWebView = forwardRef<
  WebView,
  SchemeCheckedWebViewProps
>((props, ref) => (
  <WebView {...props} ref={ref} originWhitelist={ALL_ORIGINS} />
));

SchemeCheckedWebView.displayName = 'SchemeCheckedWebView';
