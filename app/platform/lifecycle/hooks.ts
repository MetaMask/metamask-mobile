import { useEffect, useEffectEvent, useSyncExternalStore } from 'react';
import {
  getAppLifecycleState,
  subscribeAppLifecycle,
  subscribeAppResume,
} from './lifecycle';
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

/**
 * Runs `handler` when the app becomes active after being in background,
 * even if it passes through inactive first.
 */
export function useOnAppForeground(handler: () => void): void {
  const onLifecycleEvent = useEffectEvent(handler);

  useEffect(() => subscribeAppResume(() => onLifecycleEvent()), []);
}

/**
 * Runs `handler` when the app enters background from active or inactive.
 */
export function useOnAppBackground(handler: () => void): void {
  const onLifecycleEvent = useEffectEvent(handler);

  useEffect(
    () =>
      subscribeAppLifecycle(({ previous, current }) => {
        if (previous !== 'background' && current === 'background') {
          onLifecycleEvent();
        }
      }),
    [],
  );
}
