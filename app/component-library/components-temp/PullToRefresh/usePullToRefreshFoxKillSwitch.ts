import {
  createContext,
  useCallback,
  useContext,
  useSyncExternalStore,
} from 'react';
import { ReactReduxContext } from 'react-redux';
import { selectPullToRefreshFoxKillSwitch } from '../../../selectors/featureFlagController/pullToRefreshFoxKillSwitch';
import type { StateWithPartialEngine } from '../../../selectors/featureFlagController/types';

const FallbackReduxContext = createContext<{
  store?: {
    subscribe: (listener: () => void) => () => void;
    getState: () => unknown;
  };
} | null>(null);
const SafeReduxContext = ReactReduxContext ?? FallbackReduxContext;

const noopSubscribe = (): (() => void) => (): void => undefined;

/**
 * Reads `selectPullToRefreshFoxKillSwitch` from Redux when a `<Provider>` is
 * mounted and falls back to `false` (Fox enabled) when `PullToRefresh` is
 * rendered in isolation without a store.
 */
export const usePullToRefreshFoxKillSwitch = (): boolean => {
  const reduxContext = useContext(SafeReduxContext);
  const store = reduxContext?.store;

  const subscribe = useCallback(
    (onStoreChange: () => void) =>
      store ? store.subscribe(onStoreChange) : noopSubscribe(),
    [store],
  );

  const getSnapshot = useCallback((): boolean => {
    const state = store?.getState() as StateWithPartialEngine | undefined;
    if (!state?.engine?.backgroundState?.RemoteFeatureFlagController) {
      return false;
    }
    return selectPullToRefreshFoxKillSwitch(state);
  }, [store]);

  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
};
