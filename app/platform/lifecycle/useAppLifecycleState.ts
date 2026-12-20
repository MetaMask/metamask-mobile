import { useSyncExternalStore } from 'react';
import { getAppLifecycleState, subscribeAppLifecycle } from './lifecycle';
import type { AppLifecycleState } from './types';

/**
 * Returns the current normalized app lifecycle state and re-renders on change.
 */
export function useAppLifecycleState(): AppLifecycleState {
  return useSyncExternalStore(
    subscribeAppLifecycle,
    getAppLifecycleState,
    getAppLifecycleState,
  );
}
