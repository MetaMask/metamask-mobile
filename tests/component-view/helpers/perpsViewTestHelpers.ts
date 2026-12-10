import type { Store } from '@reduxjs/toolkit';
import {
  DEFAULT_ORDER_BOOK_PREFERENCES,
  type MarginMode,
  type OrderBookPreferences,
  type PerpsActiveProviderMode,
  type PerpsControllerState,
  type PerpsMode,
  type PerpsProviderType,
} from '@metamask/perps-controller';
import { strings } from '../../../locales/i18n';
import Engine from '../../../app/core/Engine';
import ReduxService from '../../../app/core/redux/ReduxService';
import { updateBgState } from '../../../app/core/redux/slices/engine';
import type { ReduxStore } from '../../../app/core/redux/types';
import type { RootState } from '../../../app/reducers';
import type { DeepPartial } from '../../../app/util/test/renderWithProvider';
import { selectPerpsLighterProviderEnabledFlag } from '../../../app/components/UI/Perps/selectors/featureFlags';

/**
 * Shared helpers for Perps component/view tests.
 * Add only what view tests need; use i18n (strings()) for any user-facing labels to stay consistent with the app.
 */

/**
 * Builds a `PerpsController` Redux override for `activeProvider` and an optional
 * saved `defaultProvider` (plus any extra `PerpsController` fields).
 */
export const perpsProviderState = (
  activeProvider: PerpsActiveProviderMode,
  defaultProvider?: PerpsProviderType,
  extra?: Partial<PerpsControllerState>,
): DeepPartial<RootState> => ({
  engine: {
    backgroundState: {
      PerpsController: {
        activeProvider,
        ...(defaultProvider ? { defaultProvider } : {}),
        ...extra,
      },
    },
  },
});

/**
 * Sets the Lighter build flag for a describe block and restores the previous
 * value after each test. The `perpsTwoExchangeState` presets also enable the
 * remote flag. When no remote flag is configured, the selector falls back to
 * the build flag.
 *
 * `selectPerpsLighterProviderEnabledFlag` reads the env var inside a memoized
 * selector keyed only on the remote flags, so its cache is cleared on both
 * sides. Otherwise a later test that shares the same remote-flags reference
 * reads the stale value, depending on random test order.
 */
export const withLighterBuildEnabled = (): void => {
  let previous: string | undefined;
  beforeEach(() => {
    previous = process.env.MM_PERPS_LIGHTER_PROVIDER_ENABLED;
    process.env.MM_PERPS_LIGHTER_PROVIDER_ENABLED = 'true';
    selectPerpsLighterProviderEnabledFlag.clearCache();
  });
  afterEach(() => {
    selectPerpsLighterProviderEnabledFlag.clearCache();
    if (previous === undefined) {
      delete process.env.MM_PERPS_LIGHTER_PROVIDER_ENABLED;
    } else {
      process.env.MM_PERPS_LIGHTER_PROVIDER_ENABLED = previous;
    }
  });
};

/** Labels from i18n (same keys as PerpsModifyActionSheet). Used by PerpsSelectModifyActionView.view.test. */
export function getModifyActionLabels() {
  return {
    title: strings('perps.modify.title'),
    addPosition: strings('perps.modify.add_to_position'),
    reducePosition: strings('perps.modify.reduce_position'),
    flipPosition: strings('perps.modify.flip_position'),
    close: strings('navigation.close'),
  };
}

interface EngineWithState {
  state?: Record<string, unknown>;
  context: typeof Engine.context;
}

type ProLayoutPreferencesPatch = Record<string, unknown>;

type WirePerpsControllerForStoreCleanup = () => void;

/**
 * Creates a typed bridge between the mocked Engine state and Redux.
 *
 * Staging mirrors a controller update without notifying Redux. Flushing
 * delivers the staged state through the same reducer action used by
 * EngineService, which lets view tests control that boundary explicitly.
 *
 * @param store - Redux store used by the component-view renderer.
 * @returns State staging, flushing, synchronization, and cleanup utilities.
 */
export function createPerpsControllerStateHarness(store: Store) {
  const engineWithState = Engine as unknown as EngineWithState;
  const previousEngineState = engineWithState.state;

  const stage = (patch: Partial<PerpsControllerState>): void => {
    const backgroundState = store.getState().engine.backgroundState as Record<
      string,
      unknown
    >;
    const existingPerps =
      (backgroundState.PerpsController as
        | Partial<PerpsControllerState>
        | undefined) ?? {};
    const existingEnginePerps =
      (engineWithState.state?.PerpsController as
        | Partial<PerpsControllerState>
        | undefined) ?? {};

    engineWithState.state = {
      ...(engineWithState.state ?? {}),
      PerpsController: {
        ...existingPerps,
        ...existingEnginePerps,
        ...patch,
      },
    };
  };

  const flush = (): void => {
    store.dispatch(updateBgState({ key: 'PerpsController' }));
  };

  const sync = (patch: Partial<PerpsControllerState>): void => {
    stage(patch);
    flush();
  };

  const cleanup = (): void => {
    engineWithState.state = previousEngineState;
  };

  return { stage, flush, sync, cleanup };
}

/**
 * Mirrors real PerpsController messengers so Pro preference / mode writes
 * update Redux selectors in component view tests.
 *
 * Returns a cleanup that restores the previous `ReduxService.store` and the
 * original `setProLayoutPreferences` / `setPerpsMode` /
 * `setOrderBookPreferences` / `saveMarginMode` implementations so later
 * suites on the same Jest worker do not dispatch against a disposed store.
 */
export function wirePerpsControllerForStore(
  store: Store,
): WirePerpsControllerForStoreCleanup {
  let previousStore: ReduxStore | undefined;
  try {
    previousStore = ReduxService.store;
  } catch {
    previousStore = undefined;
  }

  // Haptics/toasts read gates via ReduxService.store; without this, place-order
  // success notifications fail-open after Logger.error("store does not exist").
  ReduxService.store = store as unknown as ReduxStore;

  const perpsController = Engine.context.PerpsController as unknown as {
    setProLayoutPreferences: (prefs: ProLayoutPreferencesPatch) => void;
    setPerpsMode: (mode: PerpsMode) => void;
    setVisibleCandleCount: (count: number) => void;
    setOrderBookPreferences: (patch: Partial<OrderBookPreferences>) => void;
    saveMarginMode: (
      symbol: string,
      marginMode: MarginMode,
      providerId?: PerpsProviderType,
    ) => void;
  };
  const originalSetProLayoutPreferences =
    perpsController.setProLayoutPreferences;
  const originalSetPerpsMode = perpsController.setPerpsMode;
  const originalSetVisibleCandleCount = perpsController.setVisibleCandleCount;
  const originalSetOrderBookPreferences =
    perpsController.setOrderBookPreferences;
  const originalSaveMarginMode = perpsController.saveMarginMode;
  const stateHarness = createPerpsControllerStateHarness(store);

  perpsController.setProLayoutPreferences = jest.fn((prefs) => {
    const backgroundState = store.getState().engine.backgroundState as Record<
      string,
      unknown
    >;
    const existingPerps =
      (backgroundState.PerpsController as
        | Record<string, unknown>
        | undefined) ?? {};
    const existingPrefs =
      (existingPerps.proLayoutPreferences as
        | Record<string, unknown>
        | undefined) ?? {};

    stateHarness.sync({
      proLayoutPreferences: {
        ...existingPrefs,
        ...prefs,
      } as PerpsControllerState['proLayoutPreferences'],
    });
  });

  perpsController.setPerpsMode = jest.fn((mode) => {
    stateHarness.sync({ mode });
  });

  perpsController.setVisibleCandleCount = jest.fn((count: number) => {
    stateHarness.sync({ visibleCandleCount: count });
  });

  perpsController.setOrderBookPreferences = jest.fn((patch) => {
    const backgroundState = store.getState().engine.backgroundState as Record<
      string,
      unknown
    >;
    const existingPerps =
      (backgroundState.PerpsController as
        | Record<string, unknown>
        | undefined) ?? {};
    const existingPrefs =
      (existingPerps.orderBookPreferences as
        | Partial<OrderBookPreferences>
        | undefined) ?? {};

    stateHarness.sync({
      orderBookPreferences: {
        ...DEFAULT_ORDER_BOOK_PREFERENCES,
        ...existingPrefs,
        ...patch,
      },
    });
  });

  perpsController.saveMarginMode = jest.fn((symbol, marginMode, providerId) => {
    if (marginMode !== 'isolated' && marginMode !== 'cross') {
      return;
    }
    const backgroundState = store.getState().engine.backgroundState as Record<
      string,
      Partial<PerpsControllerState> | undefined
    >;
    const existing = backgroundState.PerpsController ?? {};
    const networkKey = existing.isTestnet ? 'testnet' : 'mainnet';
    const provider =
      providerId ??
      existing.effectiveProvider ??
      (existing.activeProvider === 'aggregated'
        ? existing.defaultProvider
        : existing.activeProvider) ??
      'hyperliquid';
    const configurations = existing.tradeConfigurations ?? {
      mainnet: {},
      testnet: {},
    };
    const networkConfigurations = configurations[networkKey] ?? {};
    const providerConfigurations = networkConfigurations[provider] ?? {};
    const marketConfiguration = providerConfigurations[symbol] ?? {};

    stateHarness.sync({
      tradeConfigurations: {
        ...configurations,
        [networkKey]: {
          ...networkConfigurations,
          [provider]: {
            ...providerConfigurations,
            [symbol]: {
              ...marketConfiguration,
              marginMode,
            },
          },
        },
      },
    });
  });

  return () => {
    perpsController.setProLayoutPreferences = originalSetProLayoutPreferences;
    perpsController.setPerpsMode = originalSetPerpsMode;
    perpsController.setVisibleCandleCount = originalSetVisibleCandleCount;
    perpsController.setOrderBookPreferences = originalSetOrderBookPreferences;
    perpsController.saveMarginMode = originalSaveMarginMode;
    stateHarness.cleanup();
    if (previousStore) {
      ReduxService.store = previousStore;
    }
  };
}
