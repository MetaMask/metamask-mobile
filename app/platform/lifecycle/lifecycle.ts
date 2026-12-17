import { AppState, type AppStateStatus } from 'react-native';
import Logger from '../../util/Logger';
import { ensureError } from '../../util/errorUtils';
import type {
  AppLifecycleChange,
  AppLifecycleListener,
  AppLifecycleState,
} from './types';

type NormalizableAppState = AppStateStatus | null | undefined;

type LifecycleEvent = 'transition' | 'resume';

const normalizedStates: Record<AppStateStatus, AppLifecycleState> = {
  active: 'active',
  background: 'background',
  inactive: 'inactive',
  unknown: 'active',
  extension: 'active',
};

const listeners = new Map<AppLifecycleListener, LifecycleEvent>();

function normalizeAppLifecycleState(
  rawState: NormalizableAppState,
): AppLifecycleState {
  if (rawState && Object.hasOwn(normalizedStates, rawState)) {
    return normalizedStates[rawState];
  }
  return 'active';
}

// Seed from the native snapshot on module load, then track the observed transitions.
let state = normalizeAppLifecycleState(AppState.currentState);
let wasBackgrounded = state === 'background';

function notifyListeners(change: AppLifecycleChange, isResume: boolean): void {
  // Snapshot: a listener added during this notification must not receive a change that predates it.
  for (const listener of [...listeners.keys()]) {
    const event = listeners.get(listener);
    if (!event || (event === 'resume' && !isResume)) {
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
  const isResume = nextState === 'active' && wasBackgrounded;
  // On iOS, inactive can be an intermediate state on the way back to active.
  if (nextState !== 'inactive') {
    wasBackgrounded = nextState === 'background';
  }
  state = nextState;
  notifyListeners({ previous, current: nextState }, isResume);
}

function subscribe(
  listener: AppLifecycleListener,
  event: LifecycleEvent,
): () => void {
  listeners.set(listener, event);
  return () => {
    listeners.delete(listener);
  };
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
  return subscribe(listener, 'transition');
}

/**
 * Subscribes to active transitions after the app has been in background.
 */
export function subscribeAppResume(listener: () => void): () => void {
  return subscribe(() => listener(), 'resume');
}

/**
 * Subscribes to entry into background from any other state.
 */
export function subscribeAppBackground(listener: () => void): () => void {
  return subscribeAppLifecycle(({ current }) => {
    if (current === 'background') {
      listener();
    }
  });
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
  wasBackgrounded = initialState === 'background';
}

/**
 * Feeds a state through the same transition pipeline as a React Native event.
 */
export function emitAppLifecycleStateForTests(
  rawState: NormalizableAppState,
): void {
  applyState(normalizeAppLifecycleState(rawState));
}
