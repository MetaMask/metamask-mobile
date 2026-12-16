import type {
  IPlatformDriver,
  ScreenName,
  StateOptions,
  StateSnapshot,
  StateSnapshotCapability,
} from '@metamask/client-mcp-core';
import type { Page } from '@playwright/test';

const SCREEN_DETECTION_MAP = new Map<string, ScreenName>([
  ['login', 'unlock'],
  ['login-with-biometric-switch', 'unlock'],
  ['login-password-input', 'unlock'],
  ['onboarding-screen', 'onboarding-welcome'],
  ['wallet-setup-screen-create-new-wallet-button-id', 'onboarding-welcome'],
  ['wallet-screen', 'home'],
  ['tab-bar-item-Wallet', 'home'],
  ['account-overview', 'home'],
  ['settings-scroll', 'settings'],
  ['settings-header', 'settings'],
]);

/** Route names mapped to the screen names of the test ID map; other routes pass through. */
export const ROUTE_SCREENS: Record<string, ScreenName> = {
  Login: 'unlock',
  Onboarding: 'onboarding-welcome',
  Home: 'home',
  WalletView: 'home',
  WalletTabHome: 'home',
  Settings: 'settings',
  SettingsView: 'settings',
};

/** The app modules the state read finds in the Metro registry, by `verboseName`. */
export const APP_MODULES = {
  engine: 'app/core/Engine/Engine.ts',
  store: 'app/store/index.ts',
  navigation: 'app/core/NavigationService/NavigationService.ts',
} as const;

const READ_TIMEOUT_MS = 2_000;

// Runs in the app (dev bundle). Reads only the unlock flag, the route, the
// selected account (shortened in the app) and the selected network: never the
// vault, keyrings, secrets or balances.
const READ_APP_STATE_EXPRESSION = `(() => {
  const paths = ${JSON.stringify(Object.values(APP_MODULES))};
  const exportsByPath = {};
  let left = paths.length;
  for (const mod of __r.getModules().values()) {
    if (mod.isInitialized && paths.indexOf(mod.verboseName) !== -1) {
      exportsByPath[mod.verboseName] = mod.publicModule.exports;
      if (--left === 0) break;
    }
  }
  const missing = paths.filter((path) => !exportsByPath[path]);
  if (missing.length) return JSON.stringify({ missing });
  const engine = exportsByPath[${JSON.stringify(APP_MODULES.engine)}].default;
  const store = exportsByPath[${JSON.stringify(APP_MODULES.store)}].store;
  const navigation = exportsByPath[${JSON.stringify(APP_MODULES.navigation)}].default;
  let engineReady = false;
  try { engineReady = Boolean(engine.context); } catch (e) {}
  const route = navigation.getCurrentRoute();
  const bg = store.getState().engine.backgroundState;
  const accounts = bg.AccountsController.internalAccounts;
  const account = accounts.accounts[accounts.selectedAccount];
  const address = account && account.address;
  const network = bg.NetworkController;
  const evm = bg.MultichainNetworkController.isEvmSelected !== false;
  const config = Object.values(network.networkConfigurationsByChainId).find((c) =>
    c.rpcEndpoints.some((e) => e.networkClientId === network.selectedNetworkClientId));
  return JSON.stringify({
    isUnlocked: bg.KeyringController.isUnlocked,
    route: route ? route.name : null,
    accountAddress: address ? address.slice(0, 6) + '\\u2026' + address.slice(-4) : null,
    chainId: evm && config ? parseInt(config.chainId, 16) : null,
    networkName: evm ? (config ? config.name : null) : bg.MultichainNetworkController.selectedMultichainNetworkChainId,
    engineReady,
  });
})()`;

// `hint` and `engineReady` join ExtensionState in the next client-mcp-core release.
type MobileStateSnapshot = StateSnapshot & {
  hint?: string;
  engineReady?: boolean;
};

interface AppRead {
  isUnlocked: boolean;
  route: string | null;
  accountAddress: string | null;
  chainId: number | null;
  networkName: string | null;
  engineReady: boolean;
}

export interface StateSnapshotCapabilityOptions {
  /** Resolver returning the current mobile platform driver (may be undefined if no session). */
  getPlatformDriver: () => IPlatformDriver | undefined;
}

export class MetaMaskMobileStateSnapshotCapability
  implements StateSnapshotCapability
{
  private readonly getPlatformDriver: () => IPlatformDriver | undefined;

  constructor(options: StateSnapshotCapabilityOptions) {
    this.getPlatformDriver = options.getPlatformDriver;
  }

  /**
   * Reads the state from the app's JS through the session's Hermes client
   * (core reports it as `source: 'app'`). When that fails (no Metro, app not
   * attached, modules not found), returns the driver's partial state with the
   * screen from the test IDs, marked as a stub with a hint.
   */
  async getState(
    page: Page | undefined,
    options: StateOptions,
  ): Promise<MobileStateSnapshot> {
    const platformDriver = this.getPlatformDriver();
    if (!platformDriver) {
      // No session: nothing can be read, so report only that.
      return { isLoaded: false, extensionId: '', source: 'stub' };
    }
    const read = await readApp(platformDriver);
    if ('error' in read) {
      const appState = await platformDriver.getAppState();
      const currentScreen = await this.detectCurrentScreen(page);
      return {
        ...appState,
        ...(currentScreen !== 'unknown' && { currentScreen }),
        source: 'stub',
        hint: `The app's JS state could not be read (${read.error}). Check that Metro runs on the session port and the app is attached (mm hermes-targets).`,
      };
    }
    const { route, ...state } = read;
    return {
      isLoaded: true,
      extensionId: options.extensionId ?? '',
      ...state,
      ...(route !== null && { currentScreen: ROUTE_SCREENS[route] ?? route }),
    };
  }

  async detectCurrentScreen(_page: Page | undefined): Promise<string> {
    const platformDriver = this.getPlatformDriver();
    if (!platformDriver) {
      return 'unknown';
    }
    try {
      const testIds = await platformDriver.getTestIds();
      for (const item of testIds) {
        const screen = SCREEN_DETECTION_MAP.get(item.testId);
        if (screen) {
          return screen;
        }
      }
      return 'unknown';
    } catch {
      return 'unknown';
    }
  }
}

async function readApp(
  platformDriver: IPlatformDriver,
): Promise<AppRead | { error: string }> {
  const outcome = await platformDriver
    .cdp({
      method: 'Runtime.evaluate',
      params: { expression: READ_APP_STATE_EXPRESSION, returnByValue: true },
      timeoutMs: READ_TIMEOUT_MS,
    })
    .catch((error: unknown) => ({
      ok: false as const,
      message: error instanceof Error ? error.message : String(error),
    }));
  if (!outcome.ok) {
    return { error: outcome.message };
  }
  const { result, exceptionDetails } = outcome.result as {
    result?: { value?: unknown };
    exceptionDetails?: { exception?: { description?: string }; text?: string };
  };
  if (exceptionDetails || typeof result?.value !== 'string') {
    return {
      error:
        exceptionDetails?.exception?.description?.split('\n')[0] ??
        exceptionDetails?.text ??
        'no result',
    };
  }
  const value = JSON.parse(result.value) as AppRead | { missing: string[] };
  return 'missing' in value
    ? { error: `modules not found: ${value.missing.join(', ')}` }
    : value;
}
