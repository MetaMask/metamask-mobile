import type {
  IPlatformDriver,
  ScreenName,
  StateOptions,
  StateSnapshot,
  StateSnapshotCapability,
} from '@metamask/client-mcp-core';
import type { Page } from '@playwright/test';

/** Leaf route names mapped to screen names; other routes pass through. */
export const ROUTE_SCREENS: Record<string, ScreenName> = {
  Login: 'unlock',
  Onboarding: 'onboarding-welcome',
  WalletView: 'home',
  Settings: 'settings',
};

/** The app modules the state read finds in the Metro registry, by `verboseName`. */
export const APP_MODULES = {
  store: 'app/store/index.ts',
  navigation: 'app/core/NavigationService/NavigationService.ts',
} as const;

const READ_TIMEOUT_MS = 2_000;

// Runs in the app (dev bundle). Reads only the unlock flag, the route, the
// selected account (shortened in the app) and the selected network: never the
// vault, keyrings, secrets or balances.
const READ_APP_STATE_EXPRESSION = `(() => {
  const paths = ${JSON.stringify(Object.values(APP_MODULES))};
  const modules = {};
  let left = paths.length;
  for (const mod of __r.getModules().values()) {
    if (paths.indexOf(mod.verboseName) !== -1) {
      modules[mod.verboseName] = mod;
      if (--left === 0) break;
    }
  }
  const missing = paths.filter((path) => !modules[path]);
  if (missing.length) return JSON.stringify({ missing });
  if (paths.some((path) => !modules[path].isInitialized)) {
    return JSON.stringify({ loading: 'app modules not initialized' });
  }
  const exportsByPath = {};
  paths.forEach((path) => { exportsByPath[path] = modules[path].publicModule.exports; });
  const store = exportsByPath[${JSON.stringify(APP_MODULES.store)}].store;
  const navigation = exportsByPath[${JSON.stringify(APP_MODULES.navigation)}].default;
  const engineState = store && store.getState().engine;
  const bg = engineState && engineState.backgroundState;
  if (!bg || !bg.KeyringController || !bg.AccountsController || !bg.NetworkController || !bg.MultichainNetworkController) {
    return JSON.stringify({ loading: 'the store is not ready' });
  }
  const route = navigation.getCurrentRoute();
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
  });
})()`;

// `hint` joins ExtensionState in the next client-mcp-core release.
type MobileStateSnapshot = StateSnapshot & { hint?: string };

interface AppRead {
  isUnlocked: boolean;
  route: string | null;
  accountAddress: string | null;
  chainId: number | null;
  networkName: string | null;
}

interface ReadFailure {
  cause: 'loading' | 'connection' | 'other';
  detail: string;
}

const HINTS: Record<ReadFailure['cause'], (detail: string) => string> = {
  loading: (detail) =>
    `The app's JS is still loading (${detail}). Retry mm get-state in a few seconds.`,
  connection: (detail) =>
    `The app's JS state could not be read (${detail}). Check that Metro runs on the session port and the app is attached (mm hermes-targets).`,
  other: (detail) => `The app's JS state could not be read (${detail}).`,
};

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
   * (core reports it as `source: 'app'`). When that fails, returns the
   * driver's partial state as a stub, with a hint by cause.
   */
  async getState(
    _page: Page | undefined,
    options: StateOptions,
  ): Promise<MobileStateSnapshot> {
    const platformDriver = this.getPlatformDriver();
    if (!platformDriver) {
      // No session: nothing can be read, so report only that.
      return { isLoaded: false, extensionId: '', source: 'stub' };
    }
    const read = await readApp(platformDriver);
    if ('cause' in read) {
      return {
        ...(await platformDriver.getAppState()),
        source: 'stub',
        hint: HINTS[read.cause](read.detail),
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

  async detectCurrentScreen(page: Page | undefined): Promise<string> {
    return (await this.getState(page, {})).currentScreen ?? 'unknown';
  }
}

async function readApp(
  platformDriver: IPlatformDriver,
): Promise<AppRead | ReadFailure> {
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
    return {
      cause: /HERMES_(CONNECTION_FAILED|TIMEOUT)/u.test(outcome.message)
        ? 'connection'
        : 'other',
      detail: outcome.message,
    };
  }
  const { result, exceptionDetails } = outcome.result as {
    result?: { value?: unknown };
    exceptionDetails?: { exception?: { description?: string }; text?: string };
  };
  if (exceptionDetails || typeof result?.value !== 'string') {
    const detail =
      exceptionDetails?.exception?.description?.split('\n')[0] ??
      exceptionDetails?.text ??
      'no result';
    return { cause: detail.includes('__r') ? 'loading' : 'other', detail };
  }
  const value = JSON.parse(result.value) as
    | AppRead
    | { missing: string[] }
    | { loading: string };
  if ('missing' in value) {
    return {
      cause: 'other',
      detail: `modules not found: ${value.missing.join(', ')}`,
    };
  }
  return 'loading' in value
    ? { cause: 'loading', detail: value.loading }
    : value;
}
