import type {
  IPlatformDriver,
  ScreenName,
  StateOptions,
  StateSnapshot,
  StateSnapshotCapability,
} from '@metamask/client-mcp-core';
import type { Page } from '@playwright/test';
import type Routes from '../../../app/constants/navigation/Routes';
import type { RootState } from '../../../app/reducers';

type RouteName<Tree> = Tree extends string
  ? Tree
  : { [Key in keyof Tree]: RouteName<Tree[Key]> }[keyof Tree];
type StoreExports = typeof import('../../../app/store');
type NavigationServiceExports =
  typeof import('../../../app/core/NavigationService/NavigationService');

/** Leaf route names mapped to screen names; other routes pass through. */
export const ROUTE_SCREENS: Record<string, ScreenName> = {
  Login: 'unlock',
  Onboarding: 'onboarding-welcome',
  WalletView: 'home',
  Settings: 'settings',
} satisfies Partial<Record<RouteName<typeof Routes>, ScreenName>>;

/** The app modules the state read finds in the Metro registry, by `verboseName`. */
export const APP_MODULES = {
  store: 'app/store/index.ts',
  navigation: 'app/core/NavigationService/NavigationService.ts',
} as const;

const READ_TIMEOUT_MS = 2_000;

interface MetroModule {
  verboseName?: string;
  isInitialized: boolean;
  publicModule: { exports: unknown };
}

interface MetroRequire {
  getModules: () => Map<number, MetroModule>;
}

/**
 * Runs in the app (dev bundle) as source text, so it may use only its
 * parameters and JS globals, and no named local functions (tsx's keepNames
 * wraps them in an `__name` the app lacks). Reads only the unlock flag, the
 * route, the selected account (shortened in the app) and the selected network:
 * never the vault, keyrings, secrets or balances.
 *
 * @param metroRequire - The app's `__r`.
 * @param modulePaths - {@link APP_MODULES}.
 * @returns The read, or why it failed, as JSON.
 */
/* istanbul ignore next -- coverage counters would be out of scope in the app */
function readAppState(
  metroRequire: MetroRequire,
  modulePaths: typeof APP_MODULES,
): string {
  const paths: string[] = Object.values(modulePaths);
  const modules: Record<string, MetroModule> = {};
  let left = paths.length;
  for (const mod of metroRequire.getModules().values()) {
    if (mod.verboseName && paths.includes(mod.verboseName)) {
      modules[mod.verboseName] = mod;
      if (--left === 0) break;
    }
  }
  const missing = paths.filter((path) => !modules[path]);
  if (missing.length) return JSON.stringify({ missing });
  if (paths.some((path) => !modules[path].isInitialized)) {
    return JSON.stringify({ loading: 'app modules not initialized' });
  }
  const store: StoreExports['store'] | undefined = (
    modules[modulePaths.store].publicModule.exports as StoreExports
  ).store;
  const navigation = (
    modules[modulePaths.navigation].publicModule
      .exports as NavigationServiceExports
  ).default;
  const bg: Partial<RootState['engine']['backgroundState']> | undefined =
    store?.getState().engine.backgroundState;
  if (
    !bg?.KeyringController ||
    !bg.AccountsController ||
    !bg.NetworkController ||
    !bg.MultichainNetworkController
  ) {
    return JSON.stringify({ loading: 'the store is not ready' });
  }
  const route = navigation.getCurrentRoute();
  const accounts = bg.AccountsController.internalAccounts;
  const address = accounts.accounts[accounts.selectedAccount]?.address;
  const network = bg.NetworkController;
  const evm = bg.MultichainNetworkController.isEvmSelected;
  const config = Object.values(network.networkConfigurationsByChainId).find(
    (c) =>
      c.rpcEndpoints.some(
        (e) => e.networkClientId === network.selectedNetworkClientId,
      ),
  );
  return JSON.stringify({
    isUnlocked: bg.KeyringController.isUnlocked,
    route: route?.name ?? null,
    accountAddress: address
      ? `${address.slice(0, 6)}\u2026${address.slice(-4)}`
      : null,
    chainId: evm && config ? parseInt(config.chainId, 16) : null,
    networkName: evm
      ? (config?.name ?? null)
      : bg.MultichainNetworkController.selectedMultichainNetworkChainId,
  });
}

const READ_APP_STATE_EXPRESSION = `(${readAppState.toString()})(__r, ${JSON.stringify(APP_MODULES)})`;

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
