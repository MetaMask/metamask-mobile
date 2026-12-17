import { AppState, type AppStateStatus } from 'react-native';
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

let state: AppLifecycleState = normalizeAppLifecycleState(
  AppState.currentState,
);

function notifyListeners(change: AppLifecycleChange): void {
  // Snapshot: a listener added during this notification must not receive a change that predates it.
  for (const listener of [...listeners]) {
    if (!listeners.has(listener)) {
      continue;
    }
    try {
      listener(change);
    } catch (error) {
      Logger.error(ensureError(error), 'app lifecycle: listener threw');
    }
  }
}

function applyState(nextState: AppLifecycleState): void {
  const previous = state;
  if (nextState === previous) {
    return;
  }
  state = nextState;
  notifyListeners({ previous, current: nextState });
}

// Attached once for the process lifetime so state never depends on who is subscribed.
AppState.addEventListener('change', (rawState: AppStateStatus) =>
  applyState(normalizeAppLifecycleState(rawState)),
);

/**
 * Returns the current normalized app lifecycle state.
 */
export function getAppLifecycleState(): AppLifecycleState {
  return state;
}

/**
 * Subscribes to normalized lifecycle transitions. Listeners are isolated: a
 * throwing listener is logged and does not stop the others.
 */
export function subscribeAppLifecycle(
  listener: AppLifecycleListener,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Clears subscribers and sets the state for tests. Pass a state to emulate a
 * specific starting point without touching React Native's mock.
 */
export function resetAppLifecycleForTests(
  initialState: AppLifecycleState = 'active',
): void {
  listeners.clear();
  state = initialState;
}

/**
 * Feeds a state through the same transition pipeline as a React Native event.
 */
export function emitAppLifecycleStateForTests(
  rawState: NormalizableAppState,
): void {
  applyState(normalizeAppLifecycleState(rawState));
}
