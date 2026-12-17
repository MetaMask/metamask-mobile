import {
  emitAppLifecycleStateForTests,
  getAppLifecycleState,
  resetAppLifecycleForTests,
} from './lifecycle';
import type { AppLifecycleState } from './types';

export interface FakeAppLifecycleDriver {
  /** Emits a raw React Native state through the lifecycle transition pipeline. */
  emit: (state: AppLifecycleState | 'extension' | 'unknown' | null) => void;
  background: () => void;
  foreground: () => void;
  inactive: () => void;
  /** Clears subscribers and sets the state for the test. Call before rendering. */
  reset: (initialState?: AppLifecycleState) => void;
  getState: () => AppLifecycleState;
}

/**
 * Drives `#app/platform/lifecycle` in feature tests without touching React
 * Native's `AppState` mock. Mount the component under test after `reset()`.
 */
export const createFakeAppLifecycle = (
  initialState: AppLifecycleState = 'active',
): FakeAppLifecycleDriver => {
  const fakeLifecycle: FakeAppLifecycleDriver = {
    emit: (rawState) => emitAppLifecycleStateForTests(rawState),
    background: () => fakeLifecycle.emit('background'),
    foreground: () => fakeLifecycle.emit('active'),
    inactive: () => fakeLifecycle.emit('inactive'),
    reset: (state = initialState) => resetAppLifecycleForTests(state),
    getState: getAppLifecycleState,
  };
  return fakeLifecycle;
};
