import { useEffect, useEffectEvent, useSyncExternalStore } from 'react';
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

/**
 * Runs `handler` when the app resumes from background. `inactive -> active`
 * is not a foreground event.
 */
export function useOnAppForeground(handler: () => void): void {
  const onLifecycleEvent = useEffectEvent(handler);

  useEffect(
    () =>
      subscribeAppLifecycle(({ previous, current }) => {
        if (previous === 'background' && current === 'active') {
          onLifecycleEvent();
        }
      }),
    [],
  );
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
