// Type-level test, checked by `yarn lint:tsc:scheme-checked-url` and never
// executed. Each `@ts-expect-error` line must fail to compile: if one ever
// compiles, the directive is unused and tsc fails.
import React from 'react';
import sanitizeUrlInput from './sanitizeUrlInput';
import {
  checkNavigationScheme,
  isSchemeCheckedUrl,
  type SchemeCheckedUrl,
} from './schemeCheckedUrl';
import {
  openExternalUrl,
  openInAppBrowser,
  openInBrowserTab,
  type BrowserTabNavigation,
} from './schemeCheckedSinks';
import { SchemeCheckedWebView } from './SchemeCheckedWebView';

declare const untrusted: string;
declare const checked: SchemeCheckedUrl;
declare const navigation: BrowserTabNavigation;

const allowlist = { protocols: ['https:'] } as const;
const allowNavigation = (request: { url: string }) =>
  checkNavigationScheme(request.url, allowlist);

// External open: a checked URL compiles; a string, or sanitizeUrlInput
// output, does not.
void openExternalUrl(checked);
if (isSchemeCheckedUrl(untrusted, allowlist)) {
  void openExternalUrl(untrusted);
}
// @ts-expect-error a string has not passed the scheme check
void openExternalUrl(untrusted);
// @ts-expect-error sanitizeUrlInput does not check the scheme
void openExternalUrl(sanitizeUrlInput(untrusted));

// In-app browser sheet.
void openInAppBrowser(checked);
// @ts-expect-error a string has not passed the scheme check
void openInAppBrowser(untrusted);
// @ts-expect-error sanitizeUrlInput does not check the scheme
void openInAppBrowser(sanitizeUrlInput(untrusted));

// In-app browser tab.
openInBrowserTab(navigation, checked, { timestamp: 0 });
// @ts-expect-error a string has not passed the scheme check
openInBrowserTab(navigation, untrusted, { timestamp: 0 });
// @ts-expect-error sanitizeUrlInput does not check the scheme
openInBrowserTab(navigation, sanitizeUrlInput(untrusted), { timestamp: 0 });

// WebView: `source.uri` takes a checked URL, and a navigation handler built
// on checkNavigationScheme is required.
<SchemeCheckedWebView
  source={{ uri: checked }}
  onShouldStartLoadWithRequest={allowNavigation}
/>;
<SchemeCheckedWebView
  // @ts-expect-error a string has not passed the scheme check
  source={{ uri: untrusted }}
  onShouldStartLoadWithRequest={allowNavigation}
/>;
<SchemeCheckedWebView
  // @ts-expect-error sanitizeUrlInput does not check the scheme
  source={{ uri: sanitizeUrlInput(untrusted) }}
  onShouldStartLoadWithRequest={allowNavigation}
/>;
// @ts-expect-error onShouldStartLoadWithRequest is required
<SchemeCheckedWebView source={{ uri: checked }} />;
<SchemeCheckedWebView
  source={{ uri: checked }}
  // @ts-expect-error a plain boolean is not a scheme-checked decision
  onShouldStartLoadWithRequest={() => true}
/>;

// WebView: originWhitelist is fixed to ['*'] and cannot be passed.
<SchemeCheckedWebView
  source={{ uri: checked }}
  onShouldStartLoadWithRequest={allowNavigation}
  // @ts-expect-error originWhitelist is not a prop of the wrapper
  originWhitelist={['https://*']}
/>;
