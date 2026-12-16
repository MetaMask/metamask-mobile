import {
  AppState,
  type AppStateStatus,
  type NativeEventSubscription,
} from 'react-native';
import Logger from '../../util/Logger';
import { ensureError } from '../../util/errorUtils';
import type {
  AppLifecycleChange,
  AppLifecycleListener,
  AppLifecycleState,
} from './types';

type NormalizableAppState =
  | AppLifecycleState
  | 'extension'
  | 'unknown'
  | null
  | undefined;

let state: AppLifecycleState = normalizeAppLifecycleState(
  AppState.currentState,
);
// True once the app has entered background; cold start is only delivered before then.
let hasEnteredBackground = state === 'background';
// Set by the test helpers so RN's currentState cannot overwrite an injected state.
let isUsingTestState = false;
let nativeSubscription: NativeEventSubscription | null = null;
const listeners = new Set<AppLifecycleListener>();

function normalizeAppLifecycleState(
  rawState: NormalizableAppState,
): AppLifecycleState {
  if (rawState === 'background') {
    return 'background';
  }
  if (rawState === 'inactive') {
    return 'inactive';
  }
  // RN reports null/unknown before the native bridge is ready; extension is not a phone app state.
  return 'active';
}

function notifyListener(
  listener: AppLifecycleListener,
  change: AppLifecycleChange,
): void {
  try {
    listener(change);
  } catch (error) {
    Logger.error(ensureError(error), 'app lifecycle: listener threw');
  }
}

function notifyListeners(change: AppLifecycleChange): void {
  for (const listener of [...listeners]) {
    if (listeners.has(listener)) {
      notifyListener(listener, change);
    }
  }
}

function applyState(nextState: AppLifecycleState): void {
  const previous = state;
  if (nextState === previous) {
    return;
  }
  state = nextState;
  if (nextState === 'background') {
    hasEnteredBackground = true;
  }
  if (previous === 'background' && nextState === 'active') {
    notifyListeners({ previous, current: nextState, reason: 'resume' });
    return;
  }
  notifyListeners({ previous, current: nextState });
}

function handleNativeStateChange(rawState: AppStateStatus): void {
  applyState(normalizeAppLifecycleState(rawState));
}

function detachNativeListener(): void {
  nativeSubscription?.remove();
  nativeSubscription = null;
}

function ensureNativeListener(): void {
  if (nativeSubscription) {
    return;
  }
  if (!isUsingTestState) {
    state = normalizeAppLifecycleState(AppState.currentState);
    if (state === 'background') {
      hasEnteredBackground = true;
    }
  }
  nativeSubscription = AppState.addEventListener(
    'change',
    handleNativeStateChange,
  );
}

/**
 * Returns the current normalized app lifecycle state.
 */
export function getAppLifecycleState(): AppLifecycleState {
  if (!isUsingTestState && !nativeSubscription) {
    state = normalizeAppLifecycleState(AppState.currentState);
    if (state === 'background') {
      hasEnteredBackground = true;
    }
  }
  return state;
}

/**
 * Subscribes to normalized lifecycle transitions with one shared React Native
 * AppState listener. A subscriber created before the app first enters
 * background also receives a `cold-start` event.
 */
export function subscribeAppLifecycle(
  listener: AppLifecycleListener,
): () => void {
  listeners.add(listener);
  ensureNativeListener();
  if (!hasEnteredBackground && state === 'active') {
    notifyListener(listener, {
      previous: 'active',
      current: 'active',
      reason: 'cold-start',
    });
  }
  return () => {
    if (!listeners.delete(listener)) {
      return;
    }
    if (listeners.size === 0) {
      detachNativeListener();
    }
  };
}

/**
 * State-only subscription for `useSyncExternalStore`. Skips the synthetic
 * cold-start event because the snapshot is already available on mount.
 */
export function subscribeAppLifecycleState(
  onStoreChange: () => void,
): () => void {
  return subscribeAppLifecycle((change) => {
    if (change.reason === 'cold-start') {
      return;
    }
    onStoreChange();
  });
}

/**
 * Removes the shared listener and clears state for tests. Pass a state to
 * emulate a specific starting point without touching React Native's mock.
 */
export function resetAppLifecycleForTests(
  initialState?: AppLifecycleState,
): void {
  listeners.clear();
  detachNativeListener();
  state = initialState ?? normalizeAppLifecycleState(AppState.currentState);
  hasEnteredBackground = state === 'background';
  isUsingTestState = true;
}

/**
 * Feeds a state through the same transition pipeline as a React Native event.
 */
export function emitAppLifecycleStateForTests(
  rawState: NormalizableAppState,
): void {
  isUsingTestState = true;
  applyState(normalizeAppLifecycleState(rawState));
}
