import { useEffect, useRef, useSyncExternalStore } from 'react';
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
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(
    () =>
      subscribeAppLifecycle(({ previous, current }) => {
        if (previous === 'background' && current === 'active') {
          handlerRef.current();
        }
      }),
    [],
  );
}

/**
 * Runs `handler` when the app enters background from active or inactive.
 */
export function useOnAppBackground(handler: () => void): void {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(
    () =>
      subscribeAppLifecycle(({ previous, current }) => {
        if (previous !== 'background' && current === 'background') {
          handlerRef.current();
        }
      }),
    [],
  );
}
