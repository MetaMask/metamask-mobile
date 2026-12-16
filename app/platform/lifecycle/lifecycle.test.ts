import { AppState, type AppStateStatus } from 'react-native';
import Logger from '../../util/Logger';
import {
  getAppLifecycleState,
  resetAppLifecycleForTests,
  subscribeAppLifecycle,
} from '.';
import { emitAppLifecycleStateForTests } from './lifecycle';
import { createFakeAppLifecycle } from './testUtils';

jest.mock('../../util/Logger');

type NativeAppStateListener = (state: AppStateStatus) => void;

const COLD_START = {
  previous: 'active',
  current: 'active',
  reason: 'cold-start',
};

describe('app lifecycle capability', () => {
  let emitNative: NativeAppStateListener;
  let removeNativeListener: jest.Mock;
  const lifecycle = createFakeAppLifecycle();

  beforeEach(() => {
    resetAppLifecycleForTests('active');
    jest.resetAllMocks();
    removeNativeListener = jest.fn();
    jest
      .mocked(AppState.addEventListener)
      .mockImplementation((_event, listener) => {
        emitNative = listener;
        return { remove: removeNativeListener };
      });
    Object.defineProperty(AppState, 'currentState', {
      configurable: true,
      value: 'active',
    });
  });

  it('handles iOS active -> inactive -> background -> active', () => {
    const listener = jest.fn();
    const unsubscribe = subscribeAppLifecycle(listener);
    expect(listener).toHaveBeenCalledWith(COLD_START);
    listener.mockClear();

    emitNative('inactive');
    emitNative('background');
    emitNative('active');

    expect(listener.mock.calls).toEqual([
      [{ previous: 'active', current: 'inactive' }],
      [{ previous: 'inactive', current: 'background' }],
      [
        {
          previous: 'background',
          current: 'active',
          reason: 'resume',
        },
      ],
    ]);
    expect(getAppLifecycleState()).toBe('active');
    expect(AppState.addEventListener).toHaveBeenCalledTimes(1);
    expect(AppState.addEventListener).toHaveBeenCalledWith(
      'change',
      expect.any(Function),
    );
    unsubscribe();
  });

  it('handles Android active -> background -> active', () => {
    const listener = jest.fn();
    const unsubscribe = subscribeAppLifecycle(listener);
    listener.mockClear();

    emitNative('background');
    emitNative('active');

    expect(listener.mock.calls).toEqual([
      [{ previous: 'active', current: 'background' }],
      [
        {
          previous: 'background',
          current: 'active',
          reason: 'resume',
        },
      ],
    ]);
    unsubscribe();
  });

  it('treats inactive -> active as a state change only, not a resume', () => {
    const listener = jest.fn();
    const unsubscribe = subscribeAppLifecycle(listener);
    listener.mockClear();

    emitNative('inactive');
    emitNative('active');

    const changes = listener.mock.calls.map(([change]) => change);
    expect(changes).toEqual([
      { previous: 'active', current: 'inactive' },
      { previous: 'inactive', current: 'active' },
    ]);
    expect(changes[1].reason).toBeUndefined();
    unsubscribe();
  });

  it('reports entering background from inactive and ignores repeated background', () => {
    const listener = jest.fn();
    const unsubscribe = subscribeAppLifecycle(listener);
    listener.mockClear();

    emitNative('inactive');
    emitNative('background');
    emitNative('background');
    emitNative('active');

    expect(listener.mock.calls).toEqual([
      [{ previous: 'active', current: 'inactive' }],
      [{ previous: 'inactive', current: 'background' }],
      [
        {
          previous: 'background',
          current: 'active',
          reason: 'resume',
        },
      ],
    ]);
    unsubscribe();
  });

  it('delivers cold start only while the app has not entered background', () => {
    const first = jest.fn();
    const unsubscribeFirst = subscribeAppLifecycle(first);
    expect(first).toHaveBeenCalledTimes(1);
    expect(first).toHaveBeenCalledWith(COLD_START);

    emitNative('background');
    const second = jest.fn();
    const unsubscribeSecond = subscribeAppLifecycle(second);
    expect(second).not.toHaveBeenCalled();

    emitNative('active');
    expect(first).toHaveBeenLastCalledWith({
      previous: 'background',
      current: 'active',
      reason: 'resume',
    });
    expect(second).toHaveBeenCalledWith({
      previous: 'background',
      current: 'active',
      reason: 'resume',
    });

    const third = jest.fn();
    const unsubscribeThird = subscribeAppLifecycle(third);
    expect(third).not.toHaveBeenCalled();

    unsubscribeFirst();
    unsubscribeSecond();
    unsubscribeThird();
  });

  it.each([null, 'unknown'])(
    'normalizes initial React Native state %p to active',
    (currentState) => {
      Object.defineProperty(AppState, 'currentState', {
        configurable: true,
        value: currentState,
      });

      let unsubscribe: (() => void) | undefined;

      jest.isolateModules(() => {
        const isolated =
          jest.requireActual<typeof import('./lifecycle')>('./lifecycle');
        const listener = jest.fn();

        expect(isolated.getAppLifecycleState()).toBe('active');
        unsubscribe = isolated.subscribeAppLifecycle(listener);
        expect(listener).toHaveBeenCalledWith(COLD_START);
      });

      unsubscribe?.();
    },
  );

  it('isolates a throwing listener and still notifies the others', () => {
    resetAppLifecycleForTests('background');
    const failure = new Error('listener failed');
    const throwing = jest.fn(() => {
      throw failure;
    });
    const healthy = jest.fn();
    const unsubscribeThrowing = subscribeAppLifecycle(throwing);
    const unsubscribeHealthy = subscribeAppLifecycle(healthy);

    expect(() => emitNative('active')).not.toThrow();

    expect(healthy).toHaveBeenCalledWith({
      previous: 'background',
      current: 'active',
      reason: 'resume',
    });
    expect(Logger.error).toHaveBeenCalledWith(
      failure,
      'app lifecycle: listener threw',
    );

    unsubscribeThrowing();
    unsubscribeHealthy();
  });

  it('isolates a listener that throws during cold start', () => {
    const failure = new Error('cold start failed');
    const throwing = jest.fn(() => {
      throw failure;
    });
    const healthy = jest.fn();

    expect(() => {
      subscribeAppLifecycle(throwing);
      subscribeAppLifecycle(healthy);
    }).not.toThrow();

    expect(healthy).toHaveBeenCalledWith(COLD_START);
    expect(Logger.error).toHaveBeenCalledWith(
      failure,
      'app lifecycle: listener threw',
    );
  });

  it('unsubscribes listeners and removes the shared listener with the last consumer', () => {
    const first = jest.fn();
    const second = jest.fn();
    const unsubscribeFirst = subscribeAppLifecycle(first);
    const unsubscribeSecond = subscribeAppLifecycle(second);
    first.mockClear();
    second.mockClear();

    expect(AppState.addEventListener).toHaveBeenCalledTimes(1);

    unsubscribeFirst();
    unsubscribeFirst();
    expect(removeNativeListener).not.toHaveBeenCalled();
    emitNative('background');
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledWith({
      previous: 'active',
      current: 'background',
    });

    unsubscribeSecond();
    expect(removeNativeListener).toHaveBeenCalledTimes(1);

    const unsubscribeThird = subscribeAppLifecycle(jest.fn());
    expect(AppState.addEventListener).toHaveBeenCalledTimes(2);
    unsubscribeThird();
    expect(removeNativeListener).toHaveBeenCalledTimes(2);
  });

  it('resets state, listeners, and the shared subscription for tests', () => {
    const listener = jest.fn();
    const unsubscribe = subscribeAppLifecycle(listener);
    emitNative('background');
    expect(listener).toHaveBeenCalledTimes(2);

    resetAppLifecycleForTests('active');

    expect(getAppLifecycleState()).toBe('active');
    expect(removeNativeListener).toHaveBeenCalledTimes(1);

    emitAppLifecycleStateForTests('inactive');
    expect(getAppLifecycleState()).toBe('inactive');
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
  });

  it('exposes a fake lifecycle driver for feature tests', () => {
    lifecycle.reset('active');
    const listener = jest.fn();
    const unsubscribe = subscribeAppLifecycle(listener);
    expect(listener).toHaveBeenCalledWith(COLD_START);
    listener.mockClear();

    lifecycle.background();
    lifecycle.foreground();
    lifecycle.inactive();

    expect(lifecycle.getState()).toBe('inactive');
    expect(listener.mock.calls).toEqual([
      [{ previous: 'active', current: 'background' }],
      [
        {
          previous: 'background',
          current: 'active',
          reason: 'resume',
        },
      ],
      [{ previous: 'active', current: 'inactive' }],
    ]);
    unsubscribe();
  });
});
