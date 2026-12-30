import { AppState, type AppStateStatus } from 'react-native';
import Logger from '../../util/Logger';
import { ensureError } from '../../util/errorUtils';
import type {
  AppLifecycleChange,
  AppLifecycleListener,
  AppLifecycleState,
} from './types';

type NormalizableAppState = AppStateStatus | null | undefined;

type ListenerEntry =
  | { event: 'transition'; listener: AppLifecycleListener }
  | { event: 'resume' | 'background'; listener: () => void };

const normalizedStates: Record<AppStateStatus, AppLifecycleState> = {
  active: 'active',
  background: 'background',
  inactive: 'inactive',
  unknown: 'active',
  extension: 'active',
};

const listeners = new Set<ListenerEntry>();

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

function shouldNotify(
  event: ListenerEntry['event'],
  isResume: boolean,
  isBackgroundEntry: boolean,
): boolean {
  if (event === 'resume') {
    return isResume;
  }
  if (event === 'background') {
    return isBackgroundEntry;
  }
  return true;
}

function notifyListeners(
  change: AppLifecycleChange,
  isResume: boolean,
  isBackgroundEntry: boolean,
): void {
  // Snapshot: a listener added during this notification must not receive a change that predates it.
  const snapshot = [...listeners];
  for (const entry of snapshot) {
    if (
      !listeners.has(entry) ||
      !shouldNotify(entry.event, isResume, isBackgroundEntry)
    ) {
      continue;
    }
    try {
      if (entry.event === 'transition') {
        entry.listener(change);
      } else {
        entry.listener();
      }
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
  const isBackgroundEntry = nextState === 'background' && !wasBackgrounded;
  // On iOS, inactive can be an intermediate state on the way to or from background.
  if (nextState !== 'inactive') {
    wasBackgrounded = nextState === 'background';
  }
  state = nextState;
  notifyListeners(
    { previous, current: nextState },
    isResume,
    isBackgroundEntry,
  );
}

function subscribe(entry: ListenerEntry): () => void {
  listeners.add(entry);
  return () => {
    listeners.delete(entry);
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
 * Subscribes to normalized lifecycle transitions. Listeners are isolated for
 * synchronous exceptions: a throwing listener is logged and does not stop the
 * others. Async listeners must handle their own rejections.
 */
export function subscribeAppLifecycle(
  listener: AppLifecycleListener,
): () => void {
  return subscribe({ event: 'transition', listener });
}

/**
 * Subscribes to active transitions after the app has been in background.
 */
export function subscribeAppResume(listener: () => void): () => void {
  return subscribe({ event: 'resume', listener });
}

/**
 * Subscribes to entry into background from foreground (including via inactive).
 */
export function subscribeAppBackground(listener: () => void): () => void {
  return subscribe({ event: 'background', listener });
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
