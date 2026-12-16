import { useEffect, useRef, useSyncExternalStore } from 'react';
import {
  getAppLifecycleState,
  subscribeAppLifecycle,
  subscribeAppLifecycleState,
} from './lifecycle';
import type {
  AppForegroundReason,
  AppLifecycleState,
  UseOnAppForegroundOptions,
} from './types';

/**
 * Returns the current normalized app lifecycle state and re-renders on change.
 */
export function useAppLifecycleState(): AppLifecycleState {
  return useSyncExternalStore(
    subscribeAppLifecycleState,
    getAppLifecycleState,
    getAppLifecycleState,
  );
}

/**
 * Runs `handler` when the app resumes from background, and optionally on
 * cold start. `inactive -> active` is not a foreground event.
 */
export function useOnAppForeground(
  handler: (reason: AppForegroundReason) => void,
  options?: UseOnAppForegroundOptions,
): void {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;
  const includeColdStart = options?.includeColdStart ?? false;

  useEffect(
    () =>
      subscribeAppLifecycle((change) => {
        if (change.reason === 'resume') {
          handlerRef.current('resume');
          return;
        }
        if (change.reason === 'cold-start' && includeColdStart) {
          handlerRef.current('cold-start');
        }
      }),
    [includeColdStart],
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
      subscribeAppLifecycle((change) => {
        if (
          change.current === 'background' &&
          change.previous !== 'background'
        ) {
          handlerRef.current();
        }
      }),
    [],
  );
}
