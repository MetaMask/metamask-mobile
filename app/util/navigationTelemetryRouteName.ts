import Routes from '../constants/navigation/Routes';

export function toNavigationTelemetryRouteName(name: string): string {
  switch (name) {
    case Routes.WALLET.HOME:
      return Routes.WALLET_VIEW;
    case Routes.BROWSER.HOME:
      return Routes.BROWSER_VIEW;
    case Routes.WEBVIEW.MAIN:
      return Routes.WEBVIEW.SIMPLE;
    default:
      return name;
  }
}
