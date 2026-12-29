import Routes from '../constants/navigation/Routes';

export function toNavigationTelemetryRouteName(name: string): string {
  switch (name) {
    case Routes.HW.CONNECT:
      return 'SelectHardwareWallet';
    case Routes.HW.CONNECT_QR_DEVICE:
      return 'ConnectQRHardware';
    case Routes.HW.CONNECT_LEDGER:
      return 'LedgerConnect';
    case Routes.WALLET.HOME:
      return Routes.WALLET_VIEW;
    case Routes.BROWSER.HOME:
      return Routes.BROWSER_VIEW;
    default:
      return name;
  }
}
