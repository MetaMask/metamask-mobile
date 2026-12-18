import { AppState, type AppStateStatus } from 'react-native';
import Logger from '../../util/Logger';
import { getAppLifecycleState, subscribeAppLifecycle } from '.';
import {
  emitAppLifecycleStateForTests,
  resetAppLifecycleForTests,
} from './lifecycle';
import { createFakeAppLifecycle } from './testUtils';

jest.mock('../../util/Logger');

type NativeAppStateListener = (state: AppStateStatus) => void;

// The module attaches its native listener once at import time; grab it before any mock reset.
const [, emitNative] = jest.mocked(AppState.addEventListener).mock
  .calls[0] as unknown as ['change', NativeAppStateListener];

describe('app lifecycle capability', () => {
  const lifecycle = createFakeAppLifecycle();

  beforeEach(() => {
    resetAppLifecycleForTests('active');
    jest.mocked(Logger.error).mockClear();
  });

  it('attaches a single native listener at import and none per subscriber', () => {
    const unsubscribeFirst = subscribeAppLifecycle(jest.fn());
    const unsubscribeSecond = subscribeAppLifecycle(jest.fn());

    expect(AppState.addEventListener).toHaveBeenCalledTimes(1);
    expect(AppState.addEventListener).toHaveBeenCalledWith(
      'change',
      expect.any(Function),
    );
    unsubscribeFirst();
    unsubscribeSecond();
  });

  it('emits intermediate inactive transitions when leaving and resuming on iOS', () => {
    const listener = jest.fn();
    const unsubscribe = subscribeAppLifecycle(listener);

    emitNative('inactive');
    emitNative('background');
    emitNative('inactive');
    emitNative('active');

    expect(listener.mock.calls).toEqual([
      [{ previous: 'active', current: 'inactive' }],
      [{ previous: 'inactive', current: 'background' }],
      [{ previous: 'background', current: 'inactive' }],
      [{ previous: 'inactive', current: 'active' }],
    ]);
    expect(getAppLifecycleState()).toBe('active');
    unsubscribe();
  });

  it('emits Android active -> background -> active', () => {
    const listener = jest.fn();
    const unsubscribe = subscribeAppLifecycle(listener);

    emitNative('background');
    emitNative('active');

    expect(listener.mock.calls).toEqual([
      [{ previous: 'active', current: 'background' }],
      [{ previous: 'background', current: 'active' }],
    ]);
    unsubscribe();
  });

  it('ignores repeated state reports', () => {
    const listener = jest.fn();
    const unsubscribe = subscribeAppLifecycle(listener);

    emitNative('background');
    emitNative('background');

    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it('tracks state transitions that happen while nobody is subscribed', () => {
    emitNative('background');
    emitNative('active');

    const listener = jest.fn();
    const unsubscribe = subscribeAppLifecycle(listener);
    emitNative('background');

    expect(listener).toHaveBeenCalledWith({
      previous: 'active',
      current: 'background',
    });
    unsubscribe();
  });

  it.each([null, 'unknown', 'extension'] as const)(
    'normalizes native state %p to active',
    (rawState) => {
      resetAppLifecycleForTests('background');

      emitNative(rawState as unknown as AppStateStatus);

      expect(getAppLifecycleState()).toBe('active');
    },
  );

  it('does not call a listener that unsubscribes during a notification', () => {
    const second = jest.fn();
    let unsubscribeSecond: () => void = () => undefined;
    const unsubscribeFirst = subscribeAppLifecycle(() => unsubscribeSecond());
    unsubscribeSecond = subscribeAppLifecycle(second);

    emitNative('background');

    expect(second).not.toHaveBeenCalled();
    unsubscribeFirst();
  });

  it('does not call a listener that subscribes during a notification', () => {
    const late = jest.fn();
    let unsubscribeLate: () => void = () => undefined;
    const unsubscribeFirst = subscribeAppLifecycle(() => {
      unsubscribeLate = subscribeAppLifecycle(late);
    });

    emitNative('background');

    expect(late).not.toHaveBeenCalled();
    unsubscribeFirst();
    unsubscribeLate();
  });

  it('isolates a throwing listener and still notifies the others', () => {
    const failure = new Error('listener failed');
    const throwing = jest.fn(() => {
      throw failure;
    });
    const healthy = jest.fn();
    const unsubscribeThrowing = subscribeAppLifecycle(throwing);
    const unsubscribeHealthy = subscribeAppLifecycle(healthy);

    expect(() => emitNative('background')).not.toThrow();

    expect(healthy).toHaveBeenCalledWith({
      previous: 'active',
      current: 'background',
    });
    expect(Logger.error).toHaveBeenCalledWith(
      failure,
      'app lifecycle: listener threw',
    );
    unsubscribeThrowing();
    unsubscribeHealthy();
  });

  it('keeps independent subscriptions when the same listener is registered twice', () => {
    const listener = jest.fn();
    const unsubscribeFirst = subscribeAppLifecycle(listener);
    const unsubscribeSecond = subscribeAppLifecycle(listener);

    unsubscribeFirst();
    emitNative('background');

    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribeSecond();
  });

  it('stops notifying a listener after it unsubscribes', () => {
    const listener = jest.fn();
    const unsubscribe = subscribeAppLifecycle(listener);

    unsubscribe();
    unsubscribe();
    emitNative('background');

    expect(listener).not.toHaveBeenCalled();
  });

  it('resets state and listeners for tests', () => {
    const listener = jest.fn();
    subscribeAppLifecycle(listener);

    resetAppLifecycleForTests('inactive');

    expect(getAppLifecycleState()).toBe('inactive');
    emitAppLifecycleStateForTests('background');
    expect(listener).not.toHaveBeenCalled();
  });

  it('exposes a fake lifecycle driver for feature tests', () => {
    lifecycle.reset('active');
    const listener = jest.fn();
    const unsubscribe = subscribeAppLifecycle(listener);

    lifecycle.background();
    lifecycle.foreground();
    lifecycle.inactive();

    expect(lifecycle.getState()).toBe('inactive');
    expect(listener.mock.calls).toEqual([
      [{ previous: 'active', current: 'background' }],
      [{ previous: 'background', current: 'active' }],
      [{ previous: 'active', current: 'inactive' }],
    ]);
    unsubscribe();
  });
});
