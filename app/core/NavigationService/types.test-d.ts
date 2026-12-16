import type { AppNavigationProp } from './types';

declare const navigation: AppNavigationProp;

// Valid route — must compile.
navigation.navigate('WalletTabHome');
navigation.navigate('WalletTabHome', { openNetworkSelector: true });
navigation.navigate('BrowserTabHome', { newTabUrl: 'https://example.com' });

// Invalid route — must be a type error. If this line ever compiles,
// the @ts-expect-error becomes "unused" and tsc fails: the regression guard.
// @ts-expect-error invalid route name must not be allowed
navigation.navigate('THISISATEST');

// Wrong params for a known route — must error.
// @ts-expect-error invalid param shape
navigation.navigate('CardAuthentication', { bogus: true });

// @ts-expect-error WalletView is a tab and analytics identity
navigation.navigate('WalletView');
// @ts-expect-error BrowserView is a tab and analytics identity
navigation.navigate('BrowserView');
// @ts-expect-error Wallet home takes flat params
navigation.navigate('WalletTabHome', { screen: 'WalletView' });
// @ts-expect-error Browser home takes flat params
navigation.navigate('BrowserTabHome', { screen: 'BrowserView' });

navigation.navigate('Webview', { url: 'https://example.com' });
navigation.navigate('Webview');
// @ts-expect-error Webview takes flat params
navigation.navigate('Webview', { screen: 'SimpleWebview' });
