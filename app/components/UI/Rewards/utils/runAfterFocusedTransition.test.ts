import { SCREEN_TRANSITION_FALLBACK_MS } from '../../../hooks/useScreenTransitionComplete';
import {
  runAfterFocusedTransition,
  type FocusedTransitionNavigation,
} from './runAfterFocusedTransition';

type TransitionListener = (event: { data?: { closing?: boolean } }) => void;

function createNavigation(isFocused = true) {
  const listeners = new Set<TransitionListener>();
  const unsubscribe = jest.fn();
  const navigation: FocusedTransitionNavigation = {
    isFocused: jest.fn(() => isFocused),
    addListener: jest.fn(
      (_event: 'transitionEnd', callback: TransitionListener) => {
        listeners.add(callback);
        return () => {
          listeners.delete(callback);
          unsubscribe();
        };
      },
    ),
  };

  return {
    navigation,
    listeners,
    unsubscribe,
    emit(event: { data?: { closing?: boolean } }) {
      listeners.forEach((listener) => listener(event));
    },
  };
}

describe('runAfterFocusedTransition', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('runs the task when the opening transition ends', () => {
    const task = jest.fn();
    const navigation = createNavigation();

    runAfterFocusedTransition(navigation.navigation, task);
    navigation.emit({ data: { closing: false } });

    expect(task).toHaveBeenCalledTimes(1);
  });

  it('runs the task when the transition event has no data', () => {
    const task = jest.fn();
    const navigation = createNavigation();

    runAfterFocusedTransition(navigation.navigation, task);
    navigation.emit({});

    expect(task).toHaveBeenCalledTimes(1);
  });

  it('runs the task once when the transition ends and the fallback later elapses', () => {
    const task = jest.fn();
    const navigation = createNavigation();

    runAfterFocusedTransition(navigation.navigation, task);
    navigation.emit({ data: { closing: false } });
    jest.advanceTimersByTime(SCREEN_TRANSITION_FALLBACK_MS);

    expect(task).toHaveBeenCalledTimes(1);
  });

  it('runs the task after the fallback while the screen stays focused', () => {
    const task = jest.fn();
    const navigation = createNavigation();

    runAfterFocusedTransition(navigation.navigation, task);
    jest.advanceTimersByTime(SCREEN_TRANSITION_FALLBACK_MS - 1);
    expect(task).not.toHaveBeenCalled();

    jest.advanceTimersByTime(1);

    expect(task).toHaveBeenCalledTimes(1);
  });

  it('leaves the task pending when the transition is closing', () => {
    const task = jest.fn();
    const navigation = createNavigation();

    runAfterFocusedTransition(navigation.navigation, task);
    navigation.emit({ data: { closing: true } });
    jest.advanceTimersByTime(SCREEN_TRANSITION_FALLBACK_MS);

    expect(task).not.toHaveBeenCalled();
  });

  it('skips the task when the fallback elapses after focus is gone', () => {
    const task = jest.fn();
    const navigation = createNavigation(false);

    runAfterFocusedTransition(navigation.navigation, task);
    jest.advanceTimersByTime(SCREEN_TRANSITION_FALLBACK_MS);

    expect(task).not.toHaveBeenCalled();
  });

  it('skips the task when cancel runs before the transition ends', () => {
    const task = jest.fn();
    const navigation = createNavigation();

    const handle = runAfterFocusedTransition(navigation.navigation, task);
    handle.cancel();
    navigation.emit({ data: { closing: false } });
    jest.advanceTimersByTime(SCREEN_TRANSITION_FALLBACK_MS);

    expect(task).not.toHaveBeenCalled();
    expect(navigation.unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('arms a new wait on the next call after the previous wait was cancelled', () => {
    const task = jest.fn();
    const navigation = createNavigation();

    const first = runAfterFocusedTransition(navigation.navigation, task);
    first.cancel();
    runAfterFocusedTransition(navigation.navigation, task);
    navigation.emit({ data: { closing: false } });

    expect(task).toHaveBeenCalledTimes(1);
  });
});
